import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Brilliancy, Game } from "../types";
import { parseGame, START_FEN } from "../chess/replay";
import { shareBrilliancy } from "../lib/shareImage";
import { shareBrilliancyGif } from "../lib/shareGif";
import { Continuation } from "./Continuation";
import { Board } from "./Board";
import {
  formatEval,
  formatTimeControl,
  resultClass,
  resultLetter,
  resultReasonLabel,
  reasonLines,

  timeClassLabel,
} from "../lib/format";

interface BoardViewerProps {
  game: Game;
  brilliancies: Brilliancy[];
  initialPly?: number; // 0-based ply index to open on
  username?: string; // searched player, for the share card
  onClose: () => void;
}

/**
 * Which share is in flight, if any. One piece of state rather than two booleans
 * so the two buttons can't both claim to be working — rendering a clip is
 * ~1 s of main thread and firing a second render on top of it would double the
 * memory for no benefit.
 */
type ShareKind = "png" | "gif";
type ShareState =
  | { kind: null }
  | { kind: ShareKind; phase: "working"; percent: number }
  | { kind: ShareKind; phase: "done" };

export function BoardViewer({ game, brilliancies, initialPly, username, onClose }: BoardViewerProps) {
  const [exploring, setExploring] = useState(false);
  const [share, setShare] = useState<ShareState>({ kind: null });
  const viewerRef = useRef<HTMLDivElement>(null);
  const moves = useMemo(() => {
    try {
      return parseGame(game.pgn);
    } catch {
      return [];
    }
  }, [game.pgn]);

  const brilByPly = useMemo(() => {
    const m = new Map<number, Brilliancy>();
    for (const b of brilliancies) m.set(b.ply, b);
    return m;
  }, [brilliancies]);

  // pos = number of plies played (0 = start, N = final position)
  const [pos, setPos] = useState(initialPly !== undefined ? initialPly + 1 : moves.length);

  const idx = pos - 1; // current move index, -1 at start
  const current = idx >= 0 ? moves[idx] : null;
  const fen = current ? current.fenAfter : START_FEN;
  const brilNow = idx >= 0 ? brilByPly.get(idx) : undefined;
  const orientation = game.userColor === "w" ? "white" : "black";

  const go = useCallback(
    (next: number) => { setExploring(false); setPos(Math.max(0, Math.min(moves.length, next))); },
    [moves.length],
  );

  const onShare = useCallback(
    async (b: Brilliancy, kind: ShareKind) => {
      setShare({ kind, phase: "working", percent: 0 });
      try {
        // The clip reports progress because it takes ~1 s on desktop and
        // several times that on a mid-range phone; a button that just says
        // "Rendering…" for four seconds reads as broken.
        const how =
          kind === "png"
            ? await shareBrilliancy(b, username ?? "")
            : await shareBrilliancyGif(b, username ?? "", (f) =>
                setShare({ kind, phase: "working", percent: Math.round(f * 100) }),
              );
        setShare({ kind, phase: "done" });
        setTimeout(() => setShare({ kind: null }), how === "downloaded" ? 2200 : 800);
      } catch {
        setShare({ kind: null });
      }
    },
    [username],
  );

  const shareLabel = (kind: ShareKind, idle: string) => {
    if (share.kind !== kind) return idle;
    if (share.phase === "done") return "Saved ✓";
    return share.percent > 0 ? `${share.percent}%` : "Rendering…";
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (exploring && e.key !== "Escape") return;
      // Bound to window rather than scoped to the move list, deliberately: the
      // board is the thing being stepped through and focus could reasonably be
      // anywhere in the dialog. preventDefault because these keys also scroll,
      // and stepping a game while the page slides underneath is disorienting.
      if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) e.preventDefault();
      if (e.key === "ArrowLeft") go(pos - 1);
      else if (e.key === "ArrowRight") go(pos + 1);
      else if (e.key === "Home") go(0);
      else if (e.key === "End") go(moves.length);
      else if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pos, go, moves.length, onClose, exploring]);

  /**
   * Open and close the dialog properly.
   *
   * None of this existed: the overlay had no dialog role, focus stayed on the
   * game row *behind* it, the background still scrolled, and closing after
   * clicking anything inside dropped focus on <body> — leaving a keyboard user
   * at the top of the document, tabbing past forty-odd controls to get back.
   *
   * The trigger is captured before focus moves, because it is the thing focus
   * has to return to. Escape already worked; it only appeared to restore focus
   * correctly because focus had never left the trigger in the first place.
   */
  useEffect(() => {
    const trigger = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    viewerRef.current?.focus();
    return () => {
      document.body.style.overflow = prevOverflow;
      trigger?.focus?.();
    };
  }, []);

  /**
   * Keep Tab inside the dialog.
   *
   * This matters more here than in most modals: the move list is one focusable
   * cell per ply, so a long game is 50–100 tab stops, and without a loop Tab
   * simply walks out the back of the dialog into a page the user cannot see
   * (the overlay covers it, but every control behind it is still reachable and
   * still clickable).
   */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Tab") return;
      const box = viewerRef.current;
      if (!box) return;
      const focusable = [
        ...box.querySelectorAll<HTMLElement>(
          'a[href],button:not([disabled]),input,select,textarea,[tabindex]:not([tabindex="-1"])',
        ),
      ].filter((el) => el.offsetParent !== null);
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Follow the board. Opening a 50-move game showed the list scrolled to move 1
  // while the diagram showed move 50 — the current cell was simply off-screen.
  // "auto" rather than "smooth" so it needs no reduced-motion carve-out.
  useEffect(() => {
    const cell = viewerRef.current?.querySelector<HTMLElement>(".move-cell.is-current");
    const list = cell?.closest<HTMLElement>(".movelist");
    if (!cell || !list) return;
    const item = cell.getBoundingClientRect();
    const box = list.getBoundingClientRect();
    if (item.top < box.top) list.scrollTop -= box.top - item.top;
    else if (item.bottom > box.bottom) list.scrollTop += item.bottom - box.bottom;
  }, [pos]);

  return (
    <div className="overlay" onClick={onClose}>
      <div
        className="viewer"
        ref={viewerRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={`Game against ${game.oppUsername}${
          brilliancies.length
            ? `, ${brilliancies.length} brilliant ${brilliancies.length === 1 ? "move" : "moves"}`
            : ""
        }`}
        onClick={(e) => e.stopPropagation()}
      >
          <div className="viewer-side-head">
            <div>
              <div className="game-opp" style={{ marginBottom: 6 }}>
                <span className={`game-result ${resultClass(game.result)}`} style={{ width: 44, height: 28, fontSize: 11 }}>
                  {resultLetter(game.result)}
                </span>
                vs {game.oppUsername}
                {game.oppRating ? <span className="game-opp-rating">({game.oppRating})</span> : null}
              </div>
              <div className="game-sub">
                <span>{timeClassLabel(game.timeClass)}</span>
                <span>{formatTimeControl(game.timeControl)}</span>
                {/* The reason must be non-empty as well as a non-win — GameList
                    has always guarded both. Lichess emits "" for every draw
                    (it collapses agreement, repetition, the 50-move rule and
                    insufficient material into one status), so without this the
                    viewer printed a dangling "by" on every Lichess draw. */}
                {game.result !== "win" && resultReasonLabel(game.resultReason) && (
                  <span>by {resultReasonLabel(game.resultReason)}</span>
                )}
                {game.url && (
                  <a href={game.url} target="_blank" rel="noreferrer" style={{ color: "var(--bril)" }}>
                    open ↗
                  </a>
                )}
              </div>
            </div>
            {/* "Close" alone is ambiguous among the 57-plus controls in here. */}
            <button className="viewer-close" onClick={onClose} aria-label="Close game viewer">
              <Icon d="M6 6l12 12M18 6L6 18" />
            </button>
          </div>
        <div className="viewer-board">
          {exploring && brilNow ? <Continuation key={brilNow.ply} move={brilNow} onBack={() => setExploring(false)} /> : <>
          <Board
            fen={fen}
            orientation={orientation}
            lastMove={current ? { from: current.from, to: current.to } : null}
            brilliantSquare={brilNow ? brilNow.to : null}
            sacSquare={brilNow ? brilNow.sacSquare : null}
            seal={brilNow ? "!!" : null}
            arrow={brilNow ? { from: brilNow.from, to: brilNow.to } : null}
          />
          {/* This line already said the right thing on every step — the move
              number, the SAN, the evaluation — it just wasn't saying it out
              loud, so arrowing through a game was silent. Polite rather than
              assertive: someone holding Right to scrub should not have each
              intermediate move interrupt the last. */}
          {/* aria-live sits on the TEXT, not on this wrapper. It used to wrap
              the Share buttons too, so a GIF render — whose label ticks once per
              frame — mutated an atomic live region dozens of times and made a
              screen reader re-read the whole line, buttons included, on every
              percent. Focusable controls do not belong inside a live region. */}
          <div className={`eval-readout${brilNow ? " is-bril" : ""}`}>
            {brilNow ? (
              <>
                <span className="eval-line" aria-live="polite" aria-atomic="true">
                  Brilliant — <b>{brilNow.san}<span className="bangs">!!</span></b> · eval{" "}
                  {formatEval(brilNow.evalAfter, brilNow.mateIn)}
                </span>
                {/* The share buttons get their own row. Squeezed onto the
                    readout's line they wrapped, and a wrapped flex row inside
                    this column reported its one-line height — so the second
                    button was drawn on top of the replay controls below it. */}
                <span className="share-row">
                  <button
                    className="btn btn-bril btn-share"
                    onClick={() => onShare(brilNow, "png")}
                    disabled={share.kind !== null}
                  >
                    {shareLabel("png", "Share image")}
                  </button>
                  <button
                    className="btn btn-ghost btn-share"
                    onClick={() => onShare(brilNow, "gif")}
                    disabled={share.kind !== null}
                    title="The same card as a looping GIF — the move plays out"
                  >
                    {shareLabel("gif", "Share clip")}
                  </button>
                </span>
              </>
            ) : current ? (
              <span aria-live="polite" aria-atomic="true">
                {Math.floor(idx / 2) + 1}
                {current.color === "w" ? "." : "…"} <b>{current.san}</b>
              </span>
            ) : (
              <span aria-live="polite" aria-atomic="true">
                Starting position
              </span>
            )}
          </div>
          {/* Drawn icons rather than the media-control characters these used to
              be: ⏮ and ⏭ render as colour emoji on some phones and as tofu on
              older desktops, so the four buttons never matched each other. */}
          <div className="viewer-controls">
            <button className="ctrl-btn" onClick={() => go(0)} disabled={pos === 0} aria-label="First move">
              <Icon d="M7 5v14M18 6l-8 6 8 6z" fill />
            </button>
            <button className="ctrl-btn" onClick={() => go(pos - 1)} disabled={pos === 0} aria-label="Previous move">
              <Icon d="M15 5l-7 7 7 7" />
            </button>
            <button
              className="ctrl-btn"
              onClick={() => go(pos + 1)}
              disabled={pos === moves.length}
              aria-label="Next move"
            >
              <Icon d="M9 5l7 7-7 7" />
            </button>
            <button
              className="ctrl-btn"
              onClick={() => go(moves.length)}
              disabled={pos === moves.length}
              aria-label="Last move"
            >
              <Icon d="M17 5v14M6 6l8 6-8 6z" fill />
            </button>
          </div>
          {/* The arrow keys have always worked here and nothing said so. Hidden
              on touch screens, which have no arrow keys to press. */}
          <p className="viewer-hint">
            Use <kbd>←</kbd> and <kbd>→</kbd> to step through the game.
          </p>
          {brilNow ? (
            <div className="why-block">
              <div className="why-head">Why it&rsquo;s brilliant</div>
              <ul className="why-list">
                {reasonLines(brilNow).map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
              <button className="btn btn-bril" onClick={() => setExploring(true)}>Explore replies</button>
            </div>
          ) : null}
          </>}
        </div>

        <div className="viewer-side">


          <div className="movelist">
            {Array.from({ length: Math.ceil(moves.length / 2) }).map((_, row) => {
              const wi = row * 2;
              const bi = row * 2 + 1;
              return (
                <MoveRow
                  key={row}
                  no={row + 1}
                  whiteIdx={wi}
                  blackIdx={bi < moves.length ? bi : null}
                  whiteSan={moves[wi]?.san ?? ""}
                  blackSan={moves[bi]?.san ?? ""}
                  currentIdx={idx}
                  brilByPly={brilByPly}
                  onPick={(i) => go(i + 1)}
                />
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

/** A 24-unit line icon in the current text colour, for the viewer's controls. */
function Icon({ d, fill = false }: { d: string; fill?: boolean }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path
        d={d}
        fill={fill ? "currentColor" : "none"}
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * The red pen coming back round past where it started — the overshoot is what
 * separates a drawn circle from a rounded rectangle. One path, reused wherever
 * a move gets marked.
 */
export function InkCircle() {
  return (
    <svg className="circle-ink" viewBox="0 0 126 44" preserveAspectRatio="none" aria-hidden="true">
      <path d="M14 23 C14 10, 43 4, 67 5 C95 6, 118 11, 118 24 C118 36, 89 42, 61 41 C33 40, 14 35, 13 23 C12 15, 21 9, 33 6" />
    </svg>
  );
}

function MoveCell({
  index,
  san,
  current,
  bril,
  onPick,
}: {
  index: number;
  san: string;
  current: boolean;
  bril: boolean;
  onPick: (i: number) => void;
}) {
  if (!san) return <span />;
  return (
    <button
      className={["move-cell", current ? "is-current" : "", bril ? "is-bril" : ""].filter(Boolean).join(" ")}
      onClick={() => onPick(index)}
      aria-label={bril ? `${san} — brilliant` : san}
    >
      {bril ? (
        <span className="circled">
          {san}
          <InkCircle />
        </span>
      ) : (
        san
      )}
      {bril && (
        <span className="mini-bang" aria-hidden="true">
          !!
        </span>
      )}
    </button>
  );
}

function MoveRow({
  no,
  whiteIdx,
  blackIdx,
  whiteSan,
  blackSan,
  currentIdx,
  brilByPly,
  onPick,
}: {
  no: number;
  whiteIdx: number;
  blackIdx: number | null;
  whiteSan: string;
  blackSan: string;
  currentIdx: number;
  brilByPly: Map<number, Brilliancy>;
  onPick: (i: number) => void;
}) {
  return (
    <>
      <span className="move-no">{no}.</span>
      <MoveCell
        index={whiteIdx}
        san={whiteSan}
        current={currentIdx === whiteIdx}
        bril={brilByPly.has(whiteIdx)}
        onPick={onPick}
      />
      {blackIdx !== null ? (
        <MoveCell
          index={blackIdx}
          san={blackSan}
          current={currentIdx === blackIdx}
          bril={brilByPly.has(blackIdx)}
          onPick={onPick}
        />
      ) : (
        <span />
      )}
    </>
  );
}
