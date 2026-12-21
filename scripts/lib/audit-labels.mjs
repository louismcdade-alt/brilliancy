import { chesscomLabels } from "../labels-louismcdade.mjs";

// Unrated review guards confirm specific positives but do not exhaustively
// label other moves. Do not turn their unlabelled moves into false positives.
const key = f => `${f.userColor}\n${f.pgn}`;
const positiveOnly = new Set(chesscomLabels.filter(g => g.rated === false).map(key));
export const hasCompleteLabels = fixture => !positiveOnly.has(key(fixture));
