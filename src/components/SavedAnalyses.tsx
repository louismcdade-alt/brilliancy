import { useRef, useState } from "react";
import { validateFen } from "chess.js";
import type { Brilliancy, Game } from "../types";

export interface SavedAnalysis { game: Game; brilliancies: Brilliancy[]; username: string; savedAt: number }
const KEY = "brilliancy.saved.v1";
export function useSavedAnalyses() {
  const [initial] = useState(() => {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw || raw.length > 3_000_000) return { enabled: false, records: [] as SavedAnalysis[] };
      const data = JSON.parse(raw);
      if (data.version !== 1 || !Array.isArray(data.records)) throw new Error();
      const records = data.records.filter((r: SavedAnalysis) => {
        if (!r?.game || typeof r.username !== "string" || !Array.isArray(r.brilliancies)) return false;
        const g = r.game;
        if (typeof g.pgn !== "string" || typeof g.id !== "string" || typeof g.oppUsername !== "string" || typeof g.timeControl !== "string" || typeof g.timeClass !== "string") return false;
        if (!["chesscom", "lichess"].includes(g.source) || !["w", "b"].includes(g.userColor)) return false;
        if (g.url && !/^https:\/\/(www\.)?(chess\.com|lichess\.org)\//.test(g.url)) return false;
        return r.brilliancies.every(b => typeof b.fenBefore === "string" && validateFen(b.fenBefore).ok && typeof b.fenAfter === "string" && validateFen(b.fenAfter).ok && typeof b.san === "string" && Number.isInteger(b.ply) && typeof b.evalAfter === "number" && typeof b.score === "number");
      }).slice(-50).map((r: SavedAnalysis) => ({ ...r, brilliancies: r.brilliancies.map(b => ({ ...b, game: r.game })) }));
      return { enabled: true, records: records as SavedAnalysis[] };
    } catch { return { enabled: false, records: [] as SavedAnalysis[] }; }
  });
  const [enabled, setEnabled] = useState(initial.enabled);
  const enabledRef = useRef(initial.enabled);
  const [records, setRecords] = useState(initial.records);
  const [error, setError] = useState("");
  function write(next: SavedAnalysis[]) {
    try {
      let kept = next.slice(-50);
      while (JSON.stringify(kept).length > 1_000_000 && kept.length) kept = kept.slice(1);
      localStorage.setItem(KEY, JSON.stringify({ version: 1, records: kept }));
      setRecords(kept); setEnabled(true); enabledRef.current = true; setError("");
    } catch { setError("This browser could not save the analysis. Check available storage or browser privacy settings."); }
  }
  function forget() {
    try { localStorage.removeItem(KEY); setEnabled(false); enabledRef.current = false; setRecords([]); setError(""); }
    catch { setError("This browser blocked deletion. Clear this site's data in your browser settings."); }
  }
  function save(record: SavedAnalysis) {
    if (!enabledRef.current) return;
    // Read the latest value because several games can finish in one render.
    let latest = records;
    try { latest = JSON.parse(localStorage.getItem(KEY) || "{}").records || records; } catch { /* retain current results */ }
    write([...latest.filter((r: SavedAnalysis) => !(r.game.source === record.game.source && r.game.id === record.game.id && r.game.userColor === record.game.userColor)), record]);
  }
  return { enabled, records, error, enable: () => write(records), forget, save };
}

export function SavedAnalyses({ store, onOpen }: { store: ReturnType<typeof useSavedAnalyses>; onOpen: (record: SavedAnalysis) => void }) {
  return <section className="wrap section saved-analyses" aria-labelledby="h-saved">
    <div className="saved-sheet">
      <div className="saved-head">
        <h2 id="h-saved">Saved on this device</h2>
        {/* Still a real checkbox — role, name and keyboard behaviour are the
            browser's own — drawn as a switch because it is a setting that stays
            on, not a one-off choice in a form. */}
        <label className="switch"><input type="checkbox" checked={store.enabled} onChange={e => e.target.checked ? store.enable() : store.forget()} /> <span>Save completed analyses on this device</span></label>
      </div>
      <p className="saved-note">Optional. Keeps up to 50 games here after you close the page. No account or cloud upload. Enable before scanning; turning it off deletes saved games.</p>
      {store.error && <p className="form-error" role="alert">{store.error}</p>}
      {store.records.length > 0 && <ul className="saved-list">{[...store.records].reverse().map(r => <li key={`${r.game.source}:${r.game.id}:${r.game.userColor}`}><button className="saved-row" onClick={() => onOpen(r)}><span className="saved-who">{r.username} vs {r.game.oppUsername}</span> <span className={`saved-count${r.brilliancies.length ? " is-bril" : ""}`}>· {r.brilliancies.length} brilliant {r.brilliancies.length === 1 ? "move" : "moves"}</span></button></li>)}</ul>}
      {store.enabled && <button className="btn btn-ghost saved-forget" onClick={store.forget}>Delete saved analyses &amp; turn off</button>}
    </div>
  </section>;
}
