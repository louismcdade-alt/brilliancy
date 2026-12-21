import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
const compiled = ts.transpileModule(readFileSync("src/lib/format.ts", "utf8"), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const { reasonLines, whyLabel } = await import(`data:text/javascript;base64,${Buffer.from(compiled.outputText).toString("base64")}`);
const base = { sacPiece: "q", sacSquare: "d1", sacrifice: 9, mateIn: null, mateSoonPlies: null,
  kingMoves: 2, kingRingDelta: 0, regain6: 0, regainPlies: 6, quietMargin: 50, evalLoss: -20 };
let lines = reasonLines(base);
assert.match(lines[0], /^Offers the queen/); // an offer may be declined
assert.ok(lines.some(l => l.includes("quiet alternative searched")));
assert.ok(lines.every(l => !/No quiet move|first choice|comes straight back/.test(l)));
assert.match(whyLabel(base), /played line kept or restored/); // balance alone cannot prove a recapture
assert.equal(whyLabel({ ...base, regainPlies: 5 }), null); // clipped horizon is not evidence
assert.ok(reasonLines({ ...base, quietMargin: null }).some(l => l.includes("necessity is unproven")));
assert.ok(reasonLines({ ...base, quietMargin: -102 }).some(l => l.includes("1.02 pawns higher")));
for (const quietMargin of [99990, -99990]) {
  assert.ok(reasonLines({ ...base, quietMargin }).every(l => !l.includes("999.90")));
}
assert.match(whyLabel({ ...base, mateIn: null, mateSoonPlies: 4 }), /mate followed/); // played outcome, not forced mate
assert.match(whyLabel({ ...base, mateIn: 2 }), /forcing mate in 2/);
console.log("PASS explanation evidence: offers, sampled alternatives, evaluation comparisons, played versus forced outcomes");
