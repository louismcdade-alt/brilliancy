/** Audit the actual shipping scanGame return value, never reconstructed gates.
 * BASE_URL defaults to the local Vite server. DEPTH defaults to 14.
 * MAX_PER_HALF selects an evenly spaced diagnostic sample; omitted runs all.
 * AUDIT_OUTPUT saves the complete report, including every disagreement.
 * Existing fit/test labels may overlap training: these are regression results,
 * not an independent estimate of accuracy on new players.
 */
import { chromium } from "playwright";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { fixtures } from "./fixtures.mjs";
import { auditFixtures } from "./audit-fixtures.mjs";
import { hasCompleteLabels } from "./lib/audit-labels.mjs";

const depth = Number(process.env.DEPTH || 14);
const limit = Number(process.env.MAX_PER_HALF || Infinity);
if (!Number.isInteger(depth) || depth < 1 || !(limit === Infinity || (Number.isInteger(limit) && limit > 0))) throw new Error("Invalid audit depth or limit");
const workers = Number(process.env.AUDIT_WORKERS || 1);
if (!Number.isInteger(workers) || workers < 1 || workers > 4) throw new Error("AUDIT_WORKERS must be 1 to 4");
const groups = (process.env.HALF || "guard,audit,fit,test").split(",").map(s => s.trim());
if (groups.some(h => !["guard", "audit", "fit", "test"].includes(h))) throw new Error("Unknown fixture group");
const suite = groups.flatMap(half => {
  const all = [...fixtures, ...auditFixtures].filter(f => (f.half ?? "guard") === half &&
    (!process.env.AUDIT_FILTER || f.name.includes(process.env.AUDIT_FILTER)));
  if (half === "guard" || half === "audit" || all.length <= limit) return all;
  return Array.from({ length: Math.floor(limit) }, (_, i) => all[Math.floor(i * all.length / limit)]);
});
if (!suite.length) throw new Error("No matching audit fixtures");
const hash = path => createHash("sha256").update(readFileSync(path)).digest("hex");
const model = JSON.parse(readFileSync("src/engine/model.json", "utf8"));
const report = {
  generatedAt: new Date().toISOString(), depth, threshold: model.cut,
  modelSha256: hash("src/engine/model.json"), detectorSha256: hash("src/engine/brilliancy.ts"),
  fixtureSha256: hash("scripts/fixtures.mjs"), auditFixtureSha256: hash("scripts/audit-fixtures.mjs"),
  labelsSha256: hash("scripts/labels-louismcdade.mjs"), engineWrapperSha256: hash("src/engine/engine.ts"),
  scope: `${suite.length} of ${fixtures.length + auditFixtures.length} games`,
  limitation: "Existing labels and guards were used during development/training. These measurements are regression diagnostics, not independent generalisation accuracy. Audit negatives were added for this audit and must not be used to tune the threshold.",
  summary: {}, games: [], errors: [],
};
let browser;
for (const channel of ["msedge", "chrome", undefined]) {
  try { browser = await chromium.launch({ channel, headless: true }); break; } catch {}
}
if (!browser) throw new Error("No test browser available");
try {
  let next = 0;
  await Promise.all(Array.from({ length: workers }, async () => {
  const page = await browser.newPage();
  page.on("pageerror", e => report.errors.push(e.message));
  await page.goto(process.env.BASE_URL || "http://localhost:5173/", { waitUntil: "networkidle" });
  while (next < suite.length) {
    const fx = suite[next++];
    const half = fx.half ?? "guard";
    const result = await page.evaluate(async ({ pgn, userColor, depth }) => {
      const { scanGame } = await import("/src/engine/brilliancy.ts");
      const { brilliancyScore } = await import("/src/engine/score.ts");
      const candidates = [];
      try {
        const found = await scanGame({ source: "chesscom", id: "audit", url: "", pgn, userColor,
          timeClass: "blitz", timeControl: "300", rated: true, endTime: 0,
          result: "win", resultReason: "", oppUsername: "audit" },
          { depth, onCandidate: c => candidates.push({ moveNumber: c.moveNumber, san: c.san,
            score: brilliancyScore(c), playedEval: c.playedEval, evalLoss: c.evalLoss,
            quietAlt: Number.isFinite(c.quietAlt) ? c.quietAlt : null, shape: c.shape,
            legacyRejectedBy: c.rejectedBy }) });
        return { flagged: found.map(b => ({ moveNumber: b.moveNumber, san: b.san, score: b.score })), candidates };
      } catch (e) { return { error: e.message, flagged: [], candidates }; }
    }, { pgn: fx.pgn, userColor: fx.userColor, depth });
    const key = m => `${m.moveNumber}.${m.san}`;
    const expected = fx.expected.map(key);
    const flagged = result.flagged.map(key);
    const excluded = (fx.diverges ?? []).map(key);
    const missing = expected.filter(k => !flagged.includes(k));
    const unmatched = flagged.filter(k => !expected.includes(k) && !excluded.includes(k));
    const extra = hasCompleteLabels(fx) ? unmatched : [];
    const unlabelled = hasCompleteLabels(fx) ? [] : unmatched;
    const divergences = flagged.filter(k => excluded.includes(k));
    const row = { name: fx.name, half, expected, missing, extra, unlabelled, divergences, ...result };
    report.games.push(row);
    const s = report.summary[half] ??= { games: 0, tp: 0, fp: 0, fn: 0, errors: 0 };
    s.games++;
    if (result.error) s.errors++;
    else { s.tp += expected.length - missing.length; s.fp += extra.length; s.fn += missing.length; }
    console.log(`[${report.games.length}/${suite.length}] ${half}: ${fx.name}: ${result.error || `TP ${expected.length-missing.length}, FP ${extra.length}, FN ${missing.length}`}`);
    if (missing.length || extra.length) console.log(`  missed: ${missing.join(", ") || "none"}; extra: ${extra.join(", ") || "none"}`);
  }
  await page.close();
  }));
  for (const s of Object.values(report.summary)) {
    s.precision = s.tp + s.fp ? s.tp / (s.tp + s.fp) : null;
    s.recall = s.tp + s.fn ? s.tp / (s.tp + s.fn) : null;
  }
  console.log(JSON.stringify(report.summary, null, 2));
  console.log(report.limitation);
  if (process.env.AUDIT_OUTPUT) writeFileSync(process.env.AUDIT_OUTPUT, JSON.stringify(report, null, 2) + "\n");
  const failed = report.errors.length || Object.values(report.summary).some(s => s.errors) ||
    ["guard", "audit"].some(h => report.summary[h]?.fp || report.summary[h]?.fn);
  if (failed) process.exitCode = 1;
} finally { await browser.close(); }
