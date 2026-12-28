import {
  applyMoveToBoard,
  getLegalMovesForPosition,
  isKingInCheck,
  oppositeColor,
  updateCastlingRights,
} from './engine';
import {
  CastlingRights,
  Color,
  Difficulty,
  GameState,
  Move,
  Piece,
  PieceType,
  Square,
} from './types';

const MAT_VALUE: Record<PieceType, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 20000,
};

// Piece-square tables from White's perspective (row 0 = rank 8, row 7 = rank 1)
const PST_PAWN = [
  [0, 0, 0, 0, 0, 0, 0, 0],
  [50, 50, 50, 50, 50, 50, 50, 50],
  [10, 10, 20, 30, 30, 20, 10, 10],
  [5, 5, 10, 27, 27, 10, 5, 5],
  [0, 0, 0, 24, 24, 0, 0, 0],
  [5, -5, -10, 0, 0, -10, -5, 5],
  [5, 10, 10, -20, -20, 10, 10, 5],
  [0, 0, 0, 0, 0, 0, 0, 0],
];

const PST_KNIGHT = [
  [-50, -40, -30, -30, -30, -30, -40, -50],
  [-40, -20, 0, 0, 0, 0, -20, -40],
  [-30, 0, 12, 16, 16, 12, 0, -30],
  [-30, 5, 16, 22, 22, 16, 5, -30],
  [-30, 0, 16, 22, 22, 16, 0, -30],
  [-30, 5, 12, 16, 16, 12, 5, -30],
  [-40, -20, 0, 5, 5, 0, -20, -40],
  [-50, -40, -30, -30, -30, -30, -40, -50],
];

const PST_BISHOP = [
  [-20, -10, -10, -10, -10, -10, -10, -20],
  [-10, 0, 0, 0, 0, 0, 0, -10],
  [-10, 0, 8, 12, 12, 8, 0, -10],
  [-10, 6, 8, 12, 12, 8, 6, -10],
  [-10, 0, 12, 12, 12, 12, 0, -10],
  [-10, 10, 10, 10, 10, 10, 10, -10],
  [-10, 6, 0, 0, 0, 0, 6, -10],
  [-20, -10, -10, -10, -10, -10, -10, -20],
];

const PST_ROOK = [
  [0, 0, 0, 0, 0, 0, 0, 0],
  [6, 12, 12, 12, 12, 12, 12, 6],
  [-5, 0, 0, 0, 0, 0, 0, -5],
  [-5, 0, 0, 0, 0, 0, 0, -5],
  [-5, 0, 0, 0, 0, 0, 0, -5],
  [-5, 0, 0, 0, 0, 0, 0, -5],
  [-5, 0, 0, 0, 0, 0, 0, -5],
  [0, 0, 2, 6, 6, 2, 0, 0],
];

const PST_QUEEN = [
  [-20, -10, -10, -5, -5, -10, -10, -20],
  [-10, 0, 0, 0, 0, 0, 0, -10],
  [-10, 0, 5, 5, 5, 5, 0, -10],
  [-5, 0, 5, 5, 5, 5, 0, -5],
  [0, 0, 5, 5, 5, 5, 0, -5],
  [-10, 5, 5, 5, 5, 5, 0, -10],
  [-10, 0, 5, 0, 0, 0, 0, -10],
  [-20, -10, -10, -5, -5, -10, -10, -20],
];

const PST_KING_MID = [
  [-30, -40, -40, -50, -50, -40, -40, -30],
  [-30, -40, -40, -50, -50, -40, -40, -30],
  [-30, -40, -40, -50, -50, -40, -40, -30],
  [-30, -40, -40, -50, -50, -40, -40, -30],
  [-20, -30, -30, -40, -40, -30, -30, -20],
  [-10, -20, -20, -20, -20, -20, -20, -10],
  [20, 20, 0, 0, 0, 0, 20, 20],
  [20, 32, 10, 0, 0, 10, 32, 20],
];

const PST_KING_END = [
  [-50, -40, -30, -20, -20, -30, -40, -50],
  [-30, -20, -10, 0, 0, -10, -20, -30],
  [-30, -10, 20, 30, 30, 20, -10, -30],
  [-30, -10, 30, 40, 40, 30, -10, -30],
  [-30, -10, 30, 40, 40, 30, -10, -30],
  [-30, -10, 20, 30, 30, 20, -10, -30],
  [-30, -30, 0, 0, 0, 0, -30, -30],
  [-50, -30, -30, -30, -30, -30, -30, -50],
];

function evaluateBoard(board: (Piece | null)[][], turn: Color): number {
  let score = 0;
  let nonPawnMaterial = 0;
  let whiteBishops = 0;
  let blackBishops = 0;
  const whitePawnsByFile = [0, 0, 0, 0, 0, 0, 0, 0];
  const blackPawnsByFile = [0, 0, 0, 0, 0, 0, 0, 0];
  const whitePawnMinRow = [8, 8, 8, 8, 8, 8, 8, 8];
  const blackPawnMaxRow = [-1, -1, -1, -1, -1, -1, -1, -1];

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (!p) continue;
      if (p.type !== 'p' && p.type !== 'k') {
        nonPawnMaterial += MAT_VALUE[p.type];
      }
      if (p.type === 'b') {
        if (p.color === 'w') whiteBishops++;
        else blackBishops++;
      } else if (p.type === 'p') {
        if (p.color === 'w') {
          whitePawnsByFile[c]++;
          if (r < whitePawnMinRow[c]) whitePawnMinRow[c] = r;
        } else {
          blackPawnsByFile[c]++;
          if (r > blackPawnMaxRow[c]) blackPawnMaxRow[c] = r;
        }
      }
    }
  }

  const isEndgame = nonPawnMaterial < 2600;

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (!p) continue;
      const pr = p.color === 'w' ? r : 7 - r;
      let pst = 0;
      let extra = 0;
      switch (p.type) {
        case 'p':
          pst = PST_PAWN[pr][c];
          // Center pawn control bonus
          if ((r === 3 || r === 4) && (c === 3 || c === 4)) {
            extra += 14;
          }
          // Passed pawn bonus
          if (p.color === 'w') {
            let passed = true;
            for (let fc = Math.max(0, c - 1); fc <= Math.min(7, c + 1); fc++) {
              if (blackPawnMaxRow[fc] > r && blackPawnMaxRow[fc] !== -1) {
                passed = false;
                break;
              }
            }
            if (passed) extra += (6 - r) * 14;
          } else {
            let passed = true;
            for (let fc = Math.max(0, c - 1); fc <= Math.min(7, c + 1); fc++) {
              if (whitePawnMinRow[fc] < r && whitePawnMinRow[fc] !== 8) {
                passed = false;
                break;
              }
            }
            if (passed) extra += (r - 1) * 14;
          }
          break;
        case 'n':
          pst = PST_KNIGHT[pr][c];
          break;
        case 'b':
          pst = PST_BISHOP[pr][c];
          break;
        case 'r':
          pst = PST_ROOK[pr][c];
          // Rook on open / semi-open file bonus
          if (p.color === 'w') {
            if (whitePawnsByFile[c] === 0 && blackPawnsByFile[c] === 0) extra += 22;
            else if (whitePawnsByFile[c] === 0) extra += 12;
          } else {
            if (blackPawnsByFile[c] === 0 && whitePawnsByFile[c] === 0) extra += 22;
            else if (blackPawnsByFile[c] === 0) extra += 12;
          }
          break;
        case 'q':
          pst = PST_QUEEN[pr][c];
          break;
        case 'k':
          pst = isEndgame ? PST_KING_END[pr][c] : PST_KING_MID[pr][c];
          break;
      }
      const val = MAT_VALUE[p.type] + pst + extra;
      score += p.color === 'w' ? val : -val;
    }
  }

  // Doubled pawn penalty
  for (let c = 0; c < 8; c++) {
    if (whitePawnsByFile[c] > 1) score -= (whitePawnsByFile[c] - 1) * 15;
    if (blackPawnsByFile[c] > 1) score += (blackPawnsByFile[c] - 1) * 15;
  }

  // Bishop pair bonus
  if (whiteBishops >= 2) score += 35;
  if (blackBishops >= 2) score -= 35;

  return turn === 'w' ? score : -score;
}

function scoreMoveForOrder(move: Move): number {
  let s = 0;
  if (move.captured) {
    s += 10 * MAT_VALUE[move.captured.type] - MAT_VALUE[move.piece.type] + 1000;
  }
  if (move.promotion) {
    s += MAT_VALUE[move.promotion] + 800;
  }
  if (move.isCastle) {
    s += 120;
  }
  // Prefer central squares slightly
  const centerDist = Math.abs(3.5 - move.to.row) + Math.abs(3.5 - move.to.col);
  s += Math.round((7 - centerDist) * 2);
  return s;
}

function orderMoves(moves: Move[]): Move[] {
  return [...moves].sort((a, b) => scoreMoveForOrder(b) - scoreMoveForOrder(a));
}

function quiescence(
  board: (Piece | null)[][],
  turn: Color,
  castling: CastlingRights,
  enPassant: Square | null,
  alpha: number,
  beta: number,
  qDepth: number
): number {
  const standPat = evaluateBoard(board, turn);
  if (qDepth === 0) return standPat;
  if (standPat >= beta) return beta;
  let localAlpha = Math.max(alpha, standPat);

  const captures = orderMoves(
    getLegalMovesForPosition(board, turn, castling, enPassant).filter(
      (m) => Boolean(m.captured || m.promotion)
    )
  );

  for (const move of captures) {
    const nextBoard = applyMoveToBoard(board, move);
    const nextCastling = updateCastlingRights(castling, move);
    const score = -quiescence(
      nextBoard,
      oppositeColor(turn),
      nextCastling,
      null,
      -beta,
      -localAlpha,
      qDepth - 1
    );
    if (score >= beta) return beta;
    if (score > localAlpha) localAlpha = score;
  }

  return localAlpha;
}

const MATE_SCORE = 50000;

function negamax(
  board: (Piece | null)[][],
  turn: Color,
  castling: CastlingRights,
  enPassant: Square | null,
  depth: number,
  alpha: number,
  beta: number,
  ply: number,
  useQuiescence: boolean
): number {
  const moves = getLegalMovesForPosition(board, turn, castling, enPassant);

  if (moves.length === 0) {
    if (isKingInCheck(board, turn)) {
      return -MATE_SCORE + ply;
    }
    return 0;
  }

  if (depth === 0) {
    return useQuiescence
      ? quiescence(board, turn, castling, enPassant, alpha, beta, 3)
      : evaluateBoard(board, turn);
  }

  let best = -Infinity;
  let localAlpha = alpha;
  const ordered = orderMoves(moves);

  for (const move of ordered) {
    const nextBoard = applyMoveToBoard(board, move);
    const nextCastling = updateCastlingRights(castling, move);
    let nextEp: Square | null = null;
    if (move.piece.type === 'p' && Math.abs(move.to.row - move.from.row) === 2) {
      nextEp = { row: (move.from.row + move.to.row) / 2, col: move.from.col };
    }

    const score = -negamax(
      nextBoard,
      oppositeColor(turn),
      nextCastling,
      nextEp,
      depth - 1,
      -beta,
      -localAlpha,
      ply + 1,
      useQuiescence
    );

    if (score > best) best = score;
    if (score > localAlpha) localAlpha = score;
    if (localAlpha >= beta) break;
  }

  return best;
}

export function findBestMove(state: GameState, difficulty: Difficulty): Move | null {
  const moves = getLegalMovesForPosition(
    state.board,
    state.turn,
    state.castling,
    state.enPassant
  );
  if (moves.length === 0) return null;
  if (moves.length === 1) return moves[0];

  const ordered = orderMoves(moves);

  // Opening book picks for natural classical play in Medium & Hard
  if (difficulty !== 'easy' && state.history.length <= 3) {
    const key = state.history
      .map((m) => `${m.from.row}${m.from.col}${m.to.row}${m.to.col}`)
      .join(' ');
    const bookMap: Record<string, string[]> = {
      '': ['6444', '6343', '6242', '7655'], // e4, d4, c4, Nf3
      '6444': ['1434', '1232', '1222', '1424'], // e5, c5, c6, e6
      '6343': ['1333', '0625', '1424'], // d5, Nf6, e6
      '6242': ['1434', '0625', '1232'], // e5, Nf6, c5
      '7655': ['1333', '0625', '1232'], // d5, Nf6, c5
      '6444 1434': ['7655', '7152', '6545'], // Nf3, Nc3, f4
      '6444 1222': ['6343'], // d4 vs Caro-Kann
      '6444 1424': ['6343'], // d4 vs French
      '6343 0625': ['6242', '7655', '6656'], // c4, Nf3, g3
      '6343 1333': ['6242', '7655', '7245'], // c4, Nf3, Bf4
    };
    const choices = bookMap[key];
    if (choices && choices.length > 0) {
      const target = choices[Math.floor(Math.random() * choices.length)];
      const match = moves.find(
        (m) =>
          `${m.from.row}${m.from.col}${m.to.row}${m.to.col}` === target
      );
      if (match) return match;
    }
  }

  if (difficulty === 'easy') {
    // Score at depth 1 and pick randomly among top moves with generous tolerance
    const scored = ordered.map((move) => {
      const nextBoard = applyMoveToBoard(state.board, move);
      const nextCastling = updateCastlingRights(state.castling, move);
      const val = -negamax(
        nextBoard,
        oppositeColor(state.turn),
        nextCastling,
        null,
        0,
        -Infinity,
        Infinity,
        1,
        false
      );
      return { move, score: val + (Math.random() - 0.5) * 140 };
    });
    scored.sort((a, b) => b.score - a.score);
    const pool = scored.slice(0, Math.min(3, scored.length));
    return pool[Math.floor(Math.random() * pool.length)].move;
  }

  const depth = difficulty === 'medium' ? 2 : 3;

  if (difficulty === 'medium') {
    const scored: { move: Move; score: number }[] = [];
    for (const move of ordered) {
      const nextBoard = applyMoveToBoard(state.board, move);
      const nextCastling = updateCastlingRights(state.castling, move);
      let nextEp: Square | null = null;
      if (move.piece.type === 'p' && Math.abs(move.to.row - move.from.row) === 2) {
        nextEp = { row: (move.from.row + move.to.row) / 2, col: move.from.col };
      }
      const score = -negamax(
        nextBoard,
        oppositeColor(state.turn),
        nextCastling,
        nextEp,
        depth - 1,
        -Infinity,
        Infinity,
        1,
        true // quiescence enabled so Medium never hangs simple captures
      );
      scored.push({ move, score });
    }
    scored.sort((a, b) => b.score - a.score);
    const nearBest = scored.filter((s) => s.score >= scored[0].score - 25);
    return nearBest[Math.floor(Math.random() * Math.min(2, nearBest.length))].move;
  }

  // Hard: strict alpha-beta depth-3 + quiescence + forced-mate check
  const myColor = state.turn;
  const opp = oppositeColor(myColor);
  let bestScore = -Infinity;
  let bestMove: Move = ordered[0];
  let alpha = -Infinity;

  for (const move of ordered) {
    const nextBoard = applyMoveToBoard(state.board, move);
    const nextCastling = updateCastlingRights(state.castling, move);
    let nextEp: Square | null = null;
    if (move.piece.type === 'p' && Math.abs(move.to.row - move.from.row) === 2) {
      nextEp = { row: (move.from.row + move.to.row) / 2, col: move.from.col };
    }

    // Immediate forced mate check for Hard AI
    if (canForceMate(nextBoard, opp, nextCastling, nextEp, 1, myColor)) {
      return move;
    }

    let score = -negamax(
      nextBoard,
      opp,
      nextCastling,
      nextEp,
      depth - 1,
      -Infinity,
      -alpha,
      1,
      true
    );

    if (canForceMate(nextBoard, opp, nextCastling, nextEp, 3, myColor)) {
      score = MATE_SCORE - 3;
    }

    if (score > bestScore) {
      bestScore = score;
      bestMove = move;
      alpha = score;
    }
  }

  return bestMove;
}

/**
 * Returns approximate position evaluation in pawns from White's perspective.
 * Positive values favor White, negative values favor Black.
 */
export function evaluatePosition(state: GameState): number {
  if (state.status === 'checkmate') {
    return state.winner === 'w' ? 99 : -99;
  }
  if (
    state.status === 'stalemate' ||
    state.status === 'draw_repetition' ||
    state.status === 'draw_fifty' ||
    state.status === 'draw_insufficient' ||
    state.status === 'draw_agreement'
  ) {
    return 0;
  }
  const cp = evaluateBoard(state.board, 'w');
  return Math.max(-20, Math.min(20, cp / 100));
}

export interface ScoredMove {
  move: Move;
  score: number; // centipawns from state.turn perspective
}

/**
 * Fast tactical search for forced checkmate within `maxPlies` half-moves.
 * Only checks forcing lines (checks for attacker, all legal replies for defender),
 * so mate-in-1/2/3 traps (like ...Ne3! -> fxe3 Qh4+ g3 Qxg3#) are found in milliseconds.
 */
function canForceMate(
  board: (Piece | null)[][],
  turn: Color,
  castling: CastlingRights,
  enPassant: Square | null,
  pliesLeft: number,
  attackerColor: Color
): boolean {
  const moves = getLegalMovesForPosition(board, turn, castling, enPassant);

  if (moves.length === 0) {
    return isKingInCheck(board, turn) && turn !== attackerColor;
  }
  if (pliesLeft <= 0) return false;

  if (turn === attackerColor) {
    // Attacker tries checks first (forcing mate lines)
    const forcing = moves.filter((m) => {
      const nb = applyMoveToBoard(board, m);
      return isKingInCheck(nb, oppositeColor(turn));
    });
    for (const move of forcing) {
      const nb = applyMoveToBoard(board, move);
      const nc = updateCastlingRights(castling, move);
      let nextEp: Square | null = null;
      if (move.piece.type === 'p' && Math.abs(move.to.row - move.from.row) === 2) {
        nextEp = { row: (move.from.row + move.to.row) / 2, col: move.from.col };
      }
      if (canForceMate(nb, oppositeColor(turn), nc, nextEp, pliesLeft - 1, attackerColor)) {
        return true;
      }
    }
    return false;
  }

  // Defender must find at least one reply that escapes mate
  for (const move of moves) {
    const nb = applyMoveToBoard(board, move);
    const nc = updateCastlingRights(castling, move);
    let nextEp: Square | null = null;
    if (move.piece.type === 'p' && Math.abs(move.to.row - move.from.row) === 2) {
      nextEp = { row: (move.from.row + move.to.row) / 2, col: move.from.col };
    }
    if (!canForceMate(nb, oppositeColor(turn), nc, nextEp, pliesLeft - 1, attackerColor)) {
      return false;
    }
  }
  return true;
}

/**
 * Returns mate score if `attackerColor` has a forced checkmate within `maxPlies`
 * (e.g., maxPlies=4 checks mate-in-2).
 */
export function hasForcedMate(
  state: GameState,
  attackerColor: Color,
  maxPlies = 4
): boolean {
  return canForceMate(
    state.board,
    state.turn,
    state.castling,
    state.enPassant,
    maxPlies,
    attackerColor
  );
}

/**
 * Evaluates a position deeply with alpha-beta + quiescence from `state.turn`'s perspective.
 * Also runs a fast forced-mate search so tactical sacrifices (like ...Ne3! -> fxe3 Qh4+ g3 Qxg3#)
 * and mate blunders are scored accurately.
 */
export function evaluatePositionDeep(
  state: GameState,
  depth = 2
): number {
  const myTurn = state.turn;
  const opp = oppositeColor(myTurn);

  if (state.status === 'checkmate') {
    return state.winner === myTurn ? MATE_SCORE : -MATE_SCORE;
  }
  if (
    state.status === 'stalemate' ||
    state.status === 'draw_repetition' ||
    state.status === 'draw_fifty' ||
    state.status === 'draw_insufficient' ||
    state.status === 'draw_agreement'
  ) {
    return 0;
  }

  // Fast forced mate detection for both sides (mate-in-2 = 4 plies, defender reply = 3 plies)
  if (canForceMate(state.board, myTurn, state.castling, state.enPassant, 3, myTurn)) {
    return MATE_SCORE - 3;
  }
  if (canForceMate(state.board, myTurn, state.castling, state.enPassant, 4, opp)) {
    return -(MATE_SCORE - 4);
  }

  return negamax(
    state.board,
    myTurn,
    state.castling,
    state.enPassant,
    depth,
    -Infinity,
    Infinity,
    0,
    true
  );
}

/**
 * Evaluates all legal moves using quiescence search + forced-mate detection.
 * Used by the Chess.com-style Coach to accurately detect Brilliant sacrifices & Blunders.
 */
export function analyzeTopMoves(state: GameState, depth = 2): ScoredMove[] {
  const moves = getLegalMovesForPosition(
    state.board,
    state.turn,
    state.castling,
    state.enPassant
  );
  if (moves.length === 0) return [];
  const ordered = orderMoves(moves);
  const myColor = state.turn;
  const opp = oppositeColor(myColor);

  // First pass: fast depth-2 alpha-beta with quiescence so captures/trades don't suffer horizon errors
  const results: ScoredMove[] = ordered.map((move) => {
    const nextBoard = applyMoveToBoard(state.board, move);
    const nextCastling = updateCastlingRights(state.castling, move);
    let nextEp: Square | null = null;
    if (move.piece.type === 'p' && Math.abs(move.to.row - move.from.row) === 2) {
      nextEp = { row: (move.from.row + move.to.row) / 2, col: move.from.col };
    }

    // Check forced mate-in-1 / mate-in-2 for either side
    if (canForceMate(nextBoard, opp, nextCastling, nextEp, 1, myColor)) {
      return { move, score: MATE_SCORE - 1 };
    }
    if (canForceMate(nextBoard, opp, nextCastling, nextEp, 2, opp)) {
      return { move, score: -(MATE_SCORE - 2) };
    }

    let score = -negamax(
      nextBoard,
      opp,
      nextCastling,
      nextEp,
      Math.max(0, depth - 1),
      -Infinity,
      Infinity,
      1,
      true
    );

    // For promising tactical checks or sacrifices, look deeper for mate-in-2/3
    const givesCheck = isKingInCheck(nextBoard, opp);
    if (givesCheck || move.captured || score < -100) {
      if (canForceMate(nextBoard, opp, nextCastling, nextEp, 3, myColor)) {
        score = MATE_SCORE - 3;
      } else if (canForceMate(nextBoard, opp, nextCastling, nextEp, 4, opp)) {
        score = -(MATE_SCORE - 4);
      }
    }

    return { move, score };
  });

  // Extra check: verify top sacrificial moves that look losing at depth-2 actually have a forced mate or tactic
  const oppColor = oppositeColor(myColor);
  for (let i = 0; i < results.length; i++) {
    const entry = results[i];
    if (entry.move.piece.type === 'p' || entry.move.piece.type === 'k') continue;
    if (entry.score >= MATE_SCORE - 10) continue;
    const nextBoard = applyMoveToBoard(state.board, entry.move);
    const nextCastling = updateCastlingRights(state.castling, entry.move);
    const nextEp: Square | null = null;

    // If the opponent can capture on entry.move.to (a sacrifice!), check if accepting loses to a mate-in-2!
    const oppReplies = getLegalMovesForPosition(nextBoard, oppColor, nextCastling, nextEp);
    const takesOnTarget = oppReplies.filter(
      (r) => r.to.row === entry.move.to.row && r.to.col === entry.move.to.col
    );
    if (takesOnTarget.length > 0 && oppReplies.length > 0) {
      // Does taking on the target allow a forced mate for us?
      const allCapturesLoseToMate = takesOnTarget.every((cap) => {
        const afterCap = applyMoveToBoard(nextBoard, cap);
        const afterCapCastle = updateCastlingRights(nextCastling, cap);
        return canForceMate(afterCap, myColor, afterCapCastle, null, 3, myColor);
      });
      if (allCapturesLoseToMate) {
        // Opponent must decline taking our piece; find their best defensive reply (minimizing our score)
        let worstForAttacker = Infinity;
        for (const reply of oppReplies) {
          if (reply.to.row === entry.move.to.row && reply.to.col === entry.move.to.col) {
            continue;
          }
          const nb2 = applyMoveToBoard(nextBoard, reply);
          const nc2 = updateCastlingRights(nextCastling, reply);
          const s2 = canForceMate(nb2, myColor, nc2, null, 3, myColor)
            ? MATE_SCORE - 4
            : negamax(nb2, myColor, nc2, null, 1, -Infinity, Infinity, 2, true);
          if (s2 < worstForAttacker) worstForAttacker = s2;
        }
        const declineScore =
          worstForAttacker === Infinity ? MATE_SCORE - 3 : worstForAttacker;
        entry.score = Math.max(entry.score, declineScore);
      }
    }
  }

  results.sort((a, b) => b.score - a.score);
  return results;
}



