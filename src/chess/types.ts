export type Color = 'w' | 'b';

export type PieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';

export interface Piece {
  type: PieceType;
  color: Color;
}

export interface Square {
  row: number; // 0 = rank 8, 7 = rank 1
  col: number; // 0 = file a, 7 = file h
}

export interface CastlingRights {
  wK: boolean;
  wQ: boolean;
  bK: boolean;
  bQ: boolean;
}

export interface Move {
  from: Square;
  to: Square;
  piece: Piece;
  captured?: Piece;
  promotion?: Exclude<PieceType, 'p' | 'k'>;
  isCastle?: 'kingside' | 'queenside';
  isEnPassant?: boolean;
}

export interface MoveRecord extends Move {
  san: string;
  fenKey: string;
  isCheck: boolean;
  isCheckmate: boolean;
  moveNumber: number;
}

export type GameStatus =
  | 'playing'
  | 'checkmate'
  | 'stalemate'
  | 'draw_repetition'
  | 'draw_fifty'
  | 'draw_insufficient'
  | 'draw_agreement'
  | 'resigned'
  | 'timeout';

export interface GameState {
  board: (Piece | null)[][];
  turn: Color;
  castling: CastlingRights;
  enPassant: Square | null;
  halfMoveClock: number;
  fullMoveNumber: number;
  status: GameStatus;
  winner: Color | null;
  inCheck: boolean;
  history: MoveRecord[];
  positionCounts: Record<string, number>;
}

export type GameMode = 'ai' | 'local';
export type Difficulty = 'easy' | 'medium' | 'hard';
export type SideChoice = 'w' | 'b' | 'random';
export type BoardTheme = 'walnut' | 'emerald' | 'slate' | 'oak' | 'ocean';
export type PieceStyle = 'classic' | 'carved' | 'modern' | 'contrast';
export type SoundPack = 'wood' | 'arcade' | 'minimal' | 'crystal';
export type AppPhase = 'setup' | 'playing';

export interface MatchHistoryEntry {
  id: string;
  mode: 'ai' | 'tournament';
  opponent: string;
  result: 'win' | 'loss' | 'draw';
  moves: number;
  playedAt: number;
}

export interface GameStats {
  wins: number;
  losses: number;
  draws: number;
  currentStreak: number;
  bestStreak: number;
  aiWins: number;
  aiLosses: number;
  aiDraws: number;
  tournamentWins: number;
  tournamentLosses: number;
  tournamentDraws: number;
  recentMatches: MatchHistoryEntry[];
}

export type MoveClassification =
  | 'brilliant'
  | 'great'
  | 'best'
  | 'excellent'
  | 'good'
  | 'book'
  | 'gambit'
  | 'forced'
  | 'inaccuracy'
  | 'mistake'
  | 'blunder';

export interface MoveAnalysis {
  ply: number; // 1-indexed half-move index
  color: Color;
  san: string;
  classification: MoveClassification;
  openingName?: string;
  cpLoss: number;
  evalBefore: number; // pawns from moving side perspective
  evalAfter: number; // pawns from moving side perspective
  bestMove?: { from: Square; to: Square; san: string };
  message: string;
}

export interface GameSettings {
  mode: GameMode;
  difficulty: Difficulty;
  sideChoice: SideChoice;
  timeControlSeconds: number; // 0 = unlimited
  incrementSeconds: number; // Fischer increment per move
  theme: BoardTheme;
  pieceStyle: PieceStyle;
  soundPack: SoundPack;
  muted: boolean;
  volume: number; // 0..1
  autoFlip: boolean; // Auto-flip board in local 2-player mode
  showEvalBar: boolean;
  coachEnabled: boolean; // Chess.com-style Coach feedback & move badges
  whiteName: string;
  blackName: string;
}
