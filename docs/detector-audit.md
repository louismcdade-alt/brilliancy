# Detector audit — 11 September 2026

> Since December 2026 the site runs Stockfish 18 lite with a cut of 0.75 (see
> `src/engine/score.ts` and `scripts/compare-engines.mjs`). The numbers below are
> for the Stockfish 16 build this audit measured.

## What was audited

The shipping `scanGame` implementation with the bundled Stockfish 16 NNUE,
normal depth 14, three pre-move principal variations, the shallow depth-6
comparison, and the existing model threshold of **0.61**. The model artifact
records 27 accounts, 4,165 rows and 599 positive rows; these are training
metadata, not independent test coverage.

The model and threshold were not changed during this audit. Improvements are
to the measurement pipeline, regression protection and evidence shown to users.

## Measured results

The complete run covered **305 games** with no execution errors. Raw results:
[`detector-audit-results.json`](../scripts/detector-audit-results.json).

| Group | Games | Matched labels | Extra flags | Missed labels |
| --- | ---: | ---: | ---: | ---: |
| Classic / confirmed-positive guards | 8 | 9 | 0 | 0 |
| New negative controls | 5 | 0 | 0 | 0 |
| Existing fit fixtures | 147 | 4 | 2 | 1 |
| Existing test fixtures | 145 | 1 | 3 | 3 |

For the existing test fixtures alone, precision and recall are both **25%**:
one correct flag out of four flags, and one recovered label out of four known
labels. These are small denominators from one player's development fixtures,
not reliable population estimates. Pooling the classic guards into that result
would conceal the weakness. The previous 75% / 90% headline is not supported.

### Disagreements investigated

All five extra flags are retained in the report with the actual model score,
post-move evaluation and searched quiet alternative:

| Opponent | Extra flag at depth 14 | Model score |
| --- | --- | ---: |
| GayFroge | 10.Ng4 | 0.787 |
| evaswifeandshanice | 14.Nc2+ | 0.732 |
| mikefoosh | 12.Nxd5 | 0.771 |
| ibrahimmbaaayeh | 21.Na1+ | 0.746 |
| diwa_kar1999 | 26.Ne5+ | 0.679 |

A targeted depth-18 rerun of **10.Ng4** reduced its score to **0.542**, below the
unchanged 0.61 cutoff. Its evaluation loss increased from 129cp to 152cp.
[`detector-audit-depth18.json`](../scripts/detector-audit-depth18.json) records
that one-game result. It demonstrates depth sensitivity; it does not establish
that deeper scanning fixes the other disagreements or is worth the extra cost.

All four missed labels were absent from the engine candidate list. A direct
probe of the shipping `sacrificeValue` function confirmed why:

| Missed label | Newly offered material after capture offset | Consequence |
| --- | ---: | --- |
| 14...fxe5 vs Wonky6 | 0 pawns | Below the two-pawn filter |
| 23.Rhd1 vs Hilltopper00 | 1 pawn | Below the two-pawn filter |
| 7.Qxc5 vs lucario_45 | -2.2 pawns | Capture offsets the apparent offer |
| 15.Qf7 vs ahamedaboshadad | 0 pawns | No newly offered material detected |

[`detector-audit-misses.json`](../scripts/detector-audit-misses.json) includes the
before/after FEN and static result for each. Lowering the score cutoff cannot
recover a move that never reaches scoring. Expanding the pre-filter needs new
labelled examples and a separate validation set: blindly including standing
material or ordinary trades would reintroduce attribution errors.

The next detector experiment should evaluate broader candidate admission and
selective deeper verification on independent data. This audit deliberately
leaves the model unchanged rather than tuning it to these nine disagreements.

## Findings and fixes

1. **The calibration harness measured the wrong detector.** It reconstructed
   old sound/strong/necessary gates while labelling its column `LIVE`. It now
   compares the actual moves returned by `scanGame`, using default model
   scoring, and records every extra flag, missed label and engine error.
2. **The README advertised obsolete accuracy.** Its 75% precision / 90% recall
   claim belonged to an earlier rule and small development set. It has been
   withdrawn, rather than replaced with a flattering development-set average.
3. **The guard test silently tolerated any one missed move.** That exception
   was justified by an old miss of 24.Ne6, which the current model detects.
   Expected-move regressions now fail immediately. Unlabelled moves from the two
   positive-only unrated guards are not treated as confirmed false positives.
4. **Explanations overstated the evidence.** Three MultiPV lines cannot prove
   that *no* quiet alternative works. A post-move evaluation higher than the
   pre-move best evaluation does not establish that the move was the engine's
   first choice. An unchanged material balance does not establish that an offer
   was accepted and recaptured. Copy now describes searched alternatives,
   separate evaluations, and what happened in the played continuation. It also
   reveals a better quiet alternative or missing necessity evidence.

## Detection rules and limits

- Legal static-exchange analysis must identify newly offered material worth
  at least two pawns; the minimum is three in the first eight full moves.
- Already-hanging material is not attributed to an unrelated move. A promoted
  piece offered on its promotion square is excluded.
- The learned score, not the retired gates, decides which candidates are flagged.
  The score is **not a calibrated probability**, and a flag does not prove that
  the resulting position is winning or that the sacrifice was necessary.
- Material-recovery features use the actual later game, including the opponent's
  mistakes. They are valid descriptions of that game, not proof of a forced
  continuation and not features directly available for an unplayed move.
- Existing fit/test labels were collected for development. The classic guard set
  also influenced threshold choices. Neither establishes independent accuracy
  for the current model. The two unrated chess.com guards have confirmed positive
  labels but are not an exhaustive source of negative labels.
- Five new negative controls cover losing queen offers for both colours, a weak
  bishop offer, routine exchanges and quiet development. They were selected
  before their first run and were not used to tune the model. Their coverage is
  deliberately narrow; passing them is not a general accuracy claim.
- Depth-14 results can change at greater depth. The model cutoff is especially
  sensitive around 24.Ne6 (0.615) and the rejected 19.Rxd6 (0.598) in the guard
  game, against the 0.61 cutoff. Do not tune against this pair alone.

## Reproduce

Start `npm run dev`, then in a separate PowerShell terminal:

```powershell
npm run verify:detector
$env:AUDIT_WORKERS = '4' # optional; default is one isolated engine worker
$env:AUDIT_OUTPUT = 'scripts/detector-audit-results.json'
npm run audit:detector
```

`BASE_URL` selects a different Vite server. `DEPTH` defaults to 14.
`MAX_PER_HALF=12` gives an evenly spaced diagnostic sample of fit/test while
retaining all guards and fresh negative controls. Omit it for the complete set.
`HALF` can restrict groups and `AUDIT_FILTER` restricts fixture names. No matching
fixtures is an error. Filtered runs must never be presented as the full audit.

The report records scope, model and source hashes, threshold, depth, per-group
counts and every candidate behind a disagreement. Zero-denominator precision
or recall is `null`, not an invented 100%. Known fit/test disagreements are
measurements; guard regressions and execution errors fail the command.

`node scripts/verify-model-parity.mjs` additionally checks the browser scorer
against training-side scores when the local `scripts/harvest-multi.json` cache
is available. It is separate because that ignored cache is not guaranteed to
exist in a fresh checkout.
