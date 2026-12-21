import { Chess } from "chess.js";

export function captureReplies(fen: string, square: string | null): string[] {
  if (!square) return [];
  return new Chess(fen).moves({ verbose: true })
    .filter(move => move.to === square && move.captured)
    .map(move => move.from + move.to + (move.promotion ?? ""));
}

export function lineFrames(fen: string, pv: readonly string[]) {
  const chess = new Chess(fen);
  const frames = [{ fen, san: "After the sacrifice", from: "", to: "" }];
  for (const uci of pv.slice(0, 16)) {
    if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)) break;
    try {
      const move = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
      frames.push({ fen: chess.fen(), san: move.san, from: move.from, to: move.to });
    } catch { break; }
  }
  return frames;
}
