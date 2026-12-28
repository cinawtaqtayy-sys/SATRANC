import {
  CastlingRights,
  Color,
  GameState,
  GameStatus,
  Move,
  MoveRecord,
  Piece,
  PieceType,
  Square,
} from './types';

export const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;
export const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'] as const;

export const PIECE_VALUES: Record<PieceType, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

export function oppositeColor(color: Color): Color {
  return color === 'w' ? 'b' : 'w';
}

export function squareToAlgebraic(sq: Square): string {
  return `${FILES[sq.col]}${RANKS[sq.row]}`;
}

export function squaresEqual(a: Square | null, b: Square | null): boolean {
  if (!a || !b) return false;
  return a.row === b.row && a.col === b.col;
}

export function cloneBoard(board: (Piece | null)[][]): (Piece | null)[][] {
  return board.map((row) => row.map((cell) => (cell ? { ...cell } : null)));
}

export function createInitialBoard(): (Piece | null)[][] {
  const backRank: PieceType[] = ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'];
  const board: (Piece | null)[][] = Array.from({ length: 8 }, () =>
    Array<Piece | null>(8).fill(null)
  );

  for (let col = 0; col < 8; col++) {
    board[0][col] = { type: backRank[col], color: 'b' };
    board[1][col] = { type: 'p', color: 'b' };
    board[6][col] = { type: 'p', color: 'w' };
    board[7][col] = { type: backRank[col], color: 'w' };
  }

  return board;
}

export function getPositionKey(
  board: (Piece | null)[][],
  turn: Color,
  castling: CastlingRights,
  enPassant: Square | null
): string {
  let key = '';
  for (let r = 0; r < 8; r++) {
    let empty = 0;
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (!p) {
        empty++;
      } else {
        if (empty > 0) {
          key += empty;
          empty = 0;
        }
        key += p.color === 'w' ? p.type.toUpperCase() : p.type;
      }
    }
    if (empty > 0) key += empty;
    if (r < 7) key += '/';
  }

  const castleStr =
    `${castling.wK ? 'K' : ''}${castling.wQ ? 'Q' : ''}${castling.bK ? 'k' : ''}${castling.bQ ? 'q' : ''}` || '-';
  const epStr = enPassant ? squareToAlgebraic(enPassant) : '-';
  return `${key} ${turn} ${castleStr} ${epStr}`;
}

export function createInitialGameState(): GameState {
  const board = createInitialBoard();
  const castling: CastlingRights = { wK: true, wQ: true, bK: true, bQ: true };
  const key = getPositionKey(board, 'w', castling, null);
  return {
    board,
    turn: 'w',
    castling,
    enPassant: null,
    halfMoveClock: 0,
    fullMoveNumber: 1,
    status: 'playing',
    winner: null,
    inCheck: false,
    history: [],
    positionCounts: { [key]: 1 },
  };
}

function inBounds(r: number, c: number): boolean {
  return r >= 0 && r < 8 && c >= 0 && c < 8;
}

export function findKing(board: (Piece | null)[][], color: Color): Square | null {
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (p && p.type === 'k' && p.color === color) {
        return { row: r, col: c };
      }
    }
  }
  return null;
}

export function isSquareAttacked(
  board: (Piece | null)[][],
  target: Square,
  byColor: Color
): boolean {
  const { row, col } = target;

  // Pawn attacks
  const pawnDir = byColor === 'w' ? 1 : -1;
  const pawnRow = row + pawnDir;
  if (inBounds(pawnRow, col - 1)) {
    const p = board[pawnRow][col - 1];
    if (p && p.color === byColor && p.type === 'p') return true;
  }
  if (inBounds(pawnRow, col + 1)) {
    const p = board[pawnRow][col + 1];
    if (p && p.color === byColor && p.type === 'p') return true;
  }

  // Knight attacks
  const knightOffsets = [
    [-2, -1],
    [-2, 1],
    [-1, -2],
    [-1, 2],
    [1, -2],
    [1, 2],
    [2, -1],
    [2, 1],
  ];
  for (const [dr, dc] of knightOffsets) {
    const r = row + dr;
    const c = col + dc;
    if (!inBounds(r, c)) continue;
    const p = board[r][c];
    if (p && p.color === byColor && p.type === 'n') return true;
  }

  // King attacks
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const r = row + dr;
      const c = col + dc;
      if (!inBounds(r, c)) continue;
      const p = board[r][c];
      if (p && p.color === byColor && p.type === 'k') return true;
    }
  }

  // Orthogonal (rook / queen)
  const orthoDirs = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ];
  for (const [dr, dc] of orthoDirs) {
    let r = row + dr;
    let c = col + dc;
    while (inBounds(r, c)) {
      const p = board[r][c];
      if (p) {
        if (p.color === byColor && (p.type === 'r' || p.type === 'q')) return true;
        break;
      }
      r += dr;
      c += dc;
    }
  }

  // Diagonal (bishop / queen)
  const diagDirs = [
    [-1, -1],
    [-1, 1],
    [1, -1],
    [1, 1],
  ];
  for (const [dr, dc] of diagDirs) {
    let r = row + dr;
    let c = col + dc;
    while (inBounds(r, c)) {
      const p = board[r][c];
      if (p) {
        if (p.color === byColor && (p.type === 'b' || p.type === 'q')) return true;
        break;
      }
      r += dr;
      c += dc;
    }
  }

  return false;
}

export function isKingInCheck(board: (Piece | null)[][], color: Color): boolean {
  const king = findKing(board, color);
  if (!king) return false;
  return isSquareAttacked(board, king, oppositeColor(color));
}

function generatePseudoMoves(
  board: (Piece | null)[][],
  turn: Color,
  castling: CastlingRights,
  enPassant: Square | null
): Move[] {
  const moves: Move[] = [];
  const enemy = oppositeColor(turn);

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const piece = board[r][c];
      if (!piece || piece.color !== turn) continue;
      const from: Square = { row: r, col: c };

      if (piece.type === 'p') {
        const dir = turn === 'w' ? -1 : 1;
        const startRow = turn === 'w' ? 6 : 1;
        const promoRow = turn === 'w' ? 0 : 7;

        const oneStep = r + dir;
        if (inBounds(oneStep, c) && !board[oneStep][c]) {
          if (oneStep === promoRow) {
            for (const promotion of ['q', 'r', 'b', 'n'] as const) {
              moves.push({ from, to: { row: oneStep, col: c }, piece, promotion });
            }
          } else {
            moves.push({ from, to: { row: oneStep, col: c }, piece });
            const twoStep = r + dir * 2;
            if (r === startRow && !board[twoStep][c]) {
              moves.push({ from, to: { row: twoStep, col: c }, piece });
            }
          }
        }

        for (const dc of [-1, 1]) {
          const nc = c + dc;
          if (!inBounds(oneStep, nc)) continue;
          const target = board[oneStep][nc];
          if (target && target.color === enemy) {
            if (oneStep === promoRow) {
              for (const promotion of ['q', 'r', 'b', 'n'] as const) {
                moves.push({
                  from,
                  to: { row: oneStep, col: nc },
                  piece,
                  captured: target,
                  promotion,
                });
              }
            } else {
              moves.push({
                from,
                to: { row: oneStep, col: nc },
                piece,
                captured: target,
              });
            }
          } else if (enPassant && enPassant.row === oneStep && enPassant.col === nc) {
            const epPawn = board[r][nc];
            if (epPawn && epPawn.color === enemy && epPawn.type === 'p') {
              moves.push({
                from,
                to: { row: oneStep, col: nc },
                piece,
                captured: epPawn,
                isEnPassant: true,
              });
            }
          }
        }
      } else if (piece.type === 'n') {
        const offsets = [
          [-2, -1],
          [-2, 1],
          [-1, -2],
          [-1, 2],
          [1, -2],
          [1, 2],
          [2, -1],
          [2, 1],
        ];
        for (const [dr, dc] of offsets) {
          const nr = r + dr;
          const nc = c + dc;
          if (!inBounds(nr, nc)) continue;
          const target = board[nr][nc];
          if (!target || target.color === enemy) {
            moves.push({
              from,
              to: { row: nr, col: nc },
              piece,
              captured: target ?? undefined,
            });
          }
        }
      } else if (piece.type === 'b' || piece.type === 'r' || piece.type === 'q') {
        const dirs: [number, number][] = [];
        if (piece.type === 'b' || piece.type === 'q') {
          dirs.push([-1, -1], [-1, 1], [1, -1], [1, 1]);
        }
        if (piece.type === 'r' || piece.type === 'q') {
          dirs.push([-1, 0], [1, 0], [0, -1], [0, 1]);
        }
        for (const [dr, dc] of dirs) {
          let nr = r + dr;
          let nc = c + dc;
          while (inBounds(nr, nc)) {
            const target = board[nr][nc];
            if (!target) {
              moves.push({ from, to: { row: nr, col: nc }, piece });
            } else {
              if (target.color === enemy) {
                moves.push({
                  from,
                  to: { row: nr, col: nc },
                  piece,
                  captured: target,
                });
              }
              break;
            }
            nr += dr;
            nc += dc;
          }
        }
      } else if (piece.type === 'k') {
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            if (dr === 0 && dc === 0) continue;
            const nr = r + dr;
            const nc = c + dc;
            if (!inBounds(nr, nc)) continue;
            const target = board[nr][nc];
            if (!target || target.color === enemy) {
              moves.push({
                from,
                to: { row: nr, col: nc },
                piece,
                captured: target ?? undefined,
              });
            }
          }
        }

        // Castling
        const homeRow = turn === 'w' ? 7 : 0;
        if (r === homeRow && c === 4 && !isSquareAttacked(board, from, enemy)) {
          const canK = turn === 'w' ? castling.wK : castling.bK;
          const canQ = turn === 'w' ? castling.wQ : castling.bQ;

          if (
            canK &&
            !board[homeRow][5] &&
            !board[homeRow][6] &&
            board[homeRow][7]?.type === 'r' &&
            board[homeRow][7]?.color === turn &&
            !isSquareAttacked(board, { row: homeRow, col: 5 }, enemy) &&
            !isSquareAttacked(board, { row: homeRow, col: 6 }, enemy)
          ) {
            moves.push({
              from,
              to: { row: homeRow, col: 6 },
              piece,
              isCastle: 'kingside',
            });
          }

          if (
            canQ &&
            !board[homeRow][3] &&
            !board[homeRow][2] &&
            !board[homeRow][1] &&
            board[homeRow][0]?.type === 'r' &&
            board[homeRow][0]?.color === turn &&
            !isSquareAttacked(board, { row: homeRow, col: 3 }, enemy) &&
            !isSquareAttacked(board, { row: homeRow, col: 2 }, enemy)
          ) {
            moves.push({
              from,
              to: { row: homeRow, col: 2 },
              piece,
              isCastle: 'queenside',
            });
          }
        }
      }
    }
  }

  return moves;
}

export function applyMoveToBoard(
  board: (Piece | null)[][],
  move: Move
): (Piece | null)[][] {
  const next = cloneBoard(board);
  next[move.from.row][move.from.col] = null;

  if (move.isEnPassant) {
    next[move.from.row][move.to.col] = null;
  }

  if (move.isCastle === 'kingside') {
    const r = move.from.row;
    next[r][5] = next[r][7];
    next[r][7] = null;
  } else if (move.isCastle === 'queenside') {
    const r = move.from.row;
    next[r][3] = next[r][0];
    next[r][0] = null;
  }

  next[move.to.row][move.to.col] = move.promotion
    ? { type: move.promotion, color: move.piece.color }
    : { ...move.piece };

  return next;
}

export function updateCastlingRights(
  castling: CastlingRights,
  move: Move
): CastlingRights {
  const next = { ...castling };

  if (move.piece.type === 'k') {
    if (move.piece.color === 'w') {
      next.wK = false;
      next.wQ = false;
    } else {
      next.bK = false;
      next.bQ = false;
    }
  }

  const revokeIfCorner = (sq: Square) => {
    if (sq.row === 7 && sq.col === 7) next.wK = false;
    if (sq.row === 7 && sq.col === 0) next.wQ = false;
    if (sq.row === 0 && sq.col === 7) next.bK = false;
    if (sq.row === 0 && sq.col === 0) next.bQ = false;
  };

  revokeIfCorner(move.from);
  revokeIfCorner(move.to);

  return next;
}

export function getLegalMovesForPosition(
  board: (Piece | null)[][],
  turn: Color,
  castling: CastlingRights,
  enPassant: Square | null
): Move[] {
  const pseudo = generatePseudoMoves(board, turn, castling, enPassant);
  return pseudo.filter((move) => {
    const nextBoard = applyMoveToBoard(board, move);
    return !isKingInCheck(nextBoard, turn);
  });
}

export function getLegalMoves(state: GameState): Move[] {
  if (state.status !== 'playing') return [];
  return getLegalMovesForPosition(
    state.board,
    state.turn,
    state.castling,
    state.enPassant
  );
}

export function getLegalMovesFrom(state: GameState, from: Square): Move[] {
  return getLegalMoves(state).filter(
    (m) => m.from.row === from.row && m.from.col === from.col
  );
}

export function isInsufficientMaterial(board: (Piece | null)[][]): boolean {
  const pieces: { piece: Piece; row: number; col: number }[] = [];
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (p && p.type !== 'k') {
        pieces.push({ piece: p, row: r, col: c });
      }
    }
  }

  if (pieces.length === 0) return true;
  if (pieces.length === 1) {
    const t = pieces[0].piece.type;
    return t === 'b' || t === 'n';
  }
  if (pieces.length === 2) {
    const [a, b] = pieces;
    if (
      a.piece.type === 'b' &&
      b.piece.type === 'b' &&
      a.piece.color !== b.piece.color
    ) {
      const aSquareColor = (a.row + a.col) % 2;
      const bSquareColor = (b.row + b.col) % 2;
      return aSquareColor === bSquareColor;
    }
  }
  return false;
}

function buildSan(
  move: Move,
  allLegalMoves: Move[],
  isCheck: boolean,
  isCheckmate: boolean
): string {
  if (move.isCastle === 'kingside') {
    return `O-O${isCheckmate ? '#' : isCheck ? '+' : ''}`;
  }
  if (move.isCastle === 'queenside') {
    return `O-O-O${isCheckmate ? '#' : isCheck ? '+' : ''}`;
  }

  let san = '';
  if (move.piece.type === 'p') {
    if (move.captured) {
      san += `${FILES[move.from.col]}x`;
    }
    san += squareToAlgebraic(move.to);
    if (move.promotion) {
      san += `=${move.promotion.toUpperCase()}`;
    }
  } else {
    san += move.piece.type.toUpperCase();
    const ambiguous = allLegalMoves.filter(
      (other) =>
        other.piece.type === move.piece.type &&
        other.to.row === move.to.row &&
        other.to.col === move.to.col &&
        (other.from.row !== move.from.row || other.from.col !== move.from.col)
    );
    if (ambiguous.length > 0) {
      const sameFile = ambiguous.some((o) => o.from.col === move.from.col);
      const sameRank = ambiguous.some((o) => o.from.row === move.from.row);
      if (!sameFile) {
        san += FILES[move.from.col];
      } else if (!sameRank) {
        san += RANKS[move.from.row];
      } else {
        san += squareToAlgebraic(move.from);
      }
    }
    if (move.captured) san += 'x';
    san += squareToAlgebraic(move.to);
  }

  if (isCheckmate) san += '#';
  else if (isCheck) san += '+';

  return san;
}

export function makeMove(state: GameState, move: Move): GameState {
  const allLegal = getLegalMovesForPosition(
    state.board,
    state.turn,
    state.castling,
    state.enPassant
  );

  const nextBoard = applyMoveToBoard(state.board, move);
  const nextCastling = updateCastlingRights(state.castling, move);
  const nextTurn = oppositeColor(state.turn);

  let nextEnPassant: Square | null = null;
  if (
    move.piece.type === 'p' &&
    Math.abs(move.to.row - move.from.row) === 2
  ) {
    nextEnPassant = {
      row: (move.from.row + move.to.row) / 2,
      col: move.from.col,
    };
  }

  const nextHalfMove =
    move.piece.type === 'p' || move.captured ? 0 : state.halfMoveClock + 1;
  const nextFullMove =
    state.turn === 'b' ? state.fullMoveNumber + 1 : state.fullMoveNumber;

  const nextInCheck = isKingInCheck(nextBoard, nextTurn);
  const nextLegalMoves = getLegalMovesForPosition(
    nextBoard,
    nextTurn,
    nextCastling,
    nextEnPassant
  );

  const fenKey = getPositionKey(nextBoard, nextTurn, nextCastling, nextEnPassant);
  const nextCounts = {
    ...state.positionCounts,
    [fenKey]: (state.positionCounts[fenKey] ?? 0) + 1,
  };

  let status: GameStatus = 'playing';
  let winner: Color | null = null;
  let isCheckmate = false;

  if (nextLegalMoves.length === 0) {
    if (nextInCheck) {
      status = 'checkmate';
      winner = state.turn;
      isCheckmate = true;
    } else {
      status = 'stalemate';
    }
  } else if (nextCounts[fenKey] >= 3) {
    status = 'draw_repetition';
  } else if (nextHalfMove >= 100) {
    status = 'draw_fifty';
  } else if (isInsufficientMaterial(nextBoard)) {
    status = 'draw_insufficient';
  }

  const san = buildSan(move, allLegal, nextInCheck, isCheckmate);
  const record: MoveRecord = {
    ...move,
    san,
    fenKey,
    isCheck: nextInCheck,
    isCheckmate,
    moveNumber: state.fullMoveNumber,
  };

  return {
    board: nextBoard,
    turn: nextTurn,
    castling: nextCastling,
    enPassant: nextEnPassant,
    halfMoveClock: nextHalfMove,
    fullMoveNumber: nextFullMove,
    status,
    winner,
    inCheck: nextInCheck,
    history: [...state.history, record],
    positionCounts: nextCounts,
  };
}

export function replayHistory(history: MoveRecord[], upToCount: number): GameState {
  let state = createInitialGameState();
  const limit = Math.max(0, Math.min(history.length, upToCount));
  for (let i = 0; i < limit; i++) {
    const rec = history[i];
    state = makeMove(state, {
      from: rec.from,
      to: rec.to,
      piece: rec.piece,
      captured: rec.captured,
      promotion: rec.promotion,
      isCastle: rec.isCastle,
      isEnPassant: rec.isEnPassant,
    });
  }
  return state;
}

export function getCapturedPieces(history: MoveRecord[]): {
  capturedByWhite: Piece[];
  capturedByBlack: Piece[];
  materialDiff: number; // positive = white leads
} {
  const order: Record<PieceType, number> = { q: 0, r: 1, b: 2, n: 3, p: 4, k: 5 };
  const capturedByWhite: Piece[] = [];
  const capturedByBlack: Piece[] = [];
  let whitePts = 0;
  let blackPts = 0;

  for (const m of history) {
    if (!m.captured) continue;
    if (m.piece.color === 'w') {
      capturedByWhite.push(m.captured);
      whitePts += PIECE_VALUES[m.captured.type];
    } else {
      capturedByBlack.push(m.captured);
      blackPts += PIECE_VALUES[m.captured.type];
    }
  }

  capturedByWhite.sort((a, b) => order[a.type] - order[b.type]);
  capturedByBlack.sort((a, b) => order[a.type] - order[b.type]);

  return {
    capturedByWhite,
    capturedByBlack,
    materialDiff: whitePts - blackPts,
  };
}

export function exportPGN(state: GameState): string {
  const lines: string[] = [];
  let result = '*';
  if (state.winner === 'w') result = '1-0';
  else if (state.winner === 'b') result = '0-1';
  else if (state.status !== 'playing') result = '1/2-1/2';

  const date = new Date().toISOString().slice(0, 10).replace(/-/g, '.');
  lines.push(`[Event "Satranç Oyunu"]`);
  lines.push(`[Date "${date}"]`);
  lines.push(`[Result "${result}"]`);
  lines.push('');

  const moves: string[] = [];
  for (let i = 0; i < state.history.length; i += 2) {
    const num = Math.floor(i / 2) + 1;
    const white = state.history[i]?.san ?? '';
    const black = state.history[i + 1]?.san ?? '';
    moves.push(black ? `${num}. ${white} ${black}` : `${num}. ${white}`);
  }
  lines.push(`${moves.join(' ')} ${result}`.trim());
  return lines.join('\n');
}

export function moveToUci(move: Move): string {
  return `${squareToAlgebraic(move.from)}${squareToAlgebraic(move.to)}${move.promotion ?? ''}`;
}

export function replayUciMoves(uciList: string[]): GameState {
  let state = createInitialGameState();
  for (const uci of uciList) {
    if (uci.length < 4) break;
    const fromFile = FILES.indexOf(uci[0] as (typeof FILES)[number]);
    const fromRank = RANKS.indexOf(uci[1] as (typeof RANKS)[number]);
    const toFile = FILES.indexOf(uci[2] as (typeof FILES)[number]);
    const toRank = RANKS.indexOf(uci[3] as (typeof RANKS)[number]);
    const promo = uci[4] as Exclude<PieceType, 'p' | 'k'> | undefined;
    if (fromFile < 0 || fromRank < 0 || toFile < 0 || toRank < 0) break;

    const legal = getLegalMoves(state);
    const found = legal.find(
      (m) =>
        m.from.row === fromRank &&
        m.from.col === fromFile &&
        m.to.row === toRank &&
        m.to.col === toFile &&
        (promo ? m.promotion === promo : !m.promotion)
    );
    if (!found) break;
    state = makeMove(state, found);
  }
  return state;
}
