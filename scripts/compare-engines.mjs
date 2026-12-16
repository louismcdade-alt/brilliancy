/**
 * Compare two engine builds on the labelled fixtures, using the detector the
 * app actually ships (the learned model in src/engine/score.ts, not the old
 * hand-written gates test-harness.mjs measures).
 *
 * WHY. The model was fitted on features computed from Stockfish 16 evaluations.
 * Swapping the engine (here: 16 with its 40 MB net -> 18 lite, 7 MB) changes
 * every eval-derived feature a little, and the only honest way to know whether
 * that matters is to scan the same games with both and count.
 *
 * Two modes:
 *
 *   scan     run scanGame over every fixture against a running dev server and
 *            write every candidate (flagged or not) with its model score.
 *
 *              BASE_URL=http://localhost:5173/ node scripts/compare-engines.mjs scan out.json
 *              MAX=10 ...   # smoke-sized run
 *
 *   compare  read two scan files and report precision / recall per half, how
 *            often the two engines agree, and what moving the model's cut would
 *            do — choosing any new cut on the FIT half only, and reporting it on
 *            TEST, so the number that comes out is a measurement.
 *
 *              node scripts/compare-engines.mjs compare old.json new.json
 *
 * Scoring follows test-harness.mjs: a flagged move is a true positive if it is
 * in the fixture's `expected` list, ignored if it is a documented divergence,
 * and a false positive otherwise.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";

const [mode, ...files] = process.argv.slice(2);
const key = (m) => `${m.moveNumber} ${m.san}`;

if (mode === "scan") await scan(files[0]);
else if (mode === "compare") compare(files[0], files[1]);
else {
  console.error("usage: compare-engines.mjs scan <out.json> | compare <a.json> <b.json>");
  process.exit(2);
}

async function scan(out) {
  const { fixtures: all } = await import("./fixtures.mjs");
  const fixtures = all.slice(0, Number(process.env.MAX) || Infinity);
  const { chromium } = createRequire(import.meta.url)("playwright");
  const BASE = process.env.BASE_URL || "http://localhost:5173/";
  const DEPTH = Number(process.env.DEPTH) || 14;
  const browser = await chromium.launch(
    process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {},
  );
  const page = await browser.newPage();
  page.on("pageerror", (e) => console.error("PAGEERROR:", e.message));
  await page.goto(BASE, { waitUntil: "networkidle" });

  // The cut the app is using right now, recorded with the run: a later change
  // to model.json must not re-judge an old scan against a cut it never ran at.
  const cut = await page.evaluate(async () => (await import("/src/engine/score.ts")).SCORE_CUT);
  const games = [];
  const t0 = Date.now();
  for (const [i, fx] of fixtures.entries()) {
    const t = Date.now();
    const res = await page.evaluate(
      async ({ pgn, userColor, depth }) => {
        const mod = await import("/src/engine/brilliancy.ts");
        const { brilliancyScore } = await import("/src/engine/score.ts");
        const game = {
          id: "test", url: "", pgn, timeClass: "blitz", timeControl: "300", rated: true,
          endTime: 0, userColor, result: "win", resultReason: "", oppUsername: "opponent",
        };
        const seen = [];
        const flagged = await mod.scanGame(game, {
          depth,
          onCandidate: (c) => seen.push({
            moveNumber: c.moveNumber, san: c.san, admitted: c.admitted,
            score: brilliancyScore(c), playedEval: c.playedEval, evalLoss: c.evalLoss,
          }),
        });
        return { seen, flagged: flagged.map((b) => ({ moveNumber: b.moveNumber, san: b.san })) };
      },
      { pgn: fx.pgn, userColor: fx.userColor, depth: DEPTH },
    );
    games.push({
      name: fx.name, half: fx.half ?? "guard",
      expected: fx.expected.map(key), diverges: (fx.diverges ?? []).map(key),
      candidates: res.seen, flagged: res.flagged.map(key), ms: Date.now() - t,
    });
    if ((i + 1) % 10 === 0)
      console.error(`${i + 1}/${fixtures.length} games, ${Math.round((Date.now() - t0) / 1000)}s`);
  }
  await browser.close();
  writeFileSync(out, JSON.stringify({ base: BASE, depth: DEPTH, cut, ms: Date.now() - t0, games }));
  console.error(`wrote ${out} in ${Math.round((Date.now() - t0) / 1000)}s`);
}

function compare(fa, fb) {
  const A = JSON.parse(readFileSync(fa, "utf8"));
  const B = JSON.parse(readFileSync(fb, "utf8"));
  const label = (f) => f.replace(/^.*\//, "").replace(/\.json$/, "");
  const [la, lb] = [label(fa), label(fb)];

  // Flagged set under a given cut. The app flags `admitted === "offer"`
  // candidates whose score clears the cut; with the shipped cut this must
  // reproduce `flagged` exactly, which is checked below as a sanity test.
  const flagAt = (g, cut) =>
    new Set(g.candidates.filter((c) => c.admitted === "offer" && c.score >= cut).map(key));

  const tally = (run, halves, flagsOf) => {
    let tp = 0, fn = 0, fp = 0;
    for (const g of run.games) {
      if (!halves.includes(g.half)) continue;
      const f = flagsOf(g);
      const exp = new Set(g.expected), div = new Set(g.diverges);
      for (const e of g.expected) f.has(e) ? tp++ : fn++;
      for (const k of f) if (!exp.has(k) && !div.has(k)) fp++;
    }
    const P = tp + fp ? tp / (tp + fp) : NaN, R = tp + fn ? tp / (tp + fn) : NaN;
    return { tp, fn, fp, P, R };
  };
  const pct = (x) => (isNaN(x) ? "  n/a" : `${(100 * x).toFixed(1).padStart(5)}%`);
  const row = (name, s) =>
    `${name.padEnd(28)} TP ${String(s.tp).padStart(3)}  FN ${String(s.fn).padStart(3)}  FP ${String(s.fp).padStart(3)}   P ${pct(s.P)}   R ${pct(s.R)}`;
  const shipped = (g) => new Set(g.flagged);

  console.log(`${la}: ${A.games.length} games, ${Math.round(A.ms / 1000)}s scanning`);
  console.log(`${lb}: ${B.games.length} games, ${Math.round(B.ms / 1000)}s scanning\n`);

  for (const halves of [["fit"], ["test"], ["guard"], ["fit", "test", "guard"]]) {
    console.log(`── ${halves.join("+")} ──`);
    console.log(row(la, tally(A, halves, shipped)));
    console.log(row(lb, tally(B, halves, shipped)));
  }

  // Agreement: of the moves either engine flags, how many does the other flag?
  let both = 0, onlyA = 0, onlyB = 0;
  const diffs = [];
  for (const [i, ga] of A.games.entries()) {
    const gb = B.games[i];
    const fa2 = new Set(ga.flagged), fb2 = new Set(gb.flagged);
    for (const k of fa2) fb2.has(k) ? both++ : (onlyA++, diffs.push(`  only ${la}: ${ga.name}  ${k}${ga.expected.includes(k) ? "  (labelled !!)" : ""}`));
    for (const k of fb2) if (!fa2.has(k)) { onlyB++; diffs.push(`  only ${lb}: ${gb.name}  ${k}${gb.expected.includes(k) ? "  (labelled !!)" : ""}`); }
  }
  console.log(`\nagreement: ${both} flagged by both, ${onlyA} only by ${la}, ${onlyB} only by ${lb}`);
  for (const d of diffs) console.log(d);

  // Sanity: re-deriving each run's flags from its scores at the cut it ran at
  // must reproduce what it flagged. Scans from before the cut was recorded fall
  // back to the current model.json.
  const modelCut = JSON.parse(readFileSync(new URL("../src/engine/model.json", import.meta.url), "utf8")).cut;
  for (const run of [A, B]) run.cut ??= modelCut;
  const cut = B.cut;
  for (const run of [A, B]) {
    const bad = run.games.filter((g) => {
      const re = flagAt(g, run.cut), sh = shipped(g);
      return re.size !== sh.size || [...re].some((k) => !sh.has(k));
    });
    if (bad.length) console.log(`\n⚠ ${bad.length} games where score≥cut does not reproduce the flags — re-cut numbers below are unreliable`);
  }

  // Re-cut for B: choose the cut that maximises F1 on FIT only, report on TEST.
  const cuts = [...new Set(B.games.flatMap((g) => g.candidates.map((c) => c.score)))].sort((x, y) => x - y);
  let best = { cut, f1: -1 };
  for (const c of cuts) {
    const s = tally(B, ["fit"], (g) => flagAt(g, c));
    const f1 = s.P && s.R ? (2 * s.P * s.R) / (s.P + s.R) : 0;
    if (f1 > best.f1) best = { cut: c, f1 };
  }
  console.log(`\nre-cut for ${lb}, chosen on FIT by F1: ${best.cut.toFixed(3)} (ran at ${cut})`);
  for (const h of [["fit"], ["test"], ["guard"]]) {
    console.log(row(`${lb} @ shipped ${h}`, tally(B, h, (g) => flagAt(g, cut))));
    console.log(row(`${lb} @ re-cut  ${h}`, tally(B, h, (g) => flagAt(g, best.cut))));
  }
}
