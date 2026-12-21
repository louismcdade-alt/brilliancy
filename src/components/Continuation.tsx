import { useEffect, useMemo, useRef, useState } from "react";
import type { Brilliancy } from "../types";
import { engine } from "../engine/engine";
import { captureReplies, lineFrames } from "../lib/continuation";
import { formatEval } from "../lib/format";
import { Board } from "./Board";

export function Continuation({ move, onBack }: { move: Brilliancy; onBack: () => void }) {
  const [frames, setFrames] = useState(() => lineFrames(move.fenAfter, []));
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("Choose a reply to explore. These lines are engine analysis, not the moves played in the game.");
  const request = useRef(0);
  const captures = useMemo(() => captureReplies(move.fenAfter, move.sacSquare), [move]);
  useEffect(() => () => { request.current++; }, []);
  async function explore(take: boolean) {
    const id = ++request.current;
    setBusy(true);
    setMessage("Analysing replies in your browser…");
    try {
      const result = await engine.analyze(move.fenAfter, 14, take ? captures : undefined);
      if (id !== request.current) return;
      const next = lineFrames(move.fenAfter, result.pv.length ? result.pv : [result.bestMove]);
      setFrames(next);
      setStep(0);
      setMessage(next.length === 1 ? "There are no legal continuation moves in this position." :
        `${take ? "Best line after accepting the sacrifice" : "Best defence"} · evaluation for ${move.game.userColor === "w" ? "White" : "Black"}: ${formatEval(-result.cp, result.mate === null ? null : -result.mate)}. Depth 14; this line can change with deeper analysis.`);
    } catch {
      if (id === request.current) setMessage("Couldn’t analyse replies. Try again; the first request may need to download the engine.");
    } finally { if (id === request.current) setBusy(false); }
  }
  const frame = frames[step];
  return (
    <section className="continuation" aria-label="Engine continuation">
      <button className="btn btn-ghost" onClick={onBack}>Back to game</button>
      <h3>After {move.san}<span className="bangs">!!</span></h3>
      <Board fen={frame.fen} orientation={move.game.userColor === "w" ? "white" : "black"}
        lastMove={step ? frame : null} />
      <div className="demo-controls">
        <button className="btn btn-ghost" disabled={!step} onClick={() => setStep(step - 1)}>Previous reply</button>
        <span aria-live="polite">{step ? frame.san : "Start"}</span>
        <button className="btn btn-ghost" disabled={step === frames.length - 1} onClick={() => setStep(step + 1)}>Next reply</button>
      </div>
      <div className="demo-controls">
        <button className="btn btn-bril" disabled={busy} onClick={() => explore(false)}>Best defence</button>
        <button className="btn btn-ghost" disabled={busy || !captures.length} onClick={() => explore(true)}>What if they take?</button>
      </div>
      {!captures.length && <p className="demo-caption">The offered piece cannot be captured immediately in this position.</p>}
      <p className="demo-note" role="status">{message}</p>
    </section>
  );
}
