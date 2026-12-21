# Brilliancy — `!!`

**Live at [brilliancychess.com](https://brilliancychess.com)**

Type any chess.com username and the site pulls your recent games, then runs a
chess engine over them **in your browser** to surface your **brilliant moves**
(sound sacrifices) alongside your ratings and record.

No backend. No login. Your games are analyzed locally — nothing leaves the page.

## How it works

| Piece | What it does |
| --- | --- |
| **Data** | The public [chess.com API](https://www.chess.com/news/view/published-data-api) (`api.chess.com/pub`) — profile, stats, and recent monthly game archives. CORS-enabled, so the browser calls it directly. |
| **Engine** | Single-threaded [Stockfish 16 NNUE](https://github.com/nmrugg/stockfish.js) (WASM) in a Web Worker. No `SharedArrayBuffer`/COOP-COEP headers required. NNUE is switched on explicitly — this build defaults it *off*, and the classical evaluation it falls back to is weakest at exactly the material-imbalance judgement a sacrifice detector lives on. |
| **Board** | Hand-rolled React board (no board library) so the brilliant-move highlight, arrow, and `!!` seal are fully under our control. |

### What counts as "brilliant"

Brilliancy approximates chess.com's proprietary label; it does not retrieve or
reproduce the official Game Review classification.

The shipping detector first checks whether a move newly offers at least two
pawns of material through legal capture sequences. In the first eight moves,
the offer must meet the higher opening threshold. Promotions of the offered
piece are excluded. Material already hanging is not credited to an unrelated move.

Candidates are evaluated by Stockfish at depth 14, with three pre-move lines
and a depth-6 comparison. A learned tree model combines engine evaluations,
sacrifice structure, king pressure, and material changes in the **played**
continuation. The shipping artifact is `src/engine/model.json`; its threshold is
**0.61**. This score is not a calibrated probability.

The old sound/strong/necessary gates remain available through `useGates`, but
**they are not the shipping decision**. A model flag does not guarantee that
all three old gates passed. Likewise, three searched lines cannot establish
that every possible quiet alternative is worse. Explanations distinguish these
measurements from the actual game's outcome.

### How well does it work?

The previous **75% precision / 90% recall** claim described an older rule on a
small development set. It is not a verified accuracy estimate for the current
model and has been withdrawn.

`npm run audit:detector` evaluates the moves actually returned by `scanGame`,
reports false positives and missed labels separately for each fixture group,
and fails on guard regressions or execution errors. It no longer reconstructs
the retired gate rule and calls that result "live".

Read [the detector audit](docs/detector-audit.md) for the measured results,
known limitations, and reproduction commands. Existing labels and classic
guards are development evidence, not a clean independent benchmark. A fresh,
complete, independently labelled game sample is needed before publishing a
current accuracy claim.

## Run it

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # production build into dist/
npm run preview  # serve the production build
```

> **Note:** the first scan downloads the Stockfish NNUE network (~40 MB) from
> `public/engine/`, then the browser caches it permanently. It downloads when you
> ask for a scan, not on page load. That file ships in the repo and the build,
> which is why `dist/` and the install are large — see `USE_NNUE` in
> [`src/engine/engine.ts`](src/engine/engine.ts) for the trade-off and how to opt out.

## Verification

SEO content lives in `src/faq.json`: React renders it for visitors and Vite
inserts the same answers into the initial HTML and JSON-LD. Keep the
`seo:faq` and `seo:structured-data` markers in `index.html`.

Run `npm run verify:seo` to build and check the release HTML, canonical,
structured data and public crawl assets. With `npm run preview` running,
point `verify:static` at its URL using `BASE_URL` to compare JavaScript-on
and JavaScript-off content. Updating FAQ copy should also update the sitemap's
`lastmod` to the actual content-change date.

The `scripts/` folder has Playwright smoke tests (they use your installed
Edge/Chrome — no Chromium download). With the dev server running:

```bash
node scripts/sac-attribution.mjs  # fast: the sacrifice pre-filter, no engine (~1s)
npm run audit:detector            # shipping-model audit on all fixtures
node scripts/smoke.mjs            # renders hero, boots the engine, loads a profile
node scripts/verify-detect.mjs    # runs the real detector on Légal's Mate (5.Nxe5!!)
node scripts/verify-scan-announcement.mjs  # the live region describes the scan that just ran
node scripts/visual.mjs           # screenshots hero, game viewer, and a live scan
```

One runs with no server and no network at all — it drives the chess.com adapter
against a scripted API so it can count requests and force a 429 on demand:

```bash
node scripts/verify-single-game.mjs   # "Or analyse one game": bounded, honest on failure
```

Two more for chasing detector disagreements against real games:

```bash
node scripts/explain.mjs --fixture Levitsky        # why each candidate was rejected
node scripts/explain.mjs --user <name> --games 5   # ...on a real account
node scripts/diag-account.mjs <name> 40            # what gets flagged, with details
```

## Stack

Vite · React + TypeScript · [chess.js](https://github.com/jhlywa/chess.js)
(move generation, SAN, FEN, `attackers()` for SEE) · Stockfish 16 WASM.

Not affiliated with chess.com.
### First-use improvements

The homepage offers username and game-link entry, plus an instant Légal's mate
example. A game link needs the username of the player whose moves to analyse;
Chess.com uses that player's public archives to locate the game.

Completed game replays can optionally be saved on the device (up to 50 games,
with a storage-size cap). Turning saving off deletes them. These are snapshots,
not a persistent detector cache: a new scan uses the current detector. Brilliant
moves have an Explore replies view with depth-14 best defence and legal capture
continuations, separate from the moves actually played.

Run `npm run verify:improvements` with the dev server running, or set `BASE_URL`
to a production preview. It tests the demo, direct game entry, real engine
continuations, saved-result reload/deletion, corrupt storage and mobile width.
