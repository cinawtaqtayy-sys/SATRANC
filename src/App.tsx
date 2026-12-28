import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Copy,
  Flag,
  Handshake,
  Home,
  Lightbulb,
  Lock,
  Medal,
  Megaphone,
  Repeat2,
  RotateCcw,
  Trophy,
  Undo2,
  User,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { evaluatePosition, findBestMove } from './chess/ai';
import {
  CLASSIFICATION_META,
  MateLineResult,
  PunishLineResult,
  analyzeMove,
  buildScriptedMateLine,
  computeMatePlan,
  computePunishLine,
} from './chess/coach';
import { LESSON_MATE_LINES } from './chess/mateLines';
import { matchOpening } from './chess/openings';
import {
  OPENING_LESSONS,
  OpeningLesson,
  TrainerProgressMap,
  loadTrainerProgress,
  saveTrainerCompletion,
  uciToSquares,
} from './chess/openingLessons';
import {
  createInitialGameState,
  exportPGN,
  getCapturedPieces,
  getLegalMovesFrom,
  makeMove,
  moveToUci,
  oppositeColor,
  replayHistory,
  replayUciMoves,
  squaresEqual,
} from './chess/engine';
import { SOUND_PACK_META, playChessSound, setActiveSoundPack, unlockAudio } from './chess/sound';
import {
  AppPhase,
  BoardTheme,
  Color,
  Difficulty,
  GameMode,
  GameSettings,
  GameState,
  GameStats,
  Move,
  MoveAnalysis,
  MoveClassification,
  Piece,
  PieceStyle,
  PieceType,
  SideChoice,
  SoundPack,
  Square,
} from './chess/types';
import { AdminPanel } from './components/AdminPanel';
import { BOARD_THEMES, ChessBoard } from './components/ChessBoard';
import { ChessPiece, PIECE_STYLE_META } from './components/ChessPiece';
import { CoachCard } from './components/CoachCard';
import { GameOverModal, getOutcomeCopy } from './components/GameOverModal';
import { LeaguePanel } from './components/LeaguePanel';
import { OpeningTrainerPanel } from './components/OpeningTrainerPanel';
import { ProfilePanel } from './components/ProfilePanel';
import { PromotionModal } from './components/PromotionModal';
import { SubeGateModal } from './components/SubeGateModal';
import { TournamentPanel } from './components/TournamentPanel';
import {
  acceptMatchDraw,
  fetchAnnouncement,
  getOrCreateLocalProfile,
  joinTournamentRoom,
  registerLeagueClass,
  resignMatch,
  saveLocalProfile,
  setMatchDrawOffer,
  submitMatchMove,
  subscribeToAnnouncementStream,
  subscribeToRoomStream,
  unlockTrainer,
} from './tournament/service';
import {
  Announcement,
  LocalProfile,
  MatchStatus,
  RoomMatch,
  TournamentRoom,
} from './tournament/types';

const STORAGE_SETTINGS_KEY = 'satranc_settings_v2';
const STORAGE_STATS_KEY = 'satranc_stats_v1';
const TRAINER_UNLOCKED_KEY = 'satranc_trainer_unlocked_v1';

const DEFAULT_SETTINGS: GameSettings = {
  mode: 'ai',
  difficulty: 'medium',
  sideChoice: 'w',
  timeControlSeconds: 600,
  incrementSeconds: 0,
  theme: 'walnut',
  pieceStyle: 'classic',
  soundPack: 'wood',
  muted: false,
  volume: 0.78,
  autoFlip: false,
  showEvalBar: true,
  coachEnabled: true,
  whiteName: 'Beyaz',
  blackName: 'Siyah',
};

const DEFAULT_STATS: GameStats = {
  wins: 0,
  losses: 0,
  draws: 0,
  currentStreak: 0,
  bestStreak: 0,
  aiWins: 0,
  aiLosses: 0,
  aiDraws: 0,
  tournamentWins: 0,
  tournamentLosses: 0,
  tournamentDraws: 0,
  recentMatches: [],
};

function loadSettings(): GameSettings {
  try {
    const raw = localStorage.getItem(STORAGE_SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw), coachEnabled: true };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function loadStats(): GameStats {
  try {
    const raw = localStorage.getItem(STORAGE_STATS_KEY);
    if (!raw) return DEFAULT_STATS;
    const parsed = JSON.parse(raw) as Partial<GameStats>;
    return {
      ...DEFAULT_STATS,
      ...parsed,
      recentMatches: Array.isArray(parsed.recentMatches)
        ? parsed.recentMatches
        : [],
    };
  } catch {
    return DEFAULT_STATS;
  }
}

function applyMatchToStats(
  prev: GameStats,
  entry: {
    id: string;
    mode: 'ai' | 'tournament';
    opponent: string;
    result: 'win' | 'loss' | 'draw';
    moves: number;
  }
): GameStats {
  if (prev.recentMatches.some((m) => m.id === entry.id)) {
    return prev;
  }
  const wins = prev.wins + (entry.result === 'win' ? 1 : 0);
  const losses = prev.losses + (entry.result === 'loss' ? 1 : 0);
  const draws = prev.draws + (entry.result === 'draw' ? 1 : 0);
  const currentStreak =
    entry.result === 'win' ? prev.currentStreak + 1 : 0;
  const bestStreak = Math.max(prev.bestStreak, currentStreak);

  return {
    ...prev,
    wins,
    losses,
    draws,
    currentStreak,
    bestStreak,
    aiWins:
      prev.aiWins + (entry.mode === 'ai' && entry.result === 'win' ? 1 : 0),
    aiLosses:
      prev.aiLosses + (entry.mode === 'ai' && entry.result === 'loss' ? 1 : 0),
    aiDraws:
      prev.aiDraws + (entry.mode === 'ai' && entry.result === 'draw' ? 1 : 0),
    tournamentWins:
      prev.tournamentWins +
      (entry.mode === 'tournament' && entry.result === 'win' ? 1 : 0),
    tournamentLosses:
      prev.tournamentLosses +
      (entry.mode === 'tournament' && entry.result === 'loss' ? 1 : 0),
    tournamentDraws:
      prev.tournamentDraws +
      (entry.mode === 'tournament' && entry.result === 'draw' ? 1 : 0),
    recentMatches: [
      { ...entry, playedAt: Date.now() },
      ...prev.recentMatches,
    ].slice(0, 15),
  };
}

function formatClock(seconds: number): string {
  const clamped = Math.max(0, Math.ceil(seconds));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

const DIFFICULTY_LABELS: Record<Difficulty, string> = {
  easy: 'Kolay',
  medium: 'Orta',
  hard: 'Zor',
};

const TIME_OPTIONS = [
  { label: 'Süresiz', seconds: 0, increment: 0 },
  { label: '3+2', seconds: 180, increment: 2 },
  { label: '5+3', seconds: 300, increment: 3 },
  { label: '10 dk', seconds: 600, increment: 0 },
  { label: '15+10', seconds: 900, increment: 10 },
];

export default function App() {
  const [settings, setSettings] = useState<GameSettings>(() => loadSettings());
  const [stats, setStats] = useState<GameStats>(() => loadStats());
  const [phase, setPhase] = useState<AppPhase>('setup');
  const [gameState, setGameState] = useState<GameState>(() =>
    createInitialGameState()
  );
  const [playerColor, setPlayerColor] = useState<Color>('w');
  const [flipped, setFlipped] = useState(false);

  const [selectedSquare, setSelectedSquare] = useState<Square | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<{
    from: Square;
    to: Square;
    candidates: Move[];
  } | null>(null);
  const [hintMove, setHintMove] = useState<{ from: Square; to: Square } | null>(
    null
  );
  const [coachArrow, setCoachArrow] = useState<{
    from: Square;
    to: Square;
  } | null>(null);
  const [moveAnalyses, setMoveAnalyses] = useState<
    Record<number, MoveAnalysis>
  >({});
  const [coachAnalyzing, setCoachAnalyzing] = useState(false);
  const [badgeVisiblePly, setBadgeVisiblePly] = useState<number | null>(null);
  const [punishReplay, setPunishReplay] = useState<{
    result: PunishLineResult;
    sourcePly: number;
    stepIdx: number; // -1 = initial error pos showing arrow for move 0
    arrowIdx: number | null; // which move's arrow is highlighted in crimson
    done: boolean;
  } | null>(null);
  const [trainerMateReplay, setTrainerMateReplay] = useState<{
    result: MateLineResult;
    stepIdx: number;
    arrowIdx: number | null;
    done: boolean;
  } | null>(null);
  const [aiThinking, setAiThinking] = useState(false);
  const [showGameOverModal, setShowGameOverModal] = useState(false);
  const [viewIndex, setViewIndex] = useState<number | null>(null);
  const [copiedPgn, setCopiedPgn] = useState(false);
  const [drawOfferedBy, setDrawOfferedBy] = useState<Color | null>(null);
  const [toast, setToast] = useState<{ id: number; text: string } | null>(null);

  const [clocks, setClocks] = useState<{ w: number; b: number }>({
    w: settings.timeControlSeconds,
    b: settings.timeControlSeconds,
  });

  // Local Profile & Inter-Class Tournament state (no Firebase/login)
  const [profile, setProfile] = useState<LocalProfile | null>(() =>
    getOrCreateLocalProfile()
  );
  const [showProfile, setShowProfile] = useState(false);
  const [showLeague, setShowLeague] = useState(false);
  const [showAdmin, setShowAdmin] = useState(false);
  const [watchingAsAdmin, setWatchingAsAdmin] = useState(false);
  const [showTournament, setShowTournament] = useState(false);
  const [showTrainer, setShowTrainer] = useState(false);
  const [trainerUnlocked, setTrainerUnlocked] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem(TRAINER_UNLOCKED_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [trainerLesson, setTrainerLesson] = useState<OpeningLesson | null>(null);
  const [trainerState, setTrainerState] = useState<GameState>(() =>
    createInitialGameState()
  );
  const [trainerStepIndex, setTrainerStepIndex] = useState(0);
  const [trainerGuidedMode, setTrainerGuidedMode] = useState(true);
  const [trainerShowPeek, setTrainerShowPeek] = useState(false);
  const [trainerMistakes, setTrainerMistakes] = useState(0);
  const [trainerWrongFeedback, setTrainerWrongFeedback] = useState<string | null>(
    null
  );
  const [trainerBadge, setTrainerBadge] = useState<{
    square: Square;
    classification: MoveClassification;
  } | null>(null);
  const [trainerProgress, setTrainerProgress] = useState<TrainerProgressMap>(
    () => loadTrainerProgress()
  );
  const [activeRoomCode, setActiveRoomCode] = useState<string | null>(null);
  const [activeRoom, setActiveRoom] = useState<TournamentRoom | null>(null);
  const [activeMatchId, setActiveMatchId] = useState<string | null>(null);
  const [activeMatch, setActiveMatch] = useState<RoomMatch | null>(null);
  const [announcement, setAnnouncement] = useState<Announcement | null>(null);
  const [dismissedAnnouncementId, setDismissedAnnouncementId] = useState<
    string | null
  >(null);

  const isTrainerActive = Boolean(showTrainer && trainerUnlocked && trainerLesson);
  const trainerCurrentStep = isTrainerActive && trainerLesson
    ? trainerLesson.steps[trainerStepIndex] ?? null
    : null;
  const trainerCompleted = Boolean(
    isTrainerActive && trainerLesson && trainerStepIndex >= trainerLesson.steps.length
  );
  const trainerWaitingForOpponent = Boolean(
    isTrainerActive &&
      trainerLesson &&
      !trainerCompleted &&
      trainerCurrentStep &&
      trainerState.turn !== trainerLesson.playerColor
  );

  const isOnlineMatch = Boolean(showTournament && activeRoomCode && activeMatchId && activeMatch);
  const myOnlineColor: Color | null = useMemo(() => {
    if (!isOnlineMatch || watchingAsAdmin || !profile || !activeMatch) return null;
    if (activeMatch.whiteUid === profile.playerId) return 'w';
    if (activeMatch.blackUid === profile.playerId) return 'b';
    return null;
  }, [isOnlineMatch, watchingAsAdmin, profile, activeMatch]);

  const aiTimerRef = useRef<number | null>(null);
  const coachTimerRef = useRef<number | null>(null);
  const badgeTimerRef = useRef<number | null>(null);
  const punishTimerRef = useRef<number | null>(null);
  const trainerTimerRef = useRef<number | null>(null);
  const trainerMateTimerRef = useRef<number | null>(null);
  const trainerBadgeTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const brandTapCountRef = useRef(0);
  const brandTapResetRef = useRef<number | null>(null);
  const brandSingleTapRef = useRef<number | null>(null);
  const creditTapCountRef = useRef(0);
  const creditTapResetRef = useRef<number | null>(null);
  const lastTickRef = useRef<number | null>(null);
  const lastLowSecRef = useRef<{ w: number; b: number }>({ w: 99, b: 99 });
  const recordedGameRef = useRef(false);
  const lastOnlineLenRef = useRef(0);
  const lastOnlineStatusRef = useRef<MatchStatus | null>(null);
  const movesListRef = useRef<HTMLDivElement>(null);

  const showToast = useCallback((text: string) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast({ id: Date.now(), text });
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 2200);
  }, []);

  // Unlock Web Audio on first gesture for reliable smartboard playback
  useEffect(() => {
    unlockAudio();
  }, []);

  // Keep Web Audio sound pack synced with settings
  useEffect(() => {
    setActiveSoundPack(settings.soundPack);
  }, [settings.soundPack]);

  // Register locked şube in the school-wide league table quietly
  useEffect(() => {
    if (!profile) return;
    registerLeagueClass(profile).catch(() => {
      // Non-blocking background registration
    });
  }, [profile]);

  // Subscribe to live smartboard announcements via SSE
  useEffect(() => {
    let active = true;
    fetchAnnouncement()
      .then((data) => {
        if (active) setAnnouncement(data);
      })
      .catch(() => {
        // Ignore transient fetch errors
      });
    const unsub = subscribeToAnnouncementStream((next) => {
      if (active) setAnnouncement(next);
    });
    return () => {
      active = false;
      unsub();
    };
  }, []);

  // Subscribe to active online tournament match via SSE
  useEffect(() => {
    if (!profile || !activeRoomCode || !activeMatchId) {
      return;
    }
    const unsub = subscribeToRoomStream(activeRoomCode, (snap) => {
      setActiveRoom(snap.room);
      const match = snap.matches.find((m) => m.id === activeMatchId);
      if (!match) return;
      setActiveMatch(match);

      // Reconstruct authoritative game state from UCI history
      let nextState = replayUciMoves(match.historyUci);
      if (match.status === 'draw_agreement') {
        nextState = { ...nextState, status: 'draw_agreement', winner: null };
      } else if (match.status === 'resigned') {
        nextState = {
          ...nextState,
          status: 'resigned',
          winner: match.winnerUid === match.whiteUid ? 'w' : 'b',
        };
      } else if (
        match.status !== 'waiting' &&
        match.status !== 'playing' &&
        nextState.status === 'playing'
      ) {
        // Handle admin force-ended match or non-UCI terminal state
        const forcedWinner: Color | null =
          match.winnerUid === match.whiteUid
            ? 'w'
            : match.winnerUid === match.blackUid
              ? 'b'
              : null;
        nextState = {
          ...nextState,
          status: forcedWinner ? 'resigned' : 'draw_agreement',
          winner: forcedWinner,
        };
      }

      const prevLen = lastOnlineLenRef.current;
      const prevStatus = lastOnlineStatusRef.current;
      const statusJustEnded =
        prevStatus !== null &&
        prevStatus === 'playing' &&
        nextState.status !== 'playing';
      const hasNewMove = match.historyUci.length > prevLen && prevLen >= 0;

      if (statusJustEnded || (hasNewMove && match.historyUci.length > 0)) {
        const latestMove = nextState.history[nextState.history.length - 1];
        if (nextState.status !== 'playing') {
          if (nextState.winner === null) {
            playChessSound('draw', settings.muted, settings.volume);
          } else {
            const myCol =
              match.whiteUid === profile.playerId
                ? 'w'
                : match.blackUid === profile.playerId
                  ? 'b'
                  : null;
            if (myCol && nextState.winner !== myCol) {
              playChessSound('defeat', settings.muted, settings.volume);
            } else if (nextState.status === 'checkmate') {
              playChessSound('checkmate', settings.muted, settings.volume);
            } else {
              playChessSound('victory', settings.muted, settings.volume);
            }
          }
        } else if (latestMove) {
          if (latestMove.isCheck) {
            playChessSound('check', settings.muted, settings.volume);
            showToast('Şah!');
          } else if (latestMove.promotion) {
            playChessSound('promote', settings.muted, settings.volume);
          } else if (latestMove.isCastle) {
            playChessSound('castle', settings.muted, settings.volume);
          } else if (latestMove.captured) {
            playChessSound('capture', settings.muted, settings.volume, latestMove.piece.type);
          } else {
            playChessSound('move', settings.muted, settings.volume, latestMove.piece.type);
          }
        }
      }
      lastOnlineLenRef.current = match.historyUci.length;
      lastOnlineStatusRef.current = match.status;
      setGameState(nextState);
      if (nextState.status !== 'playing') {
        setShowGameOverModal(true);
        const myCol =
          match.whiteUid === profile.playerId
            ? 'w'
            : match.blackUid === profile.playerId
              ? 'b'
              : null;
        if (myCol && match.status !== 'waiting') {
          const result: 'win' | 'loss' | 'draw' =
            nextState.winner === null
              ? 'draw'
              : nextState.winner === myCol
                ? 'win'
                : 'loss';
          const opponent =
            myCol === 'w'
              ? match.blackClass || 'Rakip'
              : match.whiteClass || 'Rakip';
          setStats((prev) =>
            applyMatchToStats(prev, {
              id: `t_${match.id}`,
              mode: 'tournament',
              opponent,
              result,
              moves: Math.ceil(match.historyUci.length / 2),
            })
          );
        }
      }
    });
    return unsub;
  }, [profile, activeRoomCode, activeMatchId, settings.muted, settings.volume, showToast]);

  // Persist settings & stats
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // Ignore storage errors
    }
  }, [settings]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_STATS_KEY, JSON.stringify(stats));
    } catch {
      // Ignore storage errors
    }
  }, [stats]);

  // Cleanup timers on unmount
  useEffect(() => {
    return () => {
      if (aiTimerRef.current !== null) window.clearTimeout(aiTimerRef.current);
      if (coachTimerRef.current !== null)
        window.clearTimeout(coachTimerRef.current);
      if (badgeTimerRef.current !== null)
        window.clearTimeout(badgeTimerRef.current);
      if (punishTimerRef.current !== null)
        window.clearTimeout(punishTimerRef.current);
      if (trainerTimerRef.current !== null)
        window.clearTimeout(trainerTimerRef.current);
      if (trainerMateTimerRef.current !== null)
        window.clearTimeout(trainerMateTimerRef.current);
      if (trainerBadgeTimerRef.current !== null)
        window.clearTimeout(trainerBadgeTimerRef.current);
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      if (brandTapResetRef.current !== null)
        window.clearTimeout(brandTapResetRef.current);
      if (brandSingleTapRef.current !== null)
        window.clearTimeout(brandSingleTapRef.current);
      if (creditTapResetRef.current !== null)
        window.clearTimeout(creditTapResetRef.current);
    };
  }, []);

  // Derived displayed state (supports history review, punish replay AND Opening Trainer board)
  const isPunishActive = Boolean(!isTrainerActive && punishReplay);
  const isReviewing =
    !isTrainerActive && !isPunishActive && viewIndex !== null && viewIndex < gameState.history.length;
  const displayedState = useMemo(() => {
    if (isTrainerActive) {
      if (trainerMateReplay) {
        if (
          trainerMateReplay.stepIdx >= 0 &&
          trainerMateReplay.result.states[trainerMateReplay.stepIdx]
        ) {
          return trainerMateReplay.result.states[trainerMateReplay.stepIdx];
        }
        return trainerMateReplay.result.baseState;
      }
      return trainerState;
    }
    if (punishReplay) {
      if (punishReplay.stepIdx >= 0 && punishReplay.result.states[punishReplay.stepIdx]) {
        return punishReplay.result.states[punishReplay.stepIdx];
      }
      return punishReplay.result.baseState;
    }
    if (viewIndex === null || viewIndex >= gameState.history.length) {
      return gameState;
    }
    return replayHistory(gameState.history, viewIndex);
  }, [isTrainerActive, trainerMateReplay, trainerState, punishReplay, gameState, viewIndex]);

  const activeBoardState = isTrainerActive ? trainerState : gameState;

  const legalMovesForSelected = useMemo(() => {
    if (!selectedSquare || isReviewing) return [];
    if (isTrainerActive) {
      return getLegalMovesFrom(trainerState, selectedSquare);
    }
    if (!isOnlineMatch && phase !== 'playing') return [];
    return getLegalMovesFrom(gameState, selectedSquare);
  }, [selectedSquare, isReviewing, isTrainerActive, trainerState, isOnlineMatch, phase, gameState]);

  const lastMoveRecord = useMemo(() => {
    const h = displayedState.history;
    if (h.length === 0) return null;
    return h[h.length - 1];
  }, [displayedState.history]);

  const lastMove = useMemo(() => {
    if (!lastMoveRecord) return null;
    return { from: lastMoveRecord.from, to: lastMoveRecord.to };
  }, [lastMoveRecord]);

  const lastMoveCapture = Boolean(
    lastMoveRecord?.captured || lastMoveRecord?.isEnPassant
  );
  const lastMoveCastle = Boolean(lastMoveRecord?.isCastle);
  const lastMovePieceType = lastMoveRecord?.piece.type;
  const lastMovePromotion = Boolean(lastMoveRecord?.promotion);
  const isCheckmateState = displayedState.status === 'checkmate';
  const anyCriticalTime =
    !isTrainerActive &&
    !isOnlineMatch &&
    phase === 'playing' &&
    gameState.status === 'playing' &&
    settings.timeControlSeconds > 0 &&
    clocks[gameState.turn] <= 10 &&
    clocks[gameState.turn] > 0;

  const evaluation = useMemo(
    () => evaluatePosition(displayedState),
    [displayedState]
  );

  const capturedInfo = useMemo(
    () => getCapturedPieces(displayedState.history),
    [displayedState.history]
  );

  const pgn = useMemo(() => exportPGN(gameState), [gameState]);

  const isHumanTurn = isTrainerActive
    ? Boolean(
        trainerLesson &&
          !trainerCompleted &&
          trainerCurrentStep &&
          trainerState.turn === trainerLesson.playerColor
      )
    : isOnlineMatch
      ? Boolean(
          activeMatch &&
            activeMatch.status === 'playing' &&
            !isReviewing &&
            myOnlineColor !== null &&
            gameState.turn === myOnlineColor &&
            gameState.status === 'playing'
        )
      : !showTournament &&
        !showTrainer &&
        !isPunishActive &&
        phase === 'playing' &&
        gameState.status === 'playing' &&
        !isReviewing &&
        !aiThinking &&
        (settings.mode === 'local' || gameState.turn === playerColor);

  const canPickPiece = useCallback(
    (piece: Piece) => {
      if (!isHumanTurn) return false;
      if (isTrainerActive && trainerLesson) {
        return piece.color === trainerLesson.playerColor;
      }
      if (isOnlineMatch) return piece.color === myOnlineColor;
      if (settings.mode === 'local') return piece.color === gameState.turn;
      return piece.color === playerColor && gameState.turn === playerColor;
    },
    [
      isHumanTurn,
      isTrainerActive,
      trainerLesson,
      isOnlineMatch,
      myOnlineColor,
      settings.mode,
      gameState.turn,
      playerColor,
    ]
  );

  const handlePiecePickup = useCallback(() => {
    playChessSound('pickup', settings.muted, settings.volume);
  }, [settings.muted, settings.volume]);

  const handleBoardAnnotation = useCallback(() => {
    playChessSound('annotation', settings.muted, settings.volume);
  }, [settings.muted, settings.volume]);

  // Scroll move history container strictly internally without nudging viewport
  useEffect(() => {
    if (viewIndex === null && movesListRef.current) {
      movesListRef.current.scrollTop = movesListRef.current.scrollHeight;
    }
  }, [gameState.history.length, viewIndex]);

  // Execute trainer lesson move validation & progression
  const flashTrainerBadge = useCallback(
    (square: Square, classification: MoveClassification) => {
      if (trainerBadgeTimerRef.current !== null) {
        window.clearTimeout(trainerBadgeTimerRef.current);
      }
      setTrainerBadge({ square, classification });
      trainerBadgeTimerRef.current = window.setTimeout(() => {
        setTrainerBadge(null);
        trainerBadgeTimerRef.current = null;
      }, 2000);
    },
    []
  );

  const playMoveAudio = useCallback(
    (move: Move, next: GameState) => {
      if (next.status === 'checkmate') {
        playChessSound('checkmate', settings.muted, settings.volume);
      } else if (next.inCheck) {
        playChessSound('check', settings.muted, settings.volume);
      } else if (move.promotion) {
        playChessSound('promote', settings.muted, settings.volume);
      } else if (move.isCastle) {
        playChessSound('castle', settings.muted, settings.volume);
      } else if (move.captured || move.isEnPassant) {
        playChessSound('capture', settings.muted, settings.volume, move.piece.type);
      } else {
        playChessSound('move', settings.muted, settings.volume, move.piece.type);
      }
    },
    [settings.muted, settings.volume]
  );

  const stopPunishReplay = useCallback(() => {
    if (punishTimerRef.current !== null) {
      window.clearTimeout(punishTimerRef.current);
      punishTimerRef.current = null;
    }
    setPunishReplay(null);
  }, []);

  const schedulePunishStep = useCallback(
    (result: PunishLineResult, sourcePly: number, nextMoveIdx: number) => {
      if (punishTimerRef.current !== null) {
        window.clearTimeout(punishTimerRef.current);
        punishTimerRef.current = null;
      }
      if (nextMoveIdx >= result.moves.length) {
        setPunishReplay({
          result,
          sourcePly,
          stepIdx: result.moves.length - 1,
          arrowIdx: null,
          done: true,
        });
        return;
      }

      // Phase 1: show bold crimson arrow pointing to punishing move
      setPunishReplay({
        result,
        sourcePly,
        stepIdx: nextMoveIdx - 1,
        arrowIdx: nextMoveIdx,
        done: false,
      });

      punishTimerRef.current = window.setTimeout(() => {
        // Phase 2: apply the move with real audio & slide animation
        const move = result.moves[nextMoveIdx];
        const nextState = result.states[nextMoveIdx];
        playMoveAudio(move, nextState);
        setPunishReplay({
          result,
          sourcePly,
          stepIdx: nextMoveIdx,
          arrowIdx: null,
          done: nextMoveIdx >= result.moves.length - 1,
        });

        if (nextMoveIdx < result.moves.length - 1) {
          punishTimerRef.current = window.setTimeout(() => {
            schedulePunishStep(result, sourcePly, nextMoveIdx + 1);
          }, 560);
        } else {
          punishTimerRef.current = null;
        }
      }, 420);
    },
    [playMoveAudio]
  );

  const startPunishReplay = useCallback(
    (ply: number) => {
      stopPunishReplay();
      setCoachArrow(null);
      setHintMove(null);
      const baseState = replayHistory(gameState.history, ply);
      const result = computePunishLine(baseState, 4);
      if (result.moves.length === 0) {
        showToast('Bu konumda devam yolu bulunamadı');
        return;
      }
      setViewIndex(ply);
      schedulePunishStep(result, ply, 0);
    },
    [stopPunishReplay, gameState.history, schedulePunishStep, showToast]
  );

  const handleTrainerMoveAttempt = useCallback(
    (move: Move) => {
      if (!trainerLesson || !trainerCurrentStep || trainerCompleted) return;
      const uci = moveToUci(move);
      if (uci !== trainerCurrentStep.uci) {
        setTrainerMistakes((m) => m + 1);
        setTrainerWrongFeedback(
          trainerGuidedMode
            ? 'Bu adım için farklı bir hamle gerekiyor. Yeşil okun gösterdiği kareye oyna!'
            : 'Bu açılışın doğru hamlesi değil. Tekrar dene veya "Ok" butonuyla ipucu al.'
        );
        playChessSound('illegal', settings.muted, settings.volume);
        showToast('Yanlış hamle, tekrar dene');
        setSelectedSquare(null);
        return;
      }

      const next = makeMove(trainerState, move);
      const nextStepIdx = trainerStepIndex + 1;
      setTrainerState(next);
      setTrainerStepIndex(nextStepIdx);
      setTrainerWrongFeedback(null);
      setTrainerShowPeek(false);
      setSelectedSquare(null);
      setPendingPromotion(null);

      playMoveAudio(move, next);

      if (trainerCurrentStep.badge) {
        flashTrainerBadge(move.to, trainerCurrentStep.badge);
        if (trainerCurrentStep.badge === 'brilliant') {
          playChessSound('brilliant', settings.muted, settings.volume);
          showToast(trainerCurrentStep.label || 'Dâhiyane Hamle!!');
        } else if (trainerCurrentStep.badge === 'gambit') {
          playChessSound('gambit', settings.muted, settings.volume);
          showToast(trainerCurrentStep.label ? `⚔ ${trainerCurrentStep.label}` : 'Gambit!');
        } else if (trainerCurrentStep.badge === 'great') {
          playChessSound('great', settings.muted, settings.volume);
          showToast(trainerCurrentStep.label || 'Harika Hamle!');
        }
      }

      if (nextStepIdx >= trainerLesson.steps.length) {
        setTrainerProgress((prev) =>
          saveTrainerCompletion(prev, trainerLesson.id, trainerMistakes)
        );
        if (next.status !== 'checkmate') {
          window.setTimeout(() => {
            playChessSound('victory', settings.muted, settings.volume);
          }, 260);
        }
        showToast(`${trainerLesson.shortName} tamamlandı!`);
      }
    },
    [
      trainerLesson,
      trainerCurrentStep,
      trainerCompleted,
      trainerGuidedMode,
      trainerState,
      trainerStepIndex,
      trainerMistakes,
      settings.muted,
      settings.volume,
      showToast,
      playMoveAudio,
      flashTrainerBadge,
    ]
  );

  // Auto-play opponent's scripted replies during Opening Trainer lessons
  useEffect(() => {
    if (!isTrainerActive || !trainerLesson || trainerCompleted) return;
    if (!trainerCurrentStep) return;
    if (trainerState.turn === trainerLesson.playerColor) return;

    if (trainerTimerRef.current !== null) {
      window.clearTimeout(trainerTimerRef.current);
    }

    trainerTimerRef.current = window.setTimeout(() => {
      trainerTimerRef.current = null;
      const { from, to, promotion } = uciToSquares(trainerCurrentStep.uci);
      const legal = getLegalMovesFrom(trainerState, from).find(
        (m) =>
          squaresEqual(m.to, to) &&
          (promotion ? m.promotion === promotion : !m.promotion)
      );
      if (!legal) return;
      const next = makeMove(trainerState, legal);
      const nextStepIdx = trainerStepIndex + 1;
      setTrainerState(next);
      setTrainerStepIndex(nextStepIdx);
      setTrainerWrongFeedback(null);
      playMoveAudio(legal, next);

      if (nextStepIdx >= trainerLesson.steps.length) {
        setTrainerProgress((prev) =>
          saveTrainerCompletion(prev, trainerLesson.id, trainerMistakes)
        );
        if (next.status !== 'checkmate') {
          playChessSound('victory', settings.muted, settings.volume);
        }
        showToast(`${trainerLesson.shortName} tamamlandı!`);
      }
    }, 520);

    return () => {
      if (trainerTimerRef.current !== null) {
        window.clearTimeout(trainerTimerRef.current);
        trainerTimerRef.current = null;
      }
    };
  }, [
    isTrainerActive,
    trainerLesson,
    trainerCompleted,
    trainerCurrentStep,
    trainerState,
    trainerStepIndex,
    trainerMistakes,
    playMoveAudio,
    settings.muted,
    settings.volume,
    showToast,
  ]);

  const stopTrainerMateReplay = useCallback(() => {
    if (trainerMateTimerRef.current !== null) {
      window.clearTimeout(trainerMateTimerRef.current);
      trainerMateTimerRef.current = null;
    }
    setTrainerMateReplay(null);
  }, []);

  const playTrainerMateStep = useCallback(
    (result: MateLineResult, nextIdx: number) => {
      if (nextIdx >= result.moves.length) {
        setTrainerMateReplay({
          result,
          stepIdx: result.moves.length - 1,
          arrowIdx: null,
          done: true,
        });
        return;
      }
      // Show target move arrow first
      setTrainerMateReplay({
        result,
        stepIdx: nextIdx - 1,
        arrowIdx: nextIdx,
        done: false,
      });
      trainerMateTimerRef.current = window.setTimeout(() => {
        const nextState = result.states[nextIdx];
        const moveRec = result.moves[nextIdx];
        setTrainerMateReplay({
          result,
          stepIdx: nextIdx,
          arrowIdx: null,
          done: nextIdx >= result.moves.length - 1,
        });
        if (nextState.status === 'checkmate') {
          playChessSound('victory', settings.muted, settings.volume);
          showToast('Şah Mat!');
        } else if (nextState.inCheck) {
          playChessSound('check', settings.muted, settings.volume);
        } else if (moveRec.captured || moveRec.isEnPassant) {
          playChessSound('capture', settings.muted, settings.volume);
        } else {
          playChessSound('move', settings.muted, settings.volume);
        }
        if (nextIdx + 1 < result.moves.length) {
          trainerMateTimerRef.current = window.setTimeout(() => {
            playTrainerMateStep(result, nextIdx + 1);
          }, 560);
        }
      }, 420);
    },
    [settings.muted, settings.volume, showToast]
  );

  const startTrainerMateReplay = useCallback(() => {
    if (!trainerLesson) return;
    if (trainerMateTimerRef.current !== null) {
      window.clearTimeout(trainerMateTimerRef.current);
      trainerMateTimerRef.current = null;
    }

    let result: MateLineResult | null = null;
    if (trainerState.status === 'checkmate' && trainerState.history.length > 0) {
      // Replay the final 4 plies right up to the lesson's own checkmate
      const startPly = Math.max(0, trainerState.history.length - 4);
      const baseState = replayHistory(trainerState.history, startPly);
      const states: GameState[] = [];
      const moves = trainerState.history.slice(startPly);
      const tips: string[] = [];
      for (let i = 0; i < moves.length; i++) {
        const st = replayHistory(trainerState.history, startPly + i + 1);
        states.push(st);
        const rec = moves[i];
        tips.push(
          st.status === 'checkmate'
            ? `ŞAH MAT! ${rec.san} ile oyun sona erdi!`
            : st.inCheck
              ? `${rec.san} ile şah çekildi!`
              : `${rec.san} hamlesiyle mat ağı kuruldu.`
        );
      }
      result = {
        baseState,
        states,
        moves,
        tips,
        endsInMate: true,
        isScripted: true,
      };
    } else if (LESSON_MATE_LINES[trainerLesson.id]) {
      result = buildScriptedMateLine(
        trainerState,
        LESSON_MATE_LINES[trainerLesson.id]
      );
    }

    if (!result) {
      result = computeMatePlan(trainerState, trainerLesson.playerColor, 8);
    }

    if (result.moves.length === 0) return;
    playTrainerMateStep(result, 0);
  }, [trainerLesson, trainerState, playTrainerMateStep]);

  const stepTrainerMateReplay = useCallback(
    (delta: number) => {
      if (trainerMateTimerRef.current !== null) {
        window.clearTimeout(trainerMateTimerRef.current);
        trainerMateTimerRef.current = null;
      }
      setTrainerMateReplay((prev) => {
        if (!prev) return prev;
        const nextIdx = Math.max(
          0,
          Math.min(prev.result.moves.length - 1, prev.stepIdx + delta)
        );
        playChessSound(
          prev.result.states[nextIdx]?.status === 'checkmate'
            ? 'victory'
            : prev.result.states[nextIdx]?.inCheck
              ? 'check'
              : 'move',
          settings.muted,
          settings.volume
        );
        return {
          ...prev,
          stepIdx: nextIdx,
          arrowIdx: null,
          done: nextIdx >= prev.result.moves.length - 1,
        };
      });
    },
    [settings.muted, settings.volume]
  );

  const handleSelectTrainerLesson = useCallback((lesson: OpeningLesson) => {
    stopTrainerMateReplay();
    if (trainerTimerRef.current !== null) {
      window.clearTimeout(trainerTimerRef.current);
      trainerTimerRef.current = null;
    }
    setTrainerLesson(lesson);
    setTrainerState(createInitialGameState());
    setTrainerStepIndex(0);
    setTrainerMistakes(0);
    setTrainerWrongFeedback(null);
    setTrainerShowPeek(false);
    setTrainerBadge(null);
    setSelectedSquare(null);
    setPendingPromotion(null);
    setHintMove(null);
    setCoachArrow(null);
    setFlipped(lesson.playerColor === 'b');
    playChessSound('start', settings.muted, settings.volume);
  }, [stopTrainerMateReplay, settings.muted, settings.volume]);

  const handleUndoTrainerStep = useCallback(() => {
    if (!trainerLesson || trainerStepIndex <= 0) return;
    stopTrainerMateReplay();
    if (trainerTimerRef.current !== null) {
      window.clearTimeout(trainerTimerRef.current);
      trainerTimerRef.current = null;
    }
    // Step back to the student's previous decision point
    let target = Math.max(0, trainerStepIndex - 1);
    while (
      target > 0 &&
      trainerLesson.steps[target - 1] &&
      (target % 2 === 0 ? 'w' : 'b') !== trainerLesson.playerColor
    ) {
      target -= 1;
    }
    setTrainerState(replayHistory(trainerState.history, target));
    setTrainerStepIndex(target);
    setTrainerWrongFeedback(null);
    setTrainerShowPeek(false);
    setTrainerBadge(null);
    setSelectedSquare(null);
    setPendingPromotion(null);
    playChessSound('select', settings.muted, settings.volume);
  }, [stopTrainerMateReplay, trainerLesson, trainerStepIndex, trainerState.history, settings.muted, settings.volume]);

  const handlePlayFromTrainerPosition = useCallback(() => {
    if (!trainerLesson) return;
    stopTrainerMateReplay();
    if (trainerTimerRef.current !== null) {
      window.clearTimeout(trainerTimerRef.current);
      trainerTimerRef.current = null;
    }
    const startState = trainerState;
    const chosenSide = trainerLesson.playerColor;
    setShowTrainer(false);
    setTrainerLesson(null);
    setTrainerBadge(null);
    setSettings((s) => ({ ...s, mode: 'ai', sideChoice: chosenSide }));
    setPlayerColor(chosenSide);
    setFlipped(chosenSide === 'b');
    setGameState(startState);
    setSelectedSquare(null);
    setPendingPromotion(null);
    setHintMove(null);
    setCoachArrow(null);
    setMoveAnalyses({});
    setCoachAnalyzing(false);
    setBadgeVisiblePly(null);
    setDrawOfferedBy(null);
    setAiThinking(false);
    setShowGameOverModal(false);
    setViewIndex(null);
    recordedGameRef.current = false;
    setClocks({
      w: settings.timeControlSeconds,
      b: settings.timeControlSeconds,
    });
    setPhase('playing');
    playChessSound('start', settings.muted, settings.volume);
    showToast(`${trainerLesson.shortName} konumundan oyun başladı!`);
  }, [stopTrainerMateReplay, trainerLesson, trainerState, settings.timeControlSeconds, settings.muted, settings.volume, showToast]);

  // Execute a finalized move (local OR synced to server in tournament match)
  const commitMove = useCallback(
    (move: Move) => {
      if (isTrainerActive) {
        handleTrainerMoveAttempt(move);
        return;
      }
      if (isOnlineMatch && activeRoomCode && activeMatch && profile && myOnlineColor) {
        const next = makeMove(gameState, move);
        const uci = moveToUci(move);
        let winnerUid = '';
        if (next.winner === 'w') winnerUid = activeMatch.whiteUid;
        else if (next.winner === 'b') winnerUid = activeMatch.blackUid;

        setSelectedSquare(null);
        setPendingPromotion(null);
        setHintMove(null);
        setViewIndex(null);

        submitMatchMove({
          roomCode: activeRoomCode,
          matchId: activeMatch.id,
          playerId: profile.playerId,
          uci,
          nextTurn: next.turn,
          status: next.status as MatchStatus,
          winnerUid,
        }).catch((err) => {
          showToast(err instanceof Error ? err.message : 'Hamle gönderilemedi');
        });
        return;
      }

      const beforeSnap = gameState;
      if (beforeSnap.status !== 'playing') return;
      const nextSnap = makeMove(beforeSnap, move);
      const shouldAnalyzeCoach = !isOnlineMatch;
      const nextPly = beforeSnap.history.length + 1;

      setGameState(nextSnap);

      // Apply Fischer increment to the player who just moved (outside state updater)
      if (settings.timeControlSeconds > 0 && settings.incrementSeconds > 0) {
        setClocks((c) => ({
          ...c,
          [move.piece.color]: c[move.piece.color] + settings.incrementSeconds,
        }));
      }

      // Play tailored audio & subtle feedback toast
      if (nextSnap.status !== 'playing') {
        if (nextSnap.winner === null) {
          playChessSound('draw', settings.muted, settings.volume);
        } else if (settings.mode === 'ai' && nextSnap.winner !== playerColor) {
          playChessSound('defeat', settings.muted, settings.volume);
        } else if (nextSnap.status === 'checkmate') {
          playChessSound('checkmate', settings.muted, settings.volume);
        } else {
          playChessSound('victory', settings.muted, settings.volume);
        }
      } else if (nextSnap.inCheck) {
        playChessSound('check', settings.muted, settings.volume);
        showToast('Şah!');
      } else if (move.promotion) {
        playChessSound('promote', settings.muted, settings.volume);
        showToast('Piyon terfi etti');
      } else if (move.isCastle) {
        playChessSound('castle', settings.muted, settings.volume);
        showToast(move.isCastle === 'kingside' ? 'Kısa rok' : 'Uzun rok');
      } else if (move.isEnPassant) {
        playChessSound('capture', settings.muted, settings.volume, move.piece.type);
        showToast('Geçerken alma!');
      } else if (move.captured) {
        playChessSound('capture', settings.muted, settings.volume, move.piece.type);
      } else {
        playChessSound('move', settings.muted, settings.volume, move.piece.type);
      }

      // Auto-flip in local 2-player mode if enabled
      if (
        settings.mode === 'local' &&
        settings.autoFlip &&
        nextSnap.status === 'playing'
      ) {
        window.setTimeout(() => {
          setFlipped(nextSnap.turn === 'b');
        }, 220);
      }

      if (shouldAnalyzeCoach) {
        if (coachTimerRef.current !== null) {
          window.clearTimeout(coachTimerRef.current);
        }
        setCoachAnalyzing(true);
        coachTimerRef.current = window.setTimeout(() => {
          try {
            const result = analyzeMove(beforeSnap, move, nextSnap, nextPly);
            setMoveAnalyses((prev) => ({ ...prev, [nextPly]: result }));
            if (badgeTimerRef.current !== null) {
              window.clearTimeout(badgeTimerRef.current);
            }
            setBadgeVisiblePly(nextPly);
            badgeTimerRef.current = window.setTimeout(() => {
              setBadgeVisiblePly((curr) => (curr === nextPly ? null : curr));
              badgeTimerRef.current = null;
            }, 2000);

            if (result.classification === 'brilliant') {
              playChessSound('brilliant', settings.muted, settings.volume);
              showToast('Dâhiyane Hamle!!');
            } else if (result.classification === 'gambit') {
              playChessSound('gambit', settings.muted, settings.volume);
              showToast(result.openingName ? `⚔ ${result.openingName}!` : 'Gambit!');
            } else if (
              settings.mode === 'local' ||
              move.piece.color === playerColor
            ) {
              if (result.classification === 'great') {
                playChessSound('great', settings.muted, settings.volume);
                showToast('Harika Hamle!');
              } else if (result.classification === 'blunder') {
                playChessSound('blunder', settings.muted, settings.volume);
                showToast('Büyük Hata ??');
              } else if (result.classification === 'mistake') {
                showToast('Hatalı Hamle ?');
              }
            }
          } finally {
            setCoachAnalyzing(false);
          }
        }, 20);
      }

      setSelectedSquare(null);
      setPendingPromotion(null);
      setHintMove(null);
      setCoachArrow(null);
      setDrawOfferedBy(null);
      setViewIndex(null);
    },
    [
      isTrainerActive,
      handleTrainerMoveAttempt,
      isOnlineMatch,
      activeRoomCode,
      activeMatch,
      profile,
      myOnlineColor,
      gameState,
      settings.muted,
      settings.volume,
      settings.mode,
      settings.autoFlip,
      settings.coachEnabled,
      settings.timeControlSeconds,
      settings.incrementSeconds,
      playerColor,
      showToast,
    ]
  );

  // Record stats & open game over modal when local/AI game finishes
  useEffect(() => {
    if (isOnlineMatch || showTournament || showTrainer || phase !== 'playing' || gameState.status === 'playing') return;

    setShowGameOverModal(true);

    if (!recordedGameRef.current && settings.mode === 'ai') {
      recordedGameRef.current = true;
      const result: 'win' | 'loss' | 'draw' =
        gameState.winner === playerColor
          ? 'win'
          : gameState.winner === oppositeColor(playerColor)
            ? 'loss'
            : 'draw';
      const totalFullMoves = Math.ceil(gameState.history.length / 2);
      setStats((prev) =>
        applyMatchToStats(prev, {
          id: `ai_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          mode: 'ai',
          opponent: `Bilgisayar · ${DIFFICULTY_LABELS[settings.difficulty]}`,
          result,
          moves: totalFullMoves,
        })
      );
    }
  }, [gameState.status, gameState.winner, gameState.history.length, phase, playerColor, settings.mode, settings.difficulty, isOnlineMatch, showTournament, showTrainer]);

  // AI turn trigger
  useEffect(() => {
    if (isOnlineMatch || showTournament || showTrainer) return;
    if (phase !== 'playing') return;
    if (settings.mode !== 'ai') return;
    if (gameState.status !== 'playing') return;
    if (gameState.turn === playerColor) return;

    setAiThinking(true);
    const delay =
      settings.difficulty === 'easy'
        ? 360
        : settings.difficulty === 'medium'
          ? 440
          : 520;

    aiTimerRef.current = window.setTimeout(() => {
      const aiMove = findBestMove(gameState, settings.difficulty);
      setAiThinking(false);
      if (aiMove) {
        commitMove(aiMove);
      }
    }, delay);

    return () => {
      if (aiTimerRef.current !== null) {
        window.clearTimeout(aiTimerRef.current);
        aiTimerRef.current = null;
      }
      setAiThinking(false);
    };
  }, [
    phase,
    settings.mode,
    settings.difficulty,
    gameState,
    playerColor,
    commitMove,
    showTrainer,
    showTournament,
    isOnlineMatch,
  ]);

  // Chess clock tick + low-time warning sound
  useEffect(() => {
    if (
      isOnlineMatch ||
      showTournament ||
      showTrainer ||
      phase !== 'playing' ||
      gameState.status !== 'playing' ||
      settings.timeControlSeconds <= 0
    ) {
      lastTickRef.current = null;
      return;
    }

    lastTickRef.current = Date.now();
    const id = window.setInterval(() => {
      const now = Date.now();
      const prev = lastTickRef.current ?? now;
      lastTickRef.current = now;
      const elapsed = (now - prev) / 1000;
      const active = gameState.turn;

      let timedOut = false;
      let shouldWarnTick = false;

      setClocks((curr) => {
        const nextVal = curr[active] - elapsed;
        const secCeil = Math.ceil(nextVal);

        if (
          secCeil > 0 &&
          secCeil <= 10 &&
          secCeil < lastLowSecRef.current[active]
        ) {
          lastLowSecRef.current[active] = secCeil;
          shouldWarnTick = true;
        }

        if (nextVal <= 0) {
          timedOut = true;
          return { ...curr, [active]: 0 };
        }
        return { ...curr, [active]: nextVal };
      });

      if (shouldWarnTick) {
        playChessSound('tick', settings.muted, settings.volume);
      }

      if (timedOut) {
        window.clearInterval(id);
        const winner = oppositeColor(active);
        if (settings.mode === 'ai' && winner !== playerColor) {
          playChessSound('defeat', settings.muted, settings.volume);
        } else {
          playChessSound('victory', settings.muted, settings.volume);
        }
        setGameState((gs) => {
          if (gs.status !== 'playing') return gs;
          return {
            ...gs,
            status: 'timeout',
            winner,
          };
        });
      }
    }, 250);

    return () => window.clearInterval(id);
  }, [
    phase,
    gameState.status,
    gameState.turn,
    settings.timeControlSeconds,
    settings.muted,
    settings.volume,
    settings.mode,
    playerColor,
    showTrainer,
    showTournament,
    isOnlineMatch,
  ]);

  // Start / Restart game
  const startGame = useCallback(
    (override?: Partial<GameSettings>) => {
      const activeSettings = override ? { ...settings, ...override } : settings;
      if (override) setSettings(activeSettings);

      if (aiTimerRef.current !== null) {
        window.clearTimeout(aiTimerRef.current);
        aiTimerRef.current = null;
      }

      const resolvedSide: Color =
        activeSettings.mode === 'local'
          ? 'w'
          : activeSettings.sideChoice === 'random'
            ? Math.random() < 0.5
              ? 'w'
              : 'b'
            : activeSettings.sideChoice;

      recordedGameRef.current = false;
      lastLowSecRef.current = { w: 99, b: 99 };
      setShowProfile(false);
      setShowLeague(false);
      setShowAdmin(false);
      setWatchingAsAdmin(false);
      setShowTournament(false);
      setShowTrainer(false);
      setTrainerLesson(null);
      setTrainerBadge(null);
      setActiveMatchId(null);
      setActiveMatch(null);
      setPlayerColor(resolvedSide);
      setFlipped(resolvedSide === 'b');
      setGameState(createInitialGameState());
      setSelectedSquare(null);
      setPendingPromotion(null);
      setHintMove(null);
      if (badgeTimerRef.current !== null) {
        window.clearTimeout(badgeTimerRef.current);
        badgeTimerRef.current = null;
      }
      if (trainerTimerRef.current !== null) {
        window.clearTimeout(trainerTimerRef.current);
        trainerTimerRef.current = null;
      }
      if (coachTimerRef.current !== null) {
        window.clearTimeout(coachTimerRef.current);
        coachTimerRef.current = null;
      }
      stopTrainerMateReplay();
      setBadgeVisiblePly(null);
      setCoachArrow(null);
      stopPunishReplay();
      setMoveAnalyses({});
      setCoachAnalyzing(false);
      setDrawOfferedBy(null);
      setAiThinking(false);
      setShowGameOverModal(false);
      setViewIndex(null);
      setClocks({
        w: activeSettings.timeControlSeconds,
        b: activeSettings.timeControlSeconds,
      });
      setPhase('playing');
      playChessSound('start', activeSettings.muted, activeSettings.volume);
      showToast(
        activeSettings.mode === 'local'
          ? 'İki kişilik oyun başladı'
          : 'Oyun başladı'
      );
    },
    [settings, showToast, stopPunishReplay, stopTrainerMateReplay]
  );

  // Attempt move from square A to square B
  const handleAttemptMove = useCallback(
    (from: Square, to: Square) => {
      if (!isHumanTurn) return;
      const legal = getLegalMovesFrom(activeBoardState, from).filter((m) =>
        squaresEqual(m.to, to)
      );
      if (legal.length === 0) {
        playChessSound('illegal', settings.muted, settings.volume);
        return;
      }

      if (legal.some((m) => m.promotion)) {
        setPendingPromotion({ from, to, candidates: legal });
        return;
      }
      commitMove(legal[0]);
    },
    [isHumanTurn, activeBoardState, commitMove, settings.muted, settings.volume]
  );

  const handleSquareClick = useCallback(
    (sq: Square) => {
      if (!isHumanTurn) return;

      const piece = activeBoardState.board[sq.row][sq.col];

      // If a square is already selected and clicked square is a legal move target
      if (selectedSquare) {
        if (squaresEqual(selectedSquare, sq)) {
          setSelectedSquare(null);
          return;
        }
        const legal = getLegalMovesFrom(activeBoardState, selectedSquare).filter((m) =>
          squaresEqual(m.to, sq)
        );
        if (legal.length > 0) {
          if (legal.some((m) => m.promotion)) {
            setPendingPromotion({
              from: selectedSquare,
              to: sq,
              candidates: legal,
            });
          } else {
            commitMove(legal[0]);
          }
          return;
        }
      }

      if (piece && canPickPiece(piece)) {
        setSelectedSquare(sq);
        playChessSound('select', settings.muted, settings.volume);
      } else {
        if (selectedSquare) {
          playChessSound('illegal', settings.muted, settings.volume);
        }
        setSelectedSquare(null);
      }
    },
    [
      isHumanTurn,
      activeBoardState,
      selectedSquare,
      canPickPiece,
      commitMove,
      settings.muted,
      settings.volume,
    ]
  );

  const handlePromotionSelect = (type: Exclude<PieceType, 'p' | 'k'>) => {
    if (!pendingPromotion) return;
    const match = pendingPromotion.candidates.find((m) => m.promotion === type);
    if (match) commitMove(match);
  };

  const handleUndo = useCallback(() => {
    if (phase !== 'playing' || gameState.history.length === 0) return;

    if (aiTimerRef.current !== null) {
      window.clearTimeout(aiTimerRef.current);
      aiTimerRef.current = null;
      setAiThinking(false);
    }
    if (coachTimerRef.current !== null) {
      window.clearTimeout(coachTimerRef.current);
      coachTimerRef.current = null;
      setCoachAnalyzing(false);
    }
    if (badgeTimerRef.current !== null) {
      window.clearTimeout(badgeTimerRef.current);
      badgeTimerRef.current = null;
      setBadgeVisiblePly(null);
    }

    const pliesToUndo =
      settings.mode === 'ai' &&
      gameState.turn === playerColor &&
      gameState.history.length >= 2
        ? 2
        : 1;

    const targetLen = Math.max(0, gameState.history.length - pliesToUndo);
    const nextState = replayHistory(gameState.history, targetLen);
    setGameState(nextState);
    if (settings.mode === 'local' && settings.autoFlip) {
      setFlipped(nextState.turn === 'b');
    }
    setSelectedSquare(null);
    setPendingPromotion(null);
    setHintMove(null);
    setCoachArrow(null);
    stopPunishReplay();
    setMoveAnalyses((prev) => {
      const next: Record<number, MoveAnalysis> = {};
      for (const [k, v] of Object.entries(prev)) {
        const plyNum = Number(k);
        if (plyNum <= targetLen) next[plyNum] = v;
      }
      return next;
    });
    setDrawOfferedBy(null);
    setShowGameOverModal(false);
    setViewIndex(null);
    recordedGameRef.current = false;
    playChessSound('select', settings.muted, settings.volume);
    showToast('Hamle geri alındı');
  }, [
    phase,
    gameState.history,
    gameState.turn,
    settings.mode,
    settings.autoFlip,
    settings.muted,
    settings.volume,
    playerColor,
    showToast,
    stopPunishReplay,
  ]);

  const handleHint = () => {
    if (!isHumanTurn) return;
    const best = findBestMove(gameState, 'medium');
    if (best) {
      setHintMove({ from: best.from, to: best.to });
      playChessSound('select', settings.muted, settings.volume);
    }
  };

  const handleOfferDraw = () => {
    if (isOnlineMatch && activeRoomCode && activeMatch && profile && myOnlineColor) {
      if (activeMatch.status !== 'playing') return;
      setMatchDrawOffer(activeRoomCode, activeMatch.id, profile.playerId).catch(() => {
        showToast('Beraberlik teklifi gönderilemedi');
      });
      playChessSound('select', settings.muted, settings.volume);
      showToast('Beraberlik teklif edildi');
      return;
    }
    if (phase !== 'playing' || gameState.status !== 'playing') return;
    if (settings.mode !== 'local') return;
    setDrawOfferedBy(gameState.turn);
    playChessSound('select', settings.muted, settings.volume);
  };

  const handleAcceptDraw = () => {
    if (isOnlineMatch && activeRoomCode && activeMatch && profile) {
      acceptMatchDraw(activeRoomCode, activeMatch.id, profile.playerId).catch((err) => {
        showToast(err instanceof Error ? err.message : 'Beraberlik kabul edilemedi');
      });
      return;
    }
    setDrawOfferedBy(null);
    playChessSound('draw', settings.muted, settings.volume);
    setGameState((prev) => ({
      ...prev,
      status: 'draw_agreement',
      winner: null,
    }));
  };

  const handleDeclineDraw = () => {
    if (isOnlineMatch && activeRoomCode && activeMatch && profile) {
      setMatchDrawOffer(activeRoomCode, activeMatch.id, profile.playerId, true).catch((err) => {
        showToast(err instanceof Error ? err.message : 'İşlem yapılamadı');
      });
      return;
    }
    setDrawOfferedBy(null);
  };

  const handleResign = () => {
    if (isOnlineMatch && activeRoomCode && activeMatch && profile && myOnlineColor) {
      if (activeMatch.status !== 'playing') return;
      resignMatch(activeRoomCode, activeMatch.id, profile.playerId).catch((err) => {
        showToast(err instanceof Error ? err.message : 'Terk edilemedi');
      });
      return;
    }
    if (phase !== 'playing' || gameState.status !== 'playing') return;
    const loser = settings.mode === 'ai' ? playerColor : gameState.turn;
    playChessSound(
      settings.mode === 'ai' ? 'defeat' : 'victory',
      settings.muted,
      settings.volume
    );
    setDrawOfferedBy(null);
    setGameState((prev) => ({
      ...prev,
      status: 'resigned',
      winner: oppositeColor(loser),
    }));
  };

  const handleOpenTournamentMatch = (
    room: TournamentRoom,
    match: RoomMatch,
    asAdminSpectator = false
  ) => {
    stopTrainerMateReplay();
    stopPunishReplay();
    if (trainerTimerRef.current !== null) {
      window.clearTimeout(trainerTimerRef.current);
      trainerTimerRef.current = null;
    }
    setActiveRoom(room);
    setActiveRoomCode(room.code);
    setActiveMatchId(match.id);
    setActiveMatch(match);
    lastOnlineLenRef.current = match.historyUci.length;
    lastOnlineStatusRef.current = match.status;
    const reconstructed = replayUciMoves(match.historyUci);
    setGameState(reconstructed);
    setFlipped(
      !asAdminSpectator && profile?.playerId === match.blackUid
    );
    setSelectedSquare(null);
    setPendingPromotion(null);
    setHintMove(null);
    setViewIndex(null);
    setShowGameOverModal(false);
    setShowProfile(false);
    setShowLeague(false);
    setShowAdmin(false);
    setWatchingAsAdmin(asAdminSpectator);
    setShowTournament(true);
  };

  const handleOpenRoomByCode = async (code: string) => {
    if (!profile) return;
    try {
      await joinTournamentRoom({ profile, code });
      setActiveRoomCode(code);
      setActiveMatchId(null);
      setActiveMatch(null);
      setShowProfile(false);
      setShowLeague(false);
      setShowAdmin(false);
      setWatchingAsAdmin(false);
      setShowTournament(true);
      showToast(`${code} odasına girildi`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Odaya girilemedi');
    }
  };

  const handleReturnToRoom = () => {
    setActiveMatchId(null);
    setActiveMatch(null);
    setShowGameOverModal(false);
    if (watchingAsAdmin) {
      setWatchingAsAdmin(false);
      setShowTournament(false);
      setShowAdmin(true);
      return;
    }
    setShowTournament(true);
  };

  const handleCopyPgn = async () => {
    try {
      await navigator.clipboard.writeText(pgn);
      setCopiedPgn(true);
      showToast('PGN kopyalandı');
      setTimeout(() => setCopiedPgn(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleReturnToSetup = () => {
    if (aiTimerRef.current !== null) {
      window.clearTimeout(aiTimerRef.current);
      aiTimerRef.current = null;
    }
    if (trainerTimerRef.current !== null) {
      window.clearTimeout(trainerTimerRef.current);
      trainerTimerRef.current = null;
    }
    if (coachTimerRef.current !== null) {
      window.clearTimeout(coachTimerRef.current);
      coachTimerRef.current = null;
    }
    setAiThinking(false);
    setDrawOfferedBy(null);
    setCoachArrow(null);
    setSelectedSquare(null);
    setPendingPromotion(null);
    stopPunishReplay();
    stopTrainerMateReplay();
    setShowGameOverModal(false);
    setShowProfile(false);
    setShowLeague(false);
    setShowAdmin(false);
    setWatchingAsAdmin(false);
    setShowTournament(false);
    setShowTrainer(false);
    setTrainerLesson(null);
    setTrainerBadge(null);
    setActiveMatchId(null);
    setActiveMatch(null);
    setPhase('setup');
  };

  const handleOpenAdmin = () => {
    if (trainerTimerRef.current !== null) {
      window.clearTimeout(trainerTimerRef.current);
      trainerTimerRef.current = null;
    }
    stopPunishReplay();
    stopTrainerMateReplay();
    setSelectedSquare(null);
    setPendingPromotion(null);
    setShowProfile(false);
    setShowLeague(false);
    setShowTournament(false);
    setShowTrainer(false);
    setTrainerLesson(null);
    setTrainerBadge(null);
    setActiveMatchId(null);
    setActiveMatch(null);
    setWatchingAsAdmin(false);
    setShowAdmin(true);
    setShowGameOverModal(false);
  };

  // Single tap returns to menu cleanly; 3 quick taps open the hidden Admin panel
  const handleBrandTap = () => {
    if (brandSingleTapRef.current !== null) {
      window.clearTimeout(brandSingleTapRef.current);
      brandSingleTapRef.current = null;
    }
    if (brandTapResetRef.current !== null) {
      window.clearTimeout(brandTapResetRef.current);
    }

    brandTapCountRef.current += 1;
    if (brandTapCountRef.current >= 3) {
      brandTapCountRef.current = 0;
      brandTapResetRef.current = null;
      handleOpenAdmin();
      return;
    }

    brandTapResetRef.current = window.setTimeout(() => {
      brandTapCountRef.current = 0;
      brandTapResetRef.current = null;
    }, 1200);

    brandSingleTapRef.current = window.setTimeout(() => {
      brandSingleTapRef.current = null;
      if (brandTapCountRef.current === 1) {
        handleReturnToSetup();
      }
    }, 320);
  };

  const handleOpenTrainer = () => {
    stopPunishReplay();
    setCoachArrow(null);
    setShowProfile(false);
    setShowLeague(false);
    setShowAdmin(false);
    setShowTournament(false);
    setWatchingAsAdmin(false);
    setActiveMatchId(null);
    setActiveMatch(null);
    setShowGameOverModal(false);
    setShowTrainer(true);
  };

  // Hidden entry: 5 quick taps on "made by cinar" open the password-protected Çalışma panel
  const handleCreditTap = () => {
    if (creditTapResetRef.current !== null) {
      window.clearTimeout(creditTapResetRef.current);
    }

    creditTapCountRef.current += 1;
    if (creditTapCountRef.current >= 5) {
      creditTapCountRef.current = 0;
      creditTapResetRef.current = null;
      handleOpenTrainer();
      return;
    }

    creditTapResetRef.current = window.setTimeout(() => {
      creditTapCountRef.current = 0;
      creditTapResetRef.current = null;
    }, 1800);
  };

  // Keyboard shortcuts
  useEffect(() => {
    const canReviewByKeyboard =
      !isTrainerActive &&
      !showAdmin &&
      !showProfile &&
      !showLeague &&
      !(showTournament && !isOnlineMatch) &&
      phase === 'playing' &&
      gameState.history.length > 0;
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      if (e.key === 'Escape') {
        setSelectedSquare(null);
        setPendingPromotion(null);
        stopPunishReplay();
        stopTrainerMateReplay();
      } else if ((e.key === 'f' || e.key === 'F') && !e.metaKey && !e.ctrlKey) {
        setFlipped((v) => !v);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        if (!isTrainerActive && !isOnlineMatch && !showAdmin && !showTournament) {
          e.preventDefault();
          handleUndo();
        }
      } else if (e.key === 'ArrowLeft' && canReviewByKeyboard) {
        setViewIndex((curr) => {
          const base = curr === null ? gameState.history.length : curr;
          return Math.max(0, base - 1);
        });
      } else if (e.key === 'ArrowRight' && canReviewByKeyboard && viewIndex !== null) {
        setViewIndex((curr) => {
          if (curr === null) return null;
          return curr + 1 >= gameState.history.length ? null : curr + 1;
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    handleUndo,
    phase,
    gameState.history.length,
    viewIndex,
    stopPunishReplay,
    stopTrainerMateReplay,
    isTrainerActive,
    isOnlineMatch,
    showAdmin,
    showProfile,
    showLeague,
    showTournament,
  ]);

  // Pair move history into rows
  const moveRows = useMemo(() => {
    const rows: {
      num: number;
      white: string;
      whiteIdx: number;
      black?: string;
      blackIdx?: number;
    }[] = [];
    for (let i = 0; i < gameState.history.length; i += 2) {
      rows.push({
        num: Math.floor(i / 2) + 1,
        white: gameState.history[i].san,
        whiteIdx: i + 1,
        black: gameState.history[i + 1]?.san,
        blackIdx: gameState.history[i + 1] ? i + 2 : undefined,
      });
    }
    return rows;
  }, [gameState.history]);

  // Labels for players
  const whiteLabel =
    isTrainerActive && trainerLesson
      ? trainerLesson.playerColor === 'w'
        ? profile?.className || 'Siz'
        : 'Açılış Antrenörü'
      : isOnlineMatch && activeMatch
        ? activeMatch.whiteClass
        : settings.mode === 'local'
          ? 'Beyaz'
          : playerColor === 'w'
            ? profile?.className || 'Siz'
            : `Bilgisayar · ${DIFFICULTY_LABELS[settings.difficulty]}`;

  const blackLabel =
    isTrainerActive && trainerLesson
      ? trainerLesson.playerColor === 'b'
        ? profile?.className || 'Siz'
        : 'Açılış Antrenörü'
      : isOnlineMatch && activeMatch
        ? activeMatch.blackUid
          ? activeMatch.blackClass
          : 'Rakip bekleniyor...'
        : settings.mode === 'local'
          ? 'Siyah'
          : playerColor === 'b'
            ? profile?.className || 'Siz'
            : `Bilgisayar · ${DIFFICULTY_LABELS[settings.difficulty]}`;

  const topColor: Color = flipped ? 'w' : 'b';
  const bottomColor: Color = flipped ? 'b' : 'w';

  const getPlayerLabel = (color: Color) =>
    color === 'w' ? whiteLabel : blackLabel;

  const renderPlayerBar = (color: Color) => {
    const captured =
      color === 'w'
        ? capturedInfo.capturedByWhite
        : capturedInfo.capturedByBlack;
    const adv =
      color === 'w' ? capturedInfo.materialDiff : -capturedInfo.materialDiff;
    const isActiveTurn = isTrainerActive
      ? !trainerCompleted && trainerState.turn === color
      : isOnlineMatch
        ? Boolean(
            activeMatch?.status === 'playing' &&
              gameState.status === 'playing' &&
              gameState.turn === color &&
              !isReviewing
          )
        : phase === 'playing' &&
          gameState.status === 'playing' &&
          gameState.turn === color &&
          !isReviewing;
    const lowTime =
      !isTrainerActive &&
      !isOnlineMatch &&
      settings.timeControlSeconds > 0 &&
      clocks[color] <= 30 &&
      clocks[color] > 0;
    const criticalTime =
      !isTrainerActive &&
      !isOnlineMatch &&
      settings.timeControlSeconds > 0 &&
      clocks[color] <= 10 &&
      clocks[color] > 0;

    return (
      <div className="flex items-center justify-between gap-3 px-1 shrink-0 h-10 overflow-hidden">
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <span
            className={`w-3.5 h-3.5 rounded-[3px] shrink-0 border transition-shadow ${
              isActiveTurn ? 'animate-turn-dot' : ''
            }`}
            style={{
              backgroundColor: color === 'w' ? '#F5EFE3' : '#26221E',
              borderColor: isActiveTurn
                ? '#C99B42'
                : color === 'w'
                  ? '#C7BCA8'
                  : '#52493E',
            }}
            aria-hidden="true"
          />
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <span
              className={`text-sm font-semibold truncate shrink-0 max-w-[160px] transition-colors ${
                isActiveTurn ? 'text-[#F5EFE3]' : 'text-[#A89E8E]'
              }`}
            >
              {getPlayerLabel(color)}
            </span>
            {isActiveTurn &&
              aiThinking &&
              settings.mode === 'ai' &&
              color !== playerColor && (
                <span className="text-xs text-[#C99B42] whitespace-nowrap shrink-0 animate-pulse">
                  düşünüyor...
                </span>
              )}
            <div className="hidden sm:flex items-center gap-0.5 h-5 overflow-hidden min-w-0">
              {captured.map((p, idx) => (
                <ChessPiece
                  key={`${p.color}-${p.type}-${idx}`}
                  type={p.type}
                  color={p.color}
                  pieceStyle={settings.pieceStyle}
                  className="w-4 h-4 -mr-1.5 opacity-90 shrink-0"
                />
              ))}
              {adv > 0 && (
                <span
                  key={`adv-${color}-${adv}`}
                  className="animate-material-pop inline-block text-xs font-mono font-semibold text-[#DEC396] ml-2 tabular-nums shrink-0"
                >
                  +{adv}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {adv > 0 && (
            <span
              key={`adv-sm-${color}-${adv}`}
              className="sm:hidden animate-material-pop inline-block text-xs font-mono font-semibold text-[#DEC396] tabular-nums"
            >
              +{adv}
            </span>
          )}
          {!isTrainerActive && !isOnlineMatch && settings.timeControlSeconds > 0 && (
            <div
              className={`font-mono text-sm font-semibold tabular-nums min-w-[60px] text-center px-2.5 py-0.5 rounded-md border whitespace-nowrap shrink-0 transition-colors ${
                isActiveTurn
                  ? criticalTime
                    ? 'bg-[#5A1F1C] border-[#EF4444] text-[#FEE2E2] animate-clock-urgent'
                    : lowTime
                      ? 'bg-[#46211F] border-[#8A3B36] text-[#F7B7B2]'
                      : 'bg-[#2E2922] border-[#C99B42]/70 text-[#F5EFE3]'
                  : 'bg-[#1E1B17] border-[#302B24] text-[#8E8577]'
              }`}
            >
              {formatClock(clocks[color])}
            </div>
          )}
        </div>
      </div>
    );
  };

  // Status text inside control panel
  const statusSummary = useMemo(() => {
    if (gameState.status !== 'playing') {
      const outcome = getOutcomeCopy(gameState, whiteLabel, blackLabel);
      return `${outcome.title} — ${outcome.subtitle}`;
    }
    if (isReviewing) {
      return `${viewIndex}. yarım hamle inceleniyor`;
    }
    if (aiThinking) {
      return 'Bilgisayar hamle hesaplıyor...';
    }
    const turnLabel =
      settings.mode === 'local'
        ? getPlayerLabel(gameState.turn)
        : gameState.turn === 'w'
          ? 'Beyaz'
          : 'Siyah';
    if (gameState.inCheck) {
      return `Şah! ${turnLabel} oynamalı`;
    }
    return `Sıra: ${turnLabel}`;
  }, [gameState, isReviewing, viewIndex, aiThinking, whiteLabel, blackLabel, settings.mode]);

  const activeMoveIndex =
    viewIndex === null ? gameState.history.length : viewIndex;

  const activeCoachAnalysis = useMemo(() => {
    if (isOnlineMatch) return null;
    if (activeMoveIndex <= 0) return null;
    return moveAnalyses[activeMoveIndex] ?? null;
  }, [isOnlineMatch, activeMoveIndex, moveAnalyses]);

  // Show the board badge for 2 seconds when a move is analyzed or selected during review
  useEffect(() => {
    if (!isReviewing || !activeCoachAnalysis) return;
    if (badgeTimerRef.current !== null) {
      window.clearTimeout(badgeTimerRef.current);
    }
    const targetPly = activeCoachAnalysis.ply;
    setBadgeVisiblePly(targetPly);
    badgeTimerRef.current = window.setTimeout(() => {
      setBadgeVisiblePly((curr) => (curr === targetPly ? null : curr));
      badgeTimerRef.current = null;
    }, 2000);
  }, [isReviewing, activeCoachAnalysis?.ply]);

  const activeMoveBadge = useMemo(() => {
    if (!activeCoachAnalysis || !lastMove) return null;
    if (badgeVisiblePly !== activeCoachAnalysis.ply) return null;
    return {
      square: lastMove.to,
      classification: activeCoachAnalysis.classification,
    };
  }, [activeCoachAnalysis, lastMove, badgeVisiblePly]);

  const activeOpening = useMemo(() => {
    return matchOpening(displayedState.history).active;
  }, [displayedState.history]);

  if (!profile) {
    return (
      <SubeGateModal
        onConfirm={(selectedClass) => {
          const locked = saveLocalProfile(selectedClass);
          setProfile(locked);
          setSettings((s) => ({
            ...s,
            whiteName: locked.className,
          }));
          showToast(`${locked.className} şubesi kalıcı olarak kaydedildi`);
        }}
      />
    );
  }

  return (
    <div className="min-h-dvh md:h-dvh md:overflow-hidden bg-[#181613] text-[#EFE9DE] flex flex-col">
      {/* Compact Full-Width Top Bar */}
      <header className="w-full border-b border-[#2C2721] bg-[#181613] shrink-0">
        <div className="w-full px-4 sm:px-6 h-12 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={handleBrandTap}
              className="text-xl font-semibold tracking-tight text-[#F5EFE3] whitespace-nowrap shrink-0 select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C99B42] rounded"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Satranç
            </button>
            <span
              className="flex items-center gap-1 text-xs font-mono font-semibold text-[#C99B42] border-l border-[#352F27] pl-3 whitespace-nowrap shrink-0"
              title="Seçilen şube değiştirilemez"
            >
              <Lock className="w-3 h-3" />
              {profile.className}
            </span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                stopTrainerMateReplay();
                stopPunishReplay();
                if (trainerTimerRef.current !== null) {
                  window.clearTimeout(trainerTimerRef.current);
                  trainerTimerRef.current = null;
                }
                setSelectedSquare(null);
                setPendingPromotion(null);
                setShowTournament(false);
                setShowTrainer(false);
                setShowLeague(false);
                setShowAdmin(false);
                setShowProfile((v) => !v);
                setShowGameOverModal(false);
              }}
              className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium border rounded-md transition-colors whitespace-nowrap shrink-0 ${
                showProfile
                  ? 'bg-[#2E2922] border-[#C99B42] text-[#F5EFE3]'
                  : 'bg-[#26221D] hover:bg-[#332E27] border-[#3B342B] text-[#EFE9DE]'
              }`}
              title="Profil ve İstatistikler"
            >
              <User className="w-3.5 h-3.5 text-[#C99B42]" />
              <span className="font-mono font-semibold text-[#C99B42]">
                {profile.className}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                stopTrainerMateReplay();
                stopPunishReplay();
                if (trainerTimerRef.current !== null) {
                  window.clearTimeout(trainerTimerRef.current);
                  trainerTimerRef.current = null;
                }
                setSelectedSquare(null);
                setPendingPromotion(null);
                setShowProfile(false);
                setShowTournament(false);
                setShowTrainer(false);
                setShowAdmin(false);
                setShowLeague((v) => !v);
                setShowGameOverModal(false);
              }}
              className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium border rounded-md transition-colors whitespace-nowrap shrink-0 ${
                showLeague
                  ? 'bg-[#2E2922] border-[#C99B42] text-[#F5EFE3]'
                  : 'bg-[#26221D] hover:bg-[#332E27] border-[#3B342B] text-[#EFE9DE]'
              }`}
              title="Sıralama ve Dönem Ligi"
            >
              <Medal className="w-3.5 h-3.5 text-[#C99B42]" />
              <span className="hidden md:inline">Sıralama</span>
            </button>

            <button
              type="button"
              onClick={() => {
                stopTrainerMateReplay();
                stopPunishReplay();
                if (trainerTimerRef.current !== null) {
                  window.clearTimeout(trainerTimerRef.current);
                  trainerTimerRef.current = null;
                }
                setSelectedSquare(null);
                setPendingPromotion(null);
                setShowProfile(false);
                setShowLeague(false);
                setShowAdmin(false);
                setShowTrainer(false);
                setTrainerLesson(null);
                setTrainerBadge(null);
                setWatchingAsAdmin(false);
                setActiveMatchId(null);
                setActiveMatch(null);
                setShowTournament(true);
                setShowGameOverModal(false);
              }}
              className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium border rounded-md transition-colors whitespace-nowrap shrink-0 ${
                showTournament
                  ? 'bg-[#2E2922] border-[#C99B42] text-[#F5EFE3]'
                  : 'bg-[#26221D] hover:bg-[#332E27] border-[#3B342B] text-[#EFE9DE]'
              }`}
            >
              <Trophy className="w-3.5 h-3.5 text-[#C99B42]" />
              <span className="hidden sm:inline">Turnuva</span>
            </button>

            <button
              type="button"
              onClick={() => startGame({ mode: 'local' })}
              className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium text-[#EFE9DE] hover:text-[#F5EFE3] bg-[#26221D] hover:bg-[#332E27] border border-[#3B342B] rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <Users className="w-3.5 h-3.5 text-[#C99B42]" />
              <span className="hidden sm:inline">2 Kişilik</span>
            </button>

            <button
              type="button"
              onClick={() =>
                setSettings((s) => {
                  const nextMuted = !s.muted;
                  if (!nextMuted) {
                    playChessSound('select', false, s.volume);
                  }
                  return { ...s, muted: nextMuted };
                })
              }
              className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#C8BEAE] hover:text-[#F5EFE3] rounded-md transition-colors whitespace-nowrap shrink-0"
              aria-label={settings.muted ? 'Sesi aç' : 'Sesi kapat'}
            >
              {settings.muted ? (
                <VolumeX className="w-4 h-4" />
              ) : (
                <Volume2 className="w-4 h-4" />
              )}
              <span className="hidden sm:inline">
                {settings.muted ? 'Sessiz' : 'Ses'}
              </span>
            </button>

            <button
              type="button"
              onClick={
                phase === 'playing' ? handleReturnToSetup : () => startGame()
              }
              className="px-3.5 py-1.5 text-xs font-semibold rounded-md bg-[#C99B42] hover:bg-[#D7AA52] text-[#1A1612] transition-colors whitespace-nowrap shrink-0"
            >
              {phase === 'playing' ? 'Yeni Oyun' : 'Başla'}
            </button>
          </div>
        </div>
      </header>

      {/* Non-blocking live smartboard announcement overlay */}
      {announcement && announcement.id !== dismissedAnnouncementId && (
        <div
          key={announcement.id}
          role="status"
          aria-live="polite"
          className="fixed top-14 left-1/2 -translate-x-1/2 z-30 w-[min(92vw,580px)] pointer-events-none"
        >
          <div className="pointer-events-auto flex items-start gap-2.5 px-4 py-2.5 rounded-xl bg-[#241F19]/95 border border-[#C99B42]/75 shadow-2xl backdrop-blur-sm">
            <Megaphone className="w-4 h-4 text-[#C99B42] shrink-0 mt-0.5" />
            <p className="flex-1 text-sm font-medium text-[#F7F1E5] leading-snug break-words">
              {announcement.message}
            </p>
            <button
              type="button"
              onClick={() => setDismissedAnnouncementId(announcement.id)}
              aria-label="Duyuruyu kapat"
              className="p-0.5 -mr-1 rounded text-[#A89E8E] hover:text-[#F5EFE3] transition-colors shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Locked Full-Viewport Split: Centered Board Left + Fixed Docked Panel Right */}
      <main className="flex-1 min-h-0 w-full flex flex-col md:flex-row md:overflow-hidden">
        {/* Board Canvas — remains completely centered and stationary */}
        <section className="relative flex-1 min-w-0 min-h-0 flex items-center justify-center px-3 sm:px-6 py-2.5 overflow-hidden">
          {(() => {
            const vignetteColor = isCheckmateState
              ? 'rgba(220, 38, 38, 0.34)'
              : anyCriticalTime
                ? 'rgba(239, 68, 68, 0.24)'
                : displayedState.inCheck
                  ? 'rgba(220, 38, 38, 0.22)'
                  : activeMoveBadge?.classification === 'brilliant'
                    ? 'rgba(27, 172, 166, 0.22)'
                    : activeMoveBadge?.classification === 'gambit'
                      ? 'rgba(142, 107, 201, 0.2)'
                      : null;
            if (!vignetteColor) return null;
            return (
              <div
                aria-hidden="true"
                className={`pointer-events-none absolute inset-0 transition-opacity duration-300 ${
                  displayedState.inCheck || isCheckmateState ? 'animate-check-vignette' : ''
                }`}
                style={{
                  background: `radial-gradient(circle at 50% 50%, transparent 52%, ${vignetteColor} 100%)`,
                }}
              />
            );
          })()}
          <div className="relative w-full max-w-[min(100%,calc(100dvh-160px))] flex flex-col gap-1">
            {renderPlayerBar(topColor)}

            <div className="relative w-full">
              <ChessBoard
                board={displayedState.board}
                turn={displayedState.turn}
                inCheck={displayedState.inCheck}
                flipped={flipped}
                theme={settings.theme}
                pieceStyle={settings.pieceStyle}
                selectedSquare={selectedSquare}
                legalMovesForSelected={legalMovesForSelected}
                lastMove={lastMove}
                lastMoveCapture={lastMoveCapture}
                lastMoveCapturedType={lastMoveRecord?.captured?.type}
                lastMoveCastle={lastMoveCastle}
                lastMovePieceType={lastMovePieceType}
                lastMovePromotion={lastMovePromotion}
                isCheckmate={isCheckmateState}
                moveKey={displayedState.history.length}
                hintMove={isTrainerActive || isReviewing || isPunishActive ? null : hintMove}
                coachArrow={
                  isPunishActive
                    ? null
                    : isTrainerActive &&
                        trainerLesson &&
                        !trainerCompleted &&
                        trainerCurrentStep &&
                        trainerState.turn === trainerLesson.playerColor &&
                        (trainerGuidedMode || trainerShowPeek)
                      ? uciToSquares(trainerCurrentStep.uci)
                      : coachArrow
                }
                punishArrow={
                  isTrainerActive &&
                  trainerMateReplay &&
                  trainerMateReplay.arrowIdx !== null &&
                  trainerMateReplay.result.moves[trainerMateReplay.arrowIdx]
                    ? {
                        from: trainerMateReplay.result.moves[trainerMateReplay.arrowIdx].from,
                        to: trainerMateReplay.result.moves[trainerMateReplay.arrowIdx].to,
                      }
                    : punishReplay &&
                        punishReplay.arrowIdx !== null &&
                        punishReplay.result.moves[punishReplay.arrowIdx]
                      ? {
                          from: punishReplay.result.moves[punishReplay.arrowIdx].from,
                          to: punishReplay.result.moves[punishReplay.arrowIdx].to,
                        }
                      : null
                }
                moveBadge={isTrainerActive || isPunishActive ? (isTrainerActive ? trainerBadge : null) : activeMoveBadge}
                evaluation={evaluation}
                showEvalBar={settings.showEvalBar}
                interactive={isHumanTurn}
                canPickPiece={canPickPiece}
                onSquareClick={handleSquareClick}
                onAttemptMove={handleAttemptMove}
                onPiecePickup={handlePiecePickup}
                onAnnotation={handleBoardAnnotation}
              />

              {/* Subtle transient feedback toast — themed by event type */}
              {toast &&
                (() => {
                  const t = toast.text;
                  const toastStyle =
                    t.includes('Dâhiyane') || t.includes('!!')
                      ? 'border-[#3EDAD3]/80 text-[#D9FFFC] shadow-[0_6px_22px_rgba(27,172,166,0.38)]'
                      : t.includes('Gambit') || t.includes('⚔')
                        ? 'border-[#A78BFA]/80 text-[#F1EBFF] shadow-[0_6px_22px_rgba(142,107,201,0.35)]'
                        : t.includes('Şah Mat') ||
                            t.includes('Şah!') ||
                            t.includes('Büyük Hata') ||
                            t.includes('??')
                          ? 'border-[#EF4444]/80 text-[#FFE4E4] shadow-[0_6px_22px_rgba(220,38,38,0.35)]'
                          : t.includes('Harika') || t.includes('Tamamlandı')
                            ? 'border-[#81B64C]/80 text-[#ECFFDA] shadow-[0_6px_20px_rgba(129,182,76,0.32)]'
                            : 'border-[#C99B42]/75 text-[#F5EFE3] shadow-[0_6px_20px_rgba(201,155,66,0.28)]';
                  return (
                    <div
                      key={toast.id}
                      className={`animate-toast-in absolute -top-10 left-1/2 -translate-x-1/2 z-30 pointer-events-none px-3.5 py-1.5 rounded-md bg-[#1B1815]/95 border text-xs font-medium whitespace-nowrap ${toastStyle}`}
                    >
                      {toast.text}
                    </div>
                  );
                })()}
            </div>

            {renderPlayerBar(bottomColor)}
          </div>
        </section>

        {/* Right Docked Sidebar — rigidly pinned to right edge of viewport */}
        <aside className="w-full md:w-[320px] lg:w-[356px] shrink-0 bg-[#211E1A] border-t md:border-t-0 md:border-l border-[#352F27] p-4 sm:p-5 flex flex-col md:h-full min-h-0 overflow-hidden">
          {showAdmin ? (
            <AdminPanel
              profile={profile}
              onBackToMenu={handleReturnToSetup}
              onWatchMatch={(room, match) =>
                handleOpenTournamentMatch(room, match, true)
              }
              onOpenRoomCode={handleOpenRoomByCode}
              showToast={showToast}
            />
          ) : showTrainer ? (
            <OpeningTrainerPanel
              isUnlocked={trainerUnlocked}
              onUnlock={async (pw) => {
                await unlockTrainer(pw);
                setTrainerUnlocked(true);
                try {
                  sessionStorage.setItem(TRAINER_UNLOCKED_KEY, '1');
                } catch {
                  // Ignore storage errors
                }
                playChessSound('start', settings.muted, settings.volume);
                showToast('Çalışma modu açıldı!');
              }}
              onLock={() => {
                stopTrainerMateReplay();
                if (trainerTimerRef.current !== null) {
                  window.clearTimeout(trainerTimerRef.current);
                  trainerTimerRef.current = null;
                }
                setTrainerUnlocked(false);
                setTrainerLesson(null);
                setTrainerBadge(null);
                setSelectedSquare(null);
                try {
                  sessionStorage.removeItem(TRAINER_UNLOCKED_KEY);
                } catch {
                  // Ignore storage errors
                }
                showToast('Çalışma modu kilitlendi');
              }}
              lessons={OPENING_LESSONS}
              activeLesson={trainerLesson}
              trainerState={trainerState}
              stepIndex={trainerStepIndex}
              guidedMode={trainerGuidedMode}
              showPeekArrow={trainerShowPeek}
              mistakes={trainerMistakes}
              wrongFeedback={trainerWrongFeedback}
              waitingForOpponent={trainerWaitingForOpponent}
              isCompleted={trainerCompleted}
              progress={trainerProgress}
              isLessonAlreadyMate={trainerState.status === 'checkmate'}
              mateReplay={
                trainerMateReplay
                  ? {
                      moves: trainerMateReplay.result.moves,
                      tips: trainerMateReplay.result.tips,
                      stepIdx: trainerMateReplay.stepIdx,
                      done: trainerMateReplay.done,
                      endsInMate: trainerMateReplay.result.endsInMate,
                    }
                  : null
              }
              onShowMate={startTrainerMateReplay}
              onStopMate={stopTrainerMateReplay}
              onStepMate={stepTrainerMateReplay}
              onSelectLesson={handleSelectTrainerLesson}
              onExitLesson={() => {
                stopTrainerMateReplay();
                if (trainerTimerRef.current !== null) {
                  window.clearTimeout(trainerTimerRef.current);
                  trainerTimerRef.current = null;
                }
                setTrainerLesson(null);
                setTrainerBadge(null);
                setSelectedSquare(null);
              }}
              onBackToMenu={handleReturnToSetup}
              onToggleGuidedMode={(guided) => {
                setTrainerGuidedMode(guided);
                setTrainerShowPeek(false);
                setTrainerWrongFeedback(null);
              }}
              onPeekArrow={() => {
                setTrainerShowPeek(true);
                playChessSound('select', settings.muted, settings.volume);
              }}
              onUndoStep={handleUndoTrainerStep}
              onRestartLesson={() => {
                if (trainerLesson) handleSelectTrainerLesson(trainerLesson);
              }}
              onPlayFromPosition={handlePlayFromTrainerPosition}
              onNextLesson={() => {
                if (!trainerLesson) return;
                const idx = OPENING_LESSONS.findIndex(
                  (l) => l.id === trainerLesson.id
                );
                const next = OPENING_LESSONS[idx + 1];
                if (next) handleSelectTrainerLesson(next);
              }}
            />
          ) : showProfile ? (
            <ProfilePanel
              profile={profile}
              stats={stats}
              onBackToMenu={handleReturnToSetup}
              onOpenTournament={() => {
                setShowProfile(false);
                setShowLeague(false);
                setShowAdmin(false);
                setShowTournament(true);
              }}
            />
          ) : showLeague ? (
            <LeaguePanel
              profile={profile}
              onBackToMenu={handleReturnToSetup}
              onOpenTournament={() => {
                setShowLeague(false);
                setShowProfile(false);
                setShowAdmin(false);
                setShowTournament(true);
              }}
              onJoinRoomCode={handleOpenRoomByCode}
            />
          ) : showTournament && !isOnlineMatch ? (
            <TournamentPanel
              profile={profile}
              activeRoomCode={activeRoomCode}
              activeMatchId={activeMatchId}
              onSelectRoom={(code) => {
                setActiveRoomCode(code);
                if (!code) {
                  setActiveRoom(null);
                  setActiveMatchId(null);
                  setActiveMatch(null);
                }
              }}
              onOpenMatch={handleOpenTournamentMatch}
              onBackToMenu={handleReturnToSetup}
              showToast={showToast}
            />
          ) : isOnlineMatch && activeMatch ? (
            <div className="flex flex-col h-full min-h-0 justify-between gap-3">
              <div className="space-y-2.5 min-h-0 flex-1 flex flex-col">
                <div className="flex items-center justify-between gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleReturnToRoom}
                    className="flex items-center gap-1 text-xs text-[#A89E8E] hover:text-[#EFE9DE] transition-colors"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    {watchingAsAdmin ? 'Admin Paneli' : 'Odaya Dön'}
                  </button>
                  <span className="font-mono text-xs text-[#C99B42]">
                    {activeRoomCode}
                  </span>
                </div>

                <div className="pb-2.5 border-b border-[#302B24] shrink-0">
                  <div className="text-xs text-[#9E9484] mb-0.5">
                    {activeRoom?.title ?? 'Turnuva Maçı'}
                  </div>
                  <h2
                    className={`text-base font-semibold leading-snug ${
                      gameState.inCheck && gameState.status === 'playing'
                        ? 'text-[#F09A92]'
                        : 'text-[#F5EFE3]'
                    }`}
                  >
                    {activeMatch.status === 'waiting'
                      ? 'Rakip bekleniyor...'
                      : activeMatch.status !== 'playing'
                        ? getOutcomeCopy(gameState, whiteLabel, blackLabel).title
                        : isHumanTurn
                          ? 'Sıra sizde'
                          : myOnlineColor
                            ? 'Rakibin hamlesi bekleniyor...'
                            : statusSummary}
                  </h2>

                  {activeMatch.drawOfferBy &&
                    activeMatch.drawOfferBy !== profile?.playerId &&
                    myOnlineColor &&
                    activeMatch.status === 'playing' && (
                      <div className="mt-2 p-2.5 rounded-lg bg-[#2A241B] border border-[#C99B42]/50 space-y-2">
                        <p className="text-xs text-[#F5EFE3]">
                          Rakip beraberlik teklif etti.
                        </p>
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            onClick={handleAcceptDraw}
                            className="py-1.5 rounded bg-[#C99B42] text-[#1A1612] text-xs font-semibold"
                          >
                            Kabul Et
                          </button>
                          <button
                            type="button"
                            onClick={handleDeclineDraw}
                            className="py-1.5 rounded bg-[#181613] text-[#CFC6B8] text-xs font-medium"
                          >
                            Reddet
                          </button>
                        </div>
                      </div>
                    )}
                </div>

                <div
                  ref={movesListRef}
                  className="flex-1 min-h-[120px] overflow-y-auto moves-scroll pr-1"
                >
                  {moveRows.length === 0 ? (
                    <div className="h-full flex items-center justify-center text-sm text-[#857C6E] py-6">
                      {activeMatch.status === 'waiting'
                        ? 'Oda kodunu paylaşıp rakip bekleyin.'
                        : 'İlk hamle bekleniyor.'}
                    </div>
                  ) : (
                    <div className="space-y-0.5 font-mono text-sm tabular-nums">
                      {moveRows.map((row, idx) => (
                        <div
                          key={row.num}
                          className={`grid grid-cols-[32px_1fr_1fr] items-center gap-1 ${
                            idx === moveRows.length - 1 ? 'animate-move-row-in' : ''
                          }`}
                        >
                          <span className="text-xs text-[#857C6E] pl-1">
                            {row.num}.
                          </span>
                          <span className="px-2 py-1 text-[#CFC6B8]">
                            {row.white}
                          </span>
                          <span className="px-2 py-1 text-[#CFC6B8]">
                            {row.black ?? ''}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="space-y-2 pt-2.5 border-t border-[#302B24] shrink-0">
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setFlipped((v) => !v)}
                    className="flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-md bg-[#2A251F] hover:bg-[#352F27] text-xs font-medium text-[#EFE9DE] border border-[#3B342B] transition-colors whitespace-nowrap"
                  >
                    <Repeat2 className="w-3.5 h-3.5" />
                    Tahtayı Çevir
                  </button>

                  {myOnlineColor && activeMatch.status === 'playing' ? (
                    <button
                      type="button"
                      onClick={handleOfferDraw}
                      disabled={activeMatch.drawOfferBy === profile?.playerId}
                      className="flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-md bg-[#2A251F] hover:bg-[#352F27] disabled:opacity-40 text-xs font-medium text-[#EFE9DE] border border-[#3B342B] transition-colors whitespace-nowrap"
                    >
                      <Handshake className="w-3.5 h-3.5" />
                      Berabere
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleReturnToRoom}
                      className="flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-md bg-[#C99B42] hover:bg-[#D7AA52] text-xs font-semibold text-[#1A1612] transition-colors whitespace-nowrap"
                    >
                      <Trophy className="w-3.5 h-3.5" />
                      Odaya Dön
                    </button>
                  )}
                </div>

                {myOnlineColor && activeMatch.status === 'playing' && (
                  <button
                    type="button"
                    onClick={handleResign}
                    className="w-full flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-md bg-[#2A251F] hover:bg-[#3E2422] text-xs font-medium text-[#E5B0AA] border border-[#3B342B] transition-colors whitespace-nowrap"
                  >
                    <Flag className="w-3.5 h-3.5" />
                    Terk Et
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleReturnToSetup}
                  className="w-full flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-md bg-[#1A1814] hover:bg-[#2C2721] text-xs font-medium text-[#CFC6B8] border border-[#302B24] transition-colors whitespace-nowrap"
                >
                  <Home className="w-3.5 h-3.5" />
                  Menüye Dön
                </button>
              </div>
            </div>
          ) : phase === 'setup' ? (
            <div className="flex flex-col h-full justify-between gap-3 overflow-y-auto moves-scroll pr-0.5">
              <div className="space-y-3.5">
                  <div>
                    <h1
                      className="text-xl font-semibold text-[#F5EFE3] tracking-tight"
                      style={{ fontFamily: 'var(--font-display)' }}
                    >
                      Oyun Ayarları
                    </h1>
                    <p className="text-xs text-[#A89E8E] mt-0.5">
                      Bilgisayara karşı veya yan yana 2 kişi oynayın.
                    </p>
                  </div>

                  {/* Mode */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-[#C8BEAE]">
                      Oyun Modu
                    </label>
                    <div className="grid grid-cols-2 gap-1 p-1 bg-[#181613] rounded-lg">
                      {(
                        [
                          { id: 'ai', label: 'Bilgisayara Karşı' },
                          { id: 'local', label: 'İki Kişilik' },
                        ] as { id: GameMode; label: string }[]
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            setSettings((s) => ({ ...s, mode: opt.id }));
                            playChessSound(
                              'select',
                              settings.muted,
                              settings.volume
                            );
                          }}
                          className={`py-1.5 px-2.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                            settings.mode === opt.id
                              ? 'bg-[#2E2922] text-[#F5EFE3]'
                              : 'text-[#9F9586] hover:text-[#EFE9DE]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* AI-specific options */}
                  {settings.mode === 'ai' ? (
                    <>
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-[#C8BEAE]">
                          Zorluk
                        </label>
                        <div className="grid grid-cols-3 gap-1 p-1 bg-[#181613] rounded-lg">
                          {(['easy', 'medium', 'hard'] as Difficulty[]).map(
                            (d) => (
                              <button
                                key={d}
                                type="button"
                                onClick={() =>
                                  setSettings((s) => ({ ...s, difficulty: d }))
                                }
                                className={`py-1.5 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                                  settings.difficulty === d
                                    ? 'bg-[#2E2922] text-[#F5EFE3]'
                                    : 'text-[#9F9586] hover:text-[#EFE9DE]'
                                }`}
                              >
                                {DIFFICULTY_LABELS[d]}
                              </button>
                            )
                          )}
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-[#C8BEAE]">
                          Taş Renginiz
                        </label>
                        <div className="grid grid-cols-3 gap-1 p-1 bg-[#181613] rounded-lg">
                          {(
                            [
                              { id: 'w', label: 'Beyaz' },
                              { id: 'random', label: 'Rastgele' },
                              { id: 'b', label: 'Siyah' },
                            ] as { id: SideChoice; label: string }[]
                          ).map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() =>
                                setSettings((s) => ({
                                  ...s,
                                  sideChoice: opt.id,
                                }))
                              }
                              className={`py-1.5 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                                settings.sideChoice === opt.id
                                  ? 'bg-[#2E2922] text-[#F5EFE3]'
                                  : 'text-[#9F9586] hover:text-[#EFE9DE]'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </>
                  ) : (
                    /* Local 2-player options */
                    <div className="space-y-2.5">
                      <button
                        type="button"
                        onClick={() =>
                          setSettings((s) => ({ ...s, autoFlip: !s.autoFlip }))
                        }
                        className="w-full flex items-center justify-between px-3 py-2 rounded-lg bg-[#181613] border border-[#302B24] text-xs transition-colors"
                      >
                        <span className="text-[#CFC6B8]">
                          Her hamlede tahtayı çevir
                        </span>
                        <span
                          className={`font-semibold ${
                            settings.autoFlip
                              ? 'text-[#C99B42]'
                              : 'text-[#857C6E]'
                          }`}
                        >
                          {settings.autoFlip ? 'Açık' : 'Kapalı'}
                        </span>
                      </button>
                    </div>
                  )}

                  {/* Time control with increments */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-[#C8BEAE]">
                      Süre Kontrolü
                    </label>
                    <div className="grid grid-cols-5 gap-1 p-1 bg-[#181613] rounded-lg">
                      {TIME_OPTIONS.map((opt) => (
                        <button
                          key={opt.label}
                          type="button"
                          onClick={() => {
                            setSettings((s) => ({
                              ...s,
                              timeControlSeconds: opt.seconds,
                              incrementSeconds: opt.increment,
                            }));
                            setClocks({ w: opt.seconds, b: opt.seconds });
                          }}
                          className={`py-1.5 px-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                            settings.timeControlSeconds === opt.seconds &&
                            settings.incrementSeconds === opt.increment
                              ? 'bg-[#2E2922] text-[#F5EFE3]'
                              : 'text-[#9F9586] hover:text-[#EFE9DE]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Board Theme */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-[#C8BEAE]">
                      Tahta Teması
                    </label>
                    <div className="grid grid-cols-5 gap-1.5">
                      {(['walnut', 'emerald', 'slate', 'oak', 'ocean'] as BoardTheme[]).map(
                        (themeKey) => {
                          const t = BOARD_THEMES[themeKey];
                          const active = settings.theme === themeKey;
                          return (
                            <button
                              key={themeKey}
                              type="button"
                              onClick={() =>
                                setSettings((s) => ({ ...s, theme: themeKey }))
                              }
                              title={t.label}
                              className={`flex flex-col items-center gap-1 py-1.5 px-1 rounded-lg border text-[10px] font-medium transition-all ${
                                active
                                  ? 'bg-[#2E2922] border-[#C99B42] text-[#F5EFE3]'
                                  : 'bg-[#1A1814] border-[#302B24] text-[#9F9586] hover:text-[#EFE9DE]'
                              }`}
                            >
                              <span
                                className="w-5 h-5 rounded-[3px] grid grid-cols-2 grid-rows-2 overflow-hidden shrink-0 border border-black/30"
                                aria-hidden="true"
                              >
                                <span style={{ backgroundColor: t.light }} />
                                <span style={{ backgroundColor: t.dark }} />
                                <span style={{ backgroundColor: t.dark }} />
                                <span style={{ backgroundColor: t.light }} />
                              </span>
                              <span className="truncate max-w-full">{t.label}</span>
                            </button>
                          );
                        }
                      )}
                    </div>
                  </div>

                  {/* Piece Style Collection */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-[#C8BEAE]">
                      Taş Stili
                    </label>
                    <div className="grid grid-cols-4 gap-1.5">
                      {(['classic', 'carved', 'modern', 'contrast'] as PieceStyle[]).map(
                        (styleKey) => {
                          const meta = PIECE_STYLE_META[styleKey];
                          const active = settings.pieceStyle === styleKey;
                          return (
                            <button
                              key={styleKey}
                              type="button"
                              onClick={() => {
                                setSettings((s) => ({ ...s, pieceStyle: styleKey }));
                                playChessSound('select', settings.muted, settings.volume);
                              }}
                              title={meta.desc}
                              className={`flex flex-col items-center gap-0.5 py-1.5 px-1 rounded-lg border text-[10px] font-medium transition-all active:scale-[0.96] ${
                                active
                                  ? 'bg-[#2E2922] border-[#C99B42] text-[#F5EFE3]'
                                  : 'bg-[#1A1814] border-[#302B24] text-[#9F9586] hover:text-[#EFE9DE]'
                              }`}
                            >
                              <div className="flex items-center -space-x-2 h-6">
                                <ChessPiece type="n" color="w" pieceStyle={styleKey} className="w-6 h-6" />
                                <ChessPiece type="k" color="b" pieceStyle={styleKey} className="w-6 h-6" />
                              </div>
                              <span className="truncate max-w-full">
                                {styleKey === 'carved' ? 'Oyma' : meta.label}
                              </span>
                            </button>
                          );
                        }
                      )}
                    </div>
                  </div>

                  {/* Sound Pack Collection */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-[#C8BEAE]">
                      Ses Paketi
                    </label>
                    <div className="grid grid-cols-4 gap-1 p-1 bg-[#181613] rounded-lg">
                      {(['wood', 'arcade', 'minimal', 'crystal'] as SoundPack[]).map(
                        (packKey) => {
                          const active = settings.soundPack === packKey;
                          return (
                            <button
                              key={packKey}
                              type="button"
                              onClick={() => {
                                setActiveSoundPack(packKey);
                                setSettings((s) => ({ ...s, soundPack: packKey, muted: false }));
                                playChessSound('capture', false, Math.max(0.45, settings.volume), 'n');
                              }}
                              className={`py-1.5 px-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                                active
                                  ? 'bg-[#2E2922] text-[#F0C66B]'
                                  : 'text-[#9F9586] hover:text-[#EFE9DE]'
                              }`}
                            >
                              {SOUND_PACK_META[packKey].label}
                            </button>
                          );
                        }
                      )}
                    </div>
                  </div>

                  {/* Sound volume & Eval bar toggle */}
                  <div className="space-y-2 pt-0.5">
                    <div className="flex items-center justify-between gap-3">
                      <label
                        htmlFor="sound-vol"
                        className="text-xs font-medium text-[#C8BEAE] whitespace-nowrap"
                      >
                        Ses Seviyesi
                      </label>
                      <input
                        id="sound-vol"
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={settings.muted ? 0 : settings.volume}
                        onChange={(e) => {
                          const val = parseFloat(e.target.value);
                          setSettings((s) => ({
                            ...s,
                            volume: val,
                            muted: val === 0,
                          }));
                        }}
                        onMouseUp={(e) => {
                          const val = parseFloat(
                            (e.target as HTMLInputElement).value
                          );
                          if (val > 0) playChessSound('move', false, val);
                        }}
                        onTouchEnd={(e) => {
                          const val = parseFloat(
                            (e.target as HTMLInputElement).value
                          );
                          if (val > 0) playChessSound('move', false, val);
                        }}
                        className="w-32 accent-[#C99B42] cursor-pointer"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        setSettings((s) => ({
                          ...s,
                          showEvalBar: !s.showEvalBar,
                        }))
                      }
                      className="w-full flex items-center justify-between px-3 py-1.5 rounded-lg bg-[#181613] border border-[#302B24] text-xs transition-colors"
                    >
                      <span className="text-[#CFC6B8]">
                        Konum değerlendirme çubuğu
                      </span>
                      <span
                        className={`font-semibold ${
                          settings.showEvalBar
                            ? 'text-[#C99B42]'
                            : 'text-[#857C6E]'
                        }`}
                      >
                        {settings.showEvalBar ? 'Açık' : 'Kapalı'}
                      </span>
                    </button>
                  </div>
                </div>

                <div className="space-y-2.5 pt-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => startGame()}
                    className="w-full py-2.5 px-5 rounded-lg bg-[#C99B42] hover:bg-[#D7AA52] text-[#1A1612] text-sm font-semibold transition-colors whitespace-nowrap"
                  >
                    {settings.mode === 'local'
                      ? '2 Kişilik Başlat'
                      : 'Oyunu Başlat'}
                  </button>

                  <div className="pt-2 border-t border-[#302B24] flex items-center justify-center gap-2 text-xs text-[#9E9484] tabular-nums">
                    <span>Galibiyet {stats.wins}</span>
                    <span aria-hidden="true">·</span>
                    <span>Beraberlik {stats.draws}</span>
                    <span aria-hidden="true">·</span>
                    <span>Mağlubiyet {stats.losses}</span>
                  </div>
                </div>
              </div>
            ) : (
              /* Active Game Side Panel */
              <div className="flex flex-col h-full min-h-0 justify-between gap-3">
                <div className="space-y-2.5 min-h-0 flex-1 flex flex-col">
                  {/* Status Header */}
                  <div
                    className={`pb-2.5 border-b shrink-0 transition-colors ${
                      gameState.inCheck && gameState.status === 'playing'
                        ? 'animate-check-status'
                        : 'border-[#302B24]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs text-[#9E9484] mb-0.5">
                      <span>
                        {settings.mode === 'ai'
                          ? `Bilgisayara Karşı · ${DIFFICULTY_LABELS[settings.difficulty]}`
                          : 'İki Kişilik Oyun'}
                      </span>
                      {settings.showEvalBar && (
                        <span className="font-mono tabular-nums text-[#C8BEAE]">
                          {Math.abs(evaluation) >= 50
                            ? evaluation > 0
                              ? '+M'
                              : '-M'
                            : `${evaluation >= 0 ? '+' : ''}${evaluation.toFixed(1)}`}
                        </span>
                      )}
                    </div>
                    <h2
                      className={`text-base font-semibold leading-snug ${
                        gameState.inCheck && gameState.status === 'playing'
                          ? 'text-[#F09A92]'
                          : 'text-[#F5EFE3]'
                      }`}
                    >
                      {statusSummary}
                    </h2>
                    {activeOpening && (
                      <div
                        key={activeOpening.name}
                        className={`animate-opening-pop mt-1 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-semibold border max-w-full ${
                          activeOpening.isGambit || activeOpening.isTrap
                            ? 'bg-[#8E6BC9]/18 border-[#8E6BC9]/60 text-[#D4C0FA] shadow-[0_0_14px_rgba(142,107,201,0.22)]'
                            : 'bg-[#9C7E5C]/18 border-[#9C7E5C]/50 text-[#DEC3A1]'
                        }`}
                      >
                        <span className="shrink-0">
                          {activeOpening.isGambit || activeOpening.isTrap
                            ? '⚔'
                            : '📖'}
                        </span>
                        <span className="truncate">{activeOpening.name}</span>
                      </div>
                    )}
                    {isReviewing && (
                      <button
                        type="button"
                        onClick={() => {
                          stopPunishReplay();
                          setViewIndex(null);
                        }}
                        className="mt-1 text-xs font-medium text-[#C99B42] hover:underline"
                      >
                        Canlı konuma dön
                      </button>
                    )}

                    {/* Draw offer inline prompt for 2-player mode */}
                    {drawOfferedBy !== null &&
                      gameState.status === 'playing' && (
                        <div className="mt-2 p-2.5 rounded-lg bg-[#2A241B] border border-[#C99B42]/50 space-y-2">
                          <p className="text-xs text-[#F5EFE3]">
                            {getPlayerLabel(drawOfferedBy)} beraberlik teklif
                            etti.
                          </p>
                          <div className="grid grid-cols-2 gap-1.5">
                            <button
                              type="button"
                              onClick={handleAcceptDraw}
                              className="py-1.5 rounded bg-[#C99B42] text-[#1A1612] text-xs font-semibold hover:bg-[#D7AA52] transition-colors"
                            >
                              Kabul Et
                            </button>
                            <button
                              type="button"
                              onClick={() => setDrawOfferedBy(null)}
                              className="py-1.5 rounded bg-[#181613] text-[#CFC6B8] text-xs font-medium hover:bg-[#332E27] transition-colors"
                            >
                              Reddet
                            </button>
                          </div>
                        </div>
                      )}
                  </div>

                  {/* Chess.com-style Coach feedback card (always enabled) */}
                  {!isOnlineMatch && (
                    <CoachCard
                      analysis={activeCoachAnalysis}
                      allAnalyses={moveAnalyses}
                      analyzing={coachAnalyzing}
                      isShowingBestArrow={coachArrow !== null}
                      punishState={
                        punishReplay
                          ? {
                              moves: punishReplay.result.moves,
                              stepIdx: punishReplay.stepIdx,
                              done: punishReplay.done,
                            }
                          : null
                      }
                      onShowPunish={
                        activeCoachAnalysis
                          ? () => startPunishReplay(activeCoachAnalysis.ply)
                          : undefined
                      }
                      onReplayPunish={
                        punishReplay
                          ? () =>
                              schedulePunishStep(
                                punishReplay.result,
                                punishReplay.sourcePly,
                                0
                              )
                          : undefined
                      }
                      onStopPunish={stopPunishReplay}
                      onShowBestMove={(bestMove) => {
                        if (!activeCoachAnalysis) return;
                        stopPunishReplay();
                        setCoachArrow({ from: bestMove.from, to: bestMove.to });
                        setViewIndex(Math.max(0, activeCoachAnalysis.ply - 1));
                      }}
                      canRetry={
                        gameState.status === 'playing' &&
                        activeMoveIndex === gameState.history.length &&
                        activeCoachAnalysis !== null &&
                        (settings.mode === 'local' ||
                          activeCoachAnalysis.color === playerColor)
                      }
                      onRetryMove={() => {
                        stopPunishReplay();
                        setCoachArrow(null);
                        handleUndo();
                      }}
                    />
                  )}

                  {/* Move List — internally scrollable */}
                  <div
                    ref={movesListRef}
                    className="flex-1 min-h-[120px] overflow-y-auto moves-scroll pr-1"
                  >
                    {moveRows.length === 0 ? (
                      <div className="h-full flex items-center justify-center text-sm text-[#857C6E] py-6">
                        Hamle yapmak için bir taş seçin.
                      </div>
                    ) : (
                      <div className="space-y-0.5 font-mono text-sm tabular-nums">
                        {moveRows.map((row, idx) => (
                          <div
                            key={row.num}
                            className={`grid grid-cols-[32px_1fr_1fr] items-center gap-1 ${
                              idx === moveRows.length - 1 ? 'animate-move-row-in' : ''
                            }`}
                          >
                            <span className="text-xs text-[#857C6E] pl-1">
                              {row.num}.
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                stopPunishReplay();
                                setCoachArrow(null);
                                setViewIndex(
                                  row.whiteIdx === gameState.history.length
                                    ? null
                                    : row.whiteIdx
                                );
                              }}
                              className={`flex items-center justify-between gap-1 text-left px-2 py-1 rounded transition-colors ${
                                activeMoveIndex === row.whiteIdx
                                  ? 'bg-[#3A3226] text-[#F5EFE3] font-semibold'
                                  : 'text-[#CFC6B8] hover:bg-[#2A251F]'
                              }`}
                            >
                              <span>{row.white}</span>
                              {moveAnalyses[row.whiteIdx] &&
                                (() => {
                                  const m =
                                    CLASSIFICATION_META[
                                      moveAnalyses[row.whiteIdx].classification
                                    ];
                                  return (
                                    <span
                                      className="text-[10px] font-bold px-1 rounded leading-tight shrink-0"
                                      style={{
                                        backgroundColor: `${m.bg}28`,
                                        color: m.textColor,
                                      }}
                                      title={m.label}
                                    >
                                      {m.symbol}
                                    </span>
                                  );
                                })()}
                            </button>
                            {row.black ? (
                              <button
                                type="button"
                                onClick={() => {
                                  stopPunishReplay();
                                  setCoachArrow(null);
                                  setViewIndex(
                                    row.blackIdx === gameState.history.length
                                      ? null
                                      : (row.blackIdx ?? null)
                                  );
                                }}
                                className={`flex items-center justify-between gap-1 text-left px-2 py-1 rounded transition-colors ${
                                  activeMoveIndex === row.blackIdx
                                    ? 'bg-[#3A3226] text-[#F5EFE3] font-semibold'
                                    : 'text-[#CFC6B8] hover:bg-[#2A251F]'
                                }`}
                              >
                                <span>{row.black}</span>
                                {row.blackIdx &&
                                  moveAnalyses[row.blackIdx] &&
                                  (() => {
                                    const m =
                                      CLASSIFICATION_META[
                                        moveAnalyses[row.blackIdx!]
                                          .classification
                                      ];
                                    return (
                                      <span
                                        className="text-[10px] font-bold px-1 rounded leading-tight shrink-0"
                                        style={{
                                          backgroundColor: `${m.bg}28`,
                                          color: m.textColor,
                                        }}
                                        title={m.label}
                                      >
                                        {m.symbol}
                                      </span>
                                    );
                                  })()}
                              </button>
                            ) : (
                              <span />
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* History Stepper */}
                  {gameState.history.length > 0 && (
                    <div className="grid grid-cols-4 gap-1 pt-2 border-t border-[#302B24] shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          stopPunishReplay();
                          setViewIndex(0);
                        }}
                        disabled={activeMoveIndex === 0}
                        aria-label="Başlangıca git"
                        className="flex items-center justify-center py-1.5 rounded-md bg-[#1A1814] hover:bg-[#2C2721] disabled:opacity-35 text-[#CFC6B8] transition-colors"
                      >
                        <ChevronsLeft className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          stopPunishReplay();
                          setViewIndex(Math.max(0, activeMoveIndex - 1));
                        }}
                        disabled={activeMoveIndex === 0}
                        aria-label="Önceki hamle"
                        className="flex items-center justify-center py-1.5 rounded-md bg-[#1A1814] hover:bg-[#2C2721] disabled:opacity-35 text-[#CFC6B8] transition-colors"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          stopPunishReplay();
                          const next = activeMoveIndex + 1;
                          setViewIndex(
                            next >= gameState.history.length ? null : next
                          );
                        }}
                        disabled={viewIndex === null}
                        aria-label="Sonraki hamle"
                        className="flex items-center justify-center py-1.5 rounded-md bg-[#1A1814] hover:bg-[#2C2721] disabled:opacity-35 text-[#CFC6B8] transition-colors"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          stopPunishReplay();
                          setViewIndex(null);
                        }}
                        disabled={viewIndex === null}
                        aria-label="Son hamleye git"
                        className="flex items-center justify-center py-1.5 rounded-md bg-[#1A1814] hover:bg-[#2C2721] disabled:opacity-35 text-[#CFC6B8] transition-colors"
                      >
                        <ChevronsRight className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>

                {/* Action Buttons */}
                <div className="space-y-2.5 pt-2.5 border-t border-[#302B24] shrink-0">
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={handleUndo}
                      disabled={gameState.history.length === 0}
                      className="flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-md bg-[#2A251F] hover:bg-[#352F27] disabled:opacity-35 text-xs font-medium text-[#EFE9DE] border border-[#3B342B] transition-colors whitespace-nowrap"
                    >
                      <Undo2 className="w-3.5 h-3.5" />
                      Geri Al
                    </button>

                    <button
                      type="button"
                      onClick={handleHint}
                      disabled={!isHumanTurn}
                      className="flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-md bg-[#2A251F] hover:bg-[#352F27] disabled:opacity-35 text-xs font-medium text-[#EFE9DE] border border-[#3B342B] transition-colors whitespace-nowrap"
                    >
                      <Lightbulb className="w-3.5 h-3.5" />
                      İpucu
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setFlipped((v) => !v);
                        playChessSound(
                          'select',
                          settings.muted,
                          settings.volume
                        );
                      }}
                      className="flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-md bg-[#2A251F] hover:bg-[#352F27] text-xs font-medium text-[#EFE9DE] border border-[#3B342B] transition-colors whitespace-nowrap"
                    >
                      <Repeat2 className="w-3.5 h-3.5" />
                      Tahtayı Çevir
                    </button>

                    {gameState.status === 'playing' ? (
                      <button
                        type="button"
                        onClick={handleResign}
                        className="flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-md bg-[#2A251F] hover:bg-[#3E2422] text-xs font-medium text-[#E5B0AA] border border-[#3B342B] hover:border-[#6D3B37] transition-colors whitespace-nowrap"
                      >
                        <Flag className="w-3.5 h-3.5" />
                        Terk Et
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => startGame()}
                        className="flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-md bg-[#C99B42] hover:bg-[#D7AA52] text-xs font-semibold text-[#1A1612] transition-colors whitespace-nowrap"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Tekrar Oyna
                      </button>
                    )}
                  </div>

                  {gameState.status !== 'playing' && (
                    <button
                      type="button"
                      onClick={handleReturnToSetup}
                      className="w-full flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-md bg-[#1A1814] hover:bg-[#2C2721] text-xs font-medium text-[#EFE9DE] border border-[#302B24] transition-colors whitespace-nowrap"
                    >
                      <Home className="w-3.5 h-3.5" />
                      Menüye Dön
                    </button>
                  )}

                  {/* Draw offer (2-player) */}
                  {settings.mode === 'local' &&
                    gameState.status === 'playing' && (
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={handleOfferDraw}
                          disabled={drawOfferedBy !== null}
                          className="flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-md bg-[#1A1814] hover:bg-[#2C2721] disabled:opacity-40 text-xs font-medium text-[#CFC6B8] border border-[#302B24] transition-colors whitespace-nowrap"
                        >
                          <Handshake className="w-3.5 h-3.5" />
                          Berabere
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setSettings((s) => ({
                              ...s,
                              autoFlip: !s.autoFlip,
                            }))
                          }
                          className={`py-1.5 px-2 rounded-md border text-xs font-medium transition-colors whitespace-nowrap ${
                            settings.autoFlip
                              ? 'bg-[#2E2922] border-[#C99B42]/70 text-[#F5EFE3]'
                              : 'bg-[#1A1814] border-[#302B24] text-[#9F9586] hover:text-[#EFE9DE]'
                          }`}
                        >
                          Oto Çevir: {settings.autoFlip ? 'Açık' : 'Kapalı'}
                        </button>
                      </div>
                    )}

                  {/* Theme, Piece, Sound & PGN quick row */}
                  <div className="flex items-center justify-between gap-2 pt-0.5 flex-wrap">
                    <div className="flex items-center gap-1">
                      {(['walnut', 'emerald', 'slate', 'oak', 'ocean'] as BoardTheme[]).map(
                        (themeKey) => {
                          const t = BOARD_THEMES[themeKey];
                          const active = settings.theme === themeKey;
                          return (
                            <button
                              key={themeKey}
                              type="button"
                              onClick={() =>
                                setSettings((s) => ({ ...s, theme: themeKey }))
                              }
                              aria-label={`${t.label} tahta teması`}
                              title={t.label}
                              className={`w-5 h-5 rounded-[4px] grid grid-cols-2 grid-rows-2 overflow-hidden border transition-transform ${
                                active
                                  ? 'border-[#C99B42] scale-110'
                                  : 'border-[#3E372E] opacity-75 hover:opacity-100'
                              }`}
                            >
                              <span style={{ backgroundColor: t.light }} />
                              <span style={{ backgroundColor: t.dark }} />
                              <span style={{ backgroundColor: t.dark }} />
                              <span style={{ backgroundColor: t.light }} />
                            </button>
                          );
                        }
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          const order: PieceStyle[] = ['classic', 'carved', 'modern', 'contrast'];
                          const next = order[(order.indexOf(settings.pieceStyle) + 1) % order.length];
                          setSettings((s) => ({ ...s, pieceStyle: next }));
                          showToast(`Taş stili: ${PIECE_STYLE_META[next].label}`);
                        }}
                        className="ml-1 px-1.5 py-0.5 rounded bg-[#1A1814] hover:bg-[#2C2721] border border-[#352F27] text-[10px] font-medium text-[#CFC6B8] whitespace-nowrap"
                        title="Taş stilini değiştir"
                      >
                        {settings.pieceStyle === 'carved' ? 'Oyma' : PIECE_STYLE_META[settings.pieceStyle].label}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const order: SoundPack[] = ['wood', 'arcade', 'minimal', 'crystal'];
                          const next = order[(order.indexOf(settings.soundPack) + 1) % order.length];
                          setActiveSoundPack(next);
                          setSettings((s) => ({ ...s, soundPack: next, muted: false }));
                          playChessSound('move', false, Math.max(0.45, settings.volume), 'n');
                          showToast(`Ses: ${SOUND_PACK_META[next].label}`);
                        }}
                        className="px-1.5 py-0.5 rounded bg-[#1A1814] hover:bg-[#2C2721] border border-[#352F27] text-[10px] font-medium text-[#F0C66B] whitespace-nowrap"
                        title="Ses paketini değiştir"
                      >
                        ♪ {SOUND_PACK_META[settings.soundPack].label}
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={handleCopyPgn}
                      disabled={gameState.history.length === 0}
                      className="flex items-center gap-1 text-[11px] font-medium text-[#A89E8E] hover:text-[#EFE9DE] disabled:opacity-35 transition-colors whitespace-nowrap"
                    >
                      {copiedPgn ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-[#8FB988]" />
                          Kopyalandı
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          PGN
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </aside>
      </main>

      {/* Pawn Promotion Picker */}
      {pendingPromotion && (
        <PromotionModal
          color={activeBoardState.turn}
          pieceStyle={settings.pieceStyle}
          onSelect={handlePromotionSelect}
          onCancel={() => setPendingPromotion(null)}
        />
      )}

      {/* Game Over Summary */}
      {showGameOverModal && gameState.status !== 'playing' && (
        <GameOverModal
          gameState={gameState}
          stats={stats}
          pgn={pgn}
          moveAnalyses={!isOnlineMatch ? moveAnalyses : undefined}
          whiteLabel={whiteLabel}
          blackLabel={blackLabel}
          showStats={!isOnlineMatch && settings.mode === 'ai'}
          isTournamentMatch={isOnlineMatch}
          onPlayAgain={() => startGame()}
          onReturnToRoom={handleReturnToRoom}
          onReturnToMenu={handleReturnToSetup}
          onClose={() => setShowGameOverModal(false)}
        />
      )}

      {/* Subtle bottom-left credit (5 quick taps open hidden Çalışma mode) */}
      <button
        type="button"
        onClick={handleCreditTap}
        className="fixed bottom-1 left-2 z-20 px-1 py-1 select-none text-[10px] tracking-wide text-[#7D7364]/75 cursor-default focus:outline-none"
      >
        made by cinar
      </button>
    </div>
  );
}
