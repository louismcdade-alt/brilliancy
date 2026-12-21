// New negative controls, selected before running the shipping model.
// These establish elementary failure cases, not chess.com label agreement.
export const auditFixtures = [
  { name: "Unprotected queen capture loses to a knight", pgn: "1. e4 e5 2. Qh5 Nc6 3. Qxe5+ Nxe5", userColor: "w" },
  { name: "Early bishop offer leaves White a piece down", pgn: "1. e4 e5 2. Bc4 Nc6 3. Bxf7+ Kxf7", userColor: "w" },
  { name: "Black queen offer loses to a knight", pgn: "1. e4 e5 2. Nc3 Qh4 3. Nf3 Qxe4+ 4. Nxe4", userColor: "b" },
  { name: "Routine opening exchanges are not sacrifices", pgn: "1. e4 e5 2. Nf3 Nc6 3. d4 exd4 4. Nxd4 Nxd4 5. Qxd4", userColor: "w" },
  { name: "Quiet development has no brilliancies", pgn: "1. Nf3 Nf6 2. g3 g6 3. Bg2 Bg7 4. O-O O-O 5. d3 d6", userColor: "w" },
].map(f => ({ ...f, half: "audit", expected: [] }));
