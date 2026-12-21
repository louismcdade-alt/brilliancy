import { useMemo, useState } from "react";
import { Chess } from "chess.js";
import { Board } from "./Board";

// A curated teaching example: the queen capture is a mistake, not best defence.
const setup = "1. e4 e5 2. Bc4 d6 3. Nf3 Bg4 4. Nc3 g6";
const continuation = ["Nxe5", "Bxd1", "Bxf7+", "Ke7", "Nd5#"];
const notes = [
  "White can move the knight on f3, leaving the queen on d1 exposed.",
  "5.Nxe5!! offers the queen. The threat matters more than the material.",
  "Black takes the queen with 5…Bxd1? This is the trap: accepting loses.",
  "6.Bxf7+ draws the king out. Black has only one legal reply.",
  "6…Ke7 walks into the mating net.",
  "7.Nd5# is checkmate. The two knights and bishop did the work of a queen.",
];

export function Demo() {
  const [step, setStep] = useState(1);
  const positions = useMemo(() => {
    const chess = new Chess();
    chess.loadPgn(setup);
    const frames = [{ fen: chess.fen(), from: "", to: "" }];
    for (const san of continuation) {
      const move = chess.move(san);
      frames.push({ fen: chess.fen(), from: move.from, to: move.to });
    }
    return frames;
  }, []);
  const frame = positions[step];
  return (
    <section className="demo" aria-label="Brilliant move demo">
      <p className="demo-caption">Légal’s mate · instant example</p>
      <Board fen={frame.fen} orientation="white" lastMove={step ? frame : null}
        brilliantSquare={step === 1 ? "e5" : null} seal={step === 1 ? "!!" : null} />
      <div className="demo-controls">
        <button className="btn btn-ghost" onClick={() => setStep(step - 1)} disabled={!step}>Previous</button>
        <span>{step} / {continuation.length}</span>
        <button className="btn btn-bril" onClick={() => setStep(step + 1)} disabled={step === continuation.length}>Next move</button>
      </div>
      <p className="demo-note" aria-live="polite">{notes[step]}</p>
      <p className="demo-caption">A curated line from the classic miniature. Black can decline the queen; this demonstrates what happens if it is taken.</p>
    </section>
  );
}
