import {
  Check,
  Copy,
  Eye,
  Handshake,
  Home,
  RotateCcw,
  Trophy,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { CLASSIFICATION_META, computeAccuracy } from '../chess/coach';
import {
  GameState,
  GameStats,
  MoveAnalysis,
  MoveClassification,
} from '../chess/types';

const SUMMARY_KEYS: MoveClassification[] = [
  'brilliant',
  'great',
  'gambit',
  'mistake',
  'blunder',
];

const CONFETTI_PIECES = Array.from({ length: 38 }, (_, i) => {
  const colors = ['#C99B42', '#F5EFE3', '#81B64C', '#3EDAD3', '#E8C468', '#FDE68A'];
  const shape = i % 6 === 0 ? 'star' : i % 4 === 0 ? 'dot' : 'ribbon';
  return {
    id: i,
    shape,
    left: `${(i * 2.65 + (i % 5) * 1.9) % 98}%`,
    color: colors[i % colors.length],
    width: shape === 'star' ? 12 : shape === 'dot' ? 7 : i % 2 === 0 ? 8 : 5,
    height: shape === 'star' ? 12 : shape === 'dot' ? 7 : i % 3 === 0 ? 15 : 10,
    delay: `${(i % 9) * 0.11}s`,
    dur: `${2.4 + (i % 6) * 0.3}s`,
    drift: `${(i % 2 === 0 ? 1 : -1) * (16 + (i % 5) * 14)}px`,
    spin: `${(i % 2 === 0 ? 1 : -1) * (380 + (i % 4) * 165)}deg`,
  };
});

interface GameOverModalProps {
  gameState: GameState;
  stats: GameStats;
  pgn: string;
  moveAnalyses?: Record<number, MoveAnalysis>;
  whiteLabel?: string;
  blackLabel?: string;
  showStats?: boolean;
  isTournamentMatch?: boolean;
  onPlayAgain?: () => void;
  onReturnToRoom?: () => void;
  onReturnToMenu: () => void;
  onClose: () => void;
}

export function getOutcomeCopy(
  gameState: GameState,
  whiteLabel = 'Beyaz',
  blackLabel = 'Siyah'
): {
  title: string;
  subtitle: string;
} {
  const winnerLabel = gameState.winner === 'w' ? whiteLabel : blackLabel;

  switch (gameState.status) {
    case 'checkmate':
      return {
        title: `${winnerLabel} Kazandı`,
        subtitle: 'Şah mat ile oyun sona erdi.',
      };
    case 'resigned':
      return {
        title: `${winnerLabel} Kazandı`,
        subtitle: 'Rakip oyunu terk etti.',
      };
    case 'timeout':
      return {
        title: `${winnerLabel} Kazandı`,
        subtitle: 'Rakibin süresi doldu.',
      };
    case 'draw_agreement':
      return {
        title: 'Berabere',
        subtitle: 'Oyuncular beraberlikte anlaştı.',
      };
    case 'stalemate':
      return {
        title: 'Berabere',
        subtitle: 'Pat — geçerli hamle kalmadı.',
      };
    case 'draw_repetition':
      return {
        title: 'Berabere',
        subtitle: 'Üç kez aynı konum tekrarlandı.',
      };
    case 'draw_fifty':
      return {
        title: 'Berabere',
        subtitle: '50 hamle kuralı uygulandı.',
      };
    case 'draw_insufficient':
      return {
        title: 'Berabere',
        subtitle: 'Yetersiz materyal nedeniyle oyun bitti.',
      };
    default:
      return { title: 'Oyun Bitti', subtitle: '' };
  }
}

export function GameOverModal({
  gameState,
  stats,
  pgn,
  moveAnalyses,
  whiteLabel = 'Beyaz',
  blackLabel = 'Siyah',
  showStats = true,
  isTournamentMatch = false,
  onPlayAgain,
  onReturnToRoom,
  onReturnToMenu,
  onClose,
}: GameOverModalProps) {
  const [copied, setCopied] = useState(false);
  const { title, subtitle } = getOutcomeCopy(gameState, whiteLabel, blackLabel);
  const totalMoves = Math.ceil(gameState.history.length / 2);

  const summaryData = useMemo(() => {
    if (!moveAnalyses || Object.keys(moveAnalyses).length === 0) return null;
    const whiteAcc = computeAccuracy(moveAnalyses, 'w');
    const blackAcc = computeAccuracy(moveAnalyses, 'b');
    const counts = {
      w: {} as Partial<Record<MoveClassification, number>>,
      b: {} as Partial<Record<MoveClassification, number>>,
    };
    for (const a of Object.values(moveAnalyses)) {
      counts[a.color][a.classification] =
        (counts[a.color][a.classification] ?? 0) + 1;
    }
    const visibleKeys = SUMMARY_KEYS.filter(
      (k) => (counts.w[k] ?? 0) > 0 || (counts.b[k] ?? 0) > 0
    );
    return { whiteAcc, blackAcc, counts, visibleKeys };
  }, [moveAnalyses]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(pgn);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures in restricted frames
    }
  };

  const isWin = gameState.winner !== null;
  const isCheckmate = gameState.status === 'checkmate';
  const showConfetti = isWin && (isCheckmate || gameState.status === 'timeout' || gameState.status === 'resigned');

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/76 p-4 overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label="Oyun sonucu"
    >
      {/* Pure-CSS celebratory confetti burst for wins */}
      {showConfetti && (
        <div
          className="pointer-events-none fixed inset-0 overflow-hidden z-0"
          aria-hidden="true"
        >
          {CONFETTI_PIECES.map((c) =>
            c.shape === 'star' ? (
              <svg
                key={c.id}
                viewBox="0 0 24 24"
                className="absolute top-0 animate-confetti-fall"
                style={
                  {
                    left: c.left,
                    width: c.width,
                    height: c.height,
                    '--delay': c.delay,
                    '--dur': c.dur,
                    '--drift': c.drift,
                    '--spin': c.spin,
                  } as React.CSSProperties
                }
              >
                <path
                  d="M12 1 L14.8 9.2 L23 12 L14.8 14.8 L12 23 L9.2 14.8 L1 12 L9.2 9.2 Z"
                  fill={c.color}
                />
              </svg>
            ) : (
              <span
                key={c.id}
                className={`absolute top-0 animate-confetti-fall ${
                  c.shape === 'dot' ? 'rounded-full' : 'rounded-[2px]'
                }`}
                style={
                  {
                    left: c.left,
                    width: c.width,
                    height: c.height,
                    backgroundColor: c.color,
                    '--delay': c.delay,
                    '--dur': c.dur,
                    '--drift': c.drift,
                    '--spin': c.spin,
                  } as React.CSSProperties
                }
              />
            )
          )}
        </div>
      )}

      <div className="relative z-10 animate-modal-in bg-[#24201B] border border-[#463D32] rounded-xl p-6 sm:p-7 shadow-[0_24px_64px_rgba(0,0,0,0.65)] max-w-md w-full overflow-hidden">
        <div className="text-center">
          <div className="relative flex justify-center mb-3">
            {isWin ? (
              <>
                <svg
                  viewBox="0 0 100 100"
                  className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-28 h-28 animate-victory-rays"
                  aria-hidden="true"
                >
                  {Array.from({ length: 12 }, (_, i) => (
                    <polygon
                      key={i}
                      points="50,50 45,4 55,4"
                      fill="rgba(250, 204, 21, 0.16)"
                      transform={`rotate(${i * 30} 50 50)`}
                    />
                  ))}
                </svg>
                <div className="relative w-14 h-14 rounded-full bg-[#C99B42]/20 border border-[#C99B42]/65 flex items-center justify-center animate-trophy-glow">
                  <Trophy className="w-7 h-7 text-[#F0C66B]" />
                </div>
              </>
            ) : (
              <div className="w-14 h-14 rounded-full bg-[#312B24] border border-[#4D4439] flex items-center justify-center">
                <Handshake className="w-7 h-7 text-[#CFC6B8]" />
              </div>
            )}
          </div>
          <p className="text-xs text-[#A89E8E] mb-1.5">
            {isTournamentMatch ? 'Turnuva Maçı' : 'Oyun Sonucu'} · {totalMoves} hamle
          </p>
          <h2
            className="text-3xl font-semibold text-[#F3EDE2] tracking-tight"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            {title}
          </h2>
          <p className="text-sm text-[#BEB4A4] mt-2">{subtitle}</p>
        </div>

        {summaryData && (summaryData.whiteAcc !== null || summaryData.blackAcc !== null) && (
          <div className="mt-4 pt-3.5 border-t border-[#363028] space-y-2.5">
            <div className="grid grid-cols-2 gap-3 text-center">
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
                  <span className="text-[#EFE9DE] font-semibold">Beyaz</span>
                  <span className="text-[#F5EFE3] font-bold">
                    %{summaryData.whiteAcc ?? '—'}
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-[#181613] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#EFE9DC] animate-bar-grow"
                    style={{ width: `${summaryData.whiteAcc ?? 0}%` }}
                  />
                </div>
              </div>
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
                  <span className="text-[#A89E8E] font-semibold">Siyah</span>
                  <span className="text-[#EFE9DE] font-bold">
                    %{summaryData.blackAcc ?? '—'}
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-[#181613] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#C99B42] animate-bar-grow"
                    style={{ width: `${summaryData.blackAcc ?? 0}%` }}
                  />
                </div>
              </div>
            </div>

            {summaryData.visibleKeys.length > 0 && (
              <div className="flex flex-wrap items-center justify-center gap-1.5 pt-0.5">
                {summaryData.visibleKeys.map((k, idx) => {
                  const meta = CLASSIFICATION_META[k];
                  const wc = summaryData.counts.w[k] ?? 0;
                  const bc = summaryData.counts.b[k] ?? 0;
                  return (
                    <span
                      key={k}
                      title={meta.label}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold border animate-promo-card"
                      style={
                        {
                          backgroundColor: `${meta.bg}1F`,
                          borderColor: `${meta.bg}66`,
                          color: meta.textColor,
                          '--delay': `${0.22 + idx * 0.06}s`,
                        } as React.CSSProperties
                      }
                    >
                      <span
                        className="w-3.5 h-3.5 rounded-full flex items-center justify-center text-[8px] font-extrabold"
                        style={{ backgroundColor: meta.bg, color: meta.fg }}
                      >
                        {meta.symbol}
                      </span>
                      <span className="tabular-nums text-[#EFE9DE]">
                        {wc}
                        <span className="text-[#7D7364] mx-0.5">/</span>
                        {bc}
                      </span>
                    </span>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {showStats && (
          <div className="mt-4 pt-3.5 border-t border-[#363028] grid grid-cols-3 gap-4 text-center">
            <div>
              <div className="text-2xl font-semibold text-[#EFE9DE] tabular-nums">
                {stats.wins}
              </div>
              <div className="text-xs text-[#A89E8E] mt-0.5">Galibiyet</div>
            </div>
            <div>
              <div className="text-2xl font-semibold text-[#EFE9DE] tabular-nums">
                {stats.draws}
              </div>
              <div className="text-xs text-[#A89E8E] mt-0.5">Beraberlik</div>
            </div>
            <div>
              <div className="text-2xl font-semibold text-[#EFE9DE] tabular-nums">
                {stats.losses}
              </div>
              <div className="text-xs text-[#A89E8E] mt-0.5">Mağlubiyet</div>
            </div>
          </div>
        )}

        <div className="mt-6 flex flex-col gap-2.5">
          {isTournamentMatch && onReturnToRoom ? (
            <button
              type="button"
              onClick={onReturnToRoom}
              className="btn-cta-sheen w-full flex items-center justify-center gap-2 py-2.5 px-5 rounded-lg bg-[#C99B42] hover:bg-[#D7AA52] active:scale-[0.98] text-[#1A1612] text-sm font-semibold transition-all whitespace-nowrap"
            >
              <Trophy className="w-4 h-4" />
              Odaya Dön
            </button>
          ) : (
            onPlayAgain && (
              <button
                type="button"
                onClick={onPlayAgain}
                className="btn-cta-sheen w-full flex items-center justify-center gap-2 py-2.5 px-5 rounded-lg bg-[#C99B42] hover:bg-[#D7AA52] active:scale-[0.98] text-[#1A1612] text-sm font-semibold transition-all whitespace-nowrap"
              >
                <RotateCcw className="w-4 h-4" />
                Tekrar Oyna
              </button>
            )
          )}

          <button
            type="button"
            onClick={onReturnToMenu}
            className="w-full flex items-center justify-center gap-2 py-2 px-4 rounded-lg bg-[#2F2A23] hover:bg-[#3A342B] active:scale-[0.98] text-[#EFE9DE] text-sm font-medium border border-[#40392F] transition-all whitespace-nowrap"
          >
            <Home className="w-4 h-4" />
            Menüye Dön
          </button>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="flex items-center justify-center gap-2 py-2 px-4 rounded-lg bg-[#26221D] hover:bg-[#322D26] active:scale-[0.98] text-[#D8CFC0] text-xs font-medium border border-[#3B342B] transition-all whitespace-nowrap"
            >
              <Eye className="w-3.5 h-3.5" />
              Tahtayı İncele
            </button>

            <button
              type="button"
              onClick={handleCopy}
              className="flex items-center justify-center gap-2 py-2 px-4 rounded-lg bg-[#26221D] hover:bg-[#322D26] active:scale-[0.98] text-[#D8CFC0] text-xs font-medium border border-[#3B342B] transition-all whitespace-nowrap"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#8FB988]" />
                  Kopyalandı
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  PGN Kopyala
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
