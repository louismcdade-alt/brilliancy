import { useEffect, useMemo, useRef, useState } from "react";
import { Chess } from "chess.js";
import { Board } from "./Board";

/**
 * The hero diagram plays the move it is advertising.
 *
 * Légal's mate, 5.Nxe5!!: the knight jumps into e5 and leaves the queen on d1
 * to the bishop on g4 — the plainest possible picture of what this site looks
 * for, a move that gives material away and is good anyway. It replaced a
 * Greek-gift diagram whose Bxh7+ ran into ...Nxh7 from the knight on f6, which
 * is a sacrifice the engine would rightly refuse to circle.
 *
 * It is also the first frame of the instant example, so "Try an instant example"
 * picks up exactly where this board stops.
 *
 * Played once, when the board is first properly on screen — on a phone it sits
 * below the fold, and an animation that finishes before anyone scrolls to it is
 * just a still. Under reduced motion the finished position is drawn at once.
 */
const SETUP = "1. e4 e5 2. Bc4 d6 3. Nf3 Bg4 4. Nc3 g6";

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
}

/* Once per page, not once per mount: closing the instant example brings this
   board back, and the visitor has just watched the whole line play out. */
let playedThisPage = false;

export function HeroBoard() {
  const frames = useMemo(() => {
    const chess = new Chess();
    chess.loadPgn(SETUP);
    const before = chess.fen();
    chess.move("Nxe5");
    return { before, after: chess.fen() };
  }, []);
  const [played, setPlayed] = useState(() => playedThisPage || prefersReducedMotion());
  const stage = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (played) return;
    let timer = 0;
    const start = () => {
      timer = window.setTimeout(() => {
        playedThisPage = true;
        setPlayed(true);
      }, 600);
    };
    const el = stage.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      start();
      return () => clearTimeout(timer);
    }
    const watch = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          watch.disconnect();
          start();
        }
      },
      { threshold: 0.5 },
    );
    watch.observe(el);
    return () => {
      watch.disconnect();
      clearTimeout(timer);
    };
  }, [played]);

  return (
    <div ref={stage} className="hero-board">
      <Board
        className="is-hero"
        fen={played ? frames.after : frames.before}
        orientation="white"
        lastMove={played ? { from: "f3", to: "e5" } : null}
        brilliantSquare={played ? "e5" : null}
        sacSquare={played ? "d1" : null}
        seal={played ? "!!" : null}
        coords={false}
      />
    </div>
  );
}
