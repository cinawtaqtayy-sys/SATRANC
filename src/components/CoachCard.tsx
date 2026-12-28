import { Eye, GraduationCap, Play, RotateCcw, Undo2, X } from 'lucide-react';
import { CLASSIFICATION_META, computeAccuracy } from '../chess/coach';
import { MoveAnalysis, MoveRecord } from '../chess/types';

export interface CoachPunishState {
  moves: MoveRecord[];
  stepIdx: number; // -1 = showing pre-move arrow, 0..moves.length-1 = applied move index
  done: boolean;
}

interface CoachCardProps {
  analysis: MoveAnalysis | null;
  allAnalyses: Record<number, MoveAnalysis>;
  analyzing: boolean;
  onShowBestMove?: (move: { from: { row: number; col: number }; to: { row: number; col: number } }) => void;
  onShowPunish?: () => void;
  onReplayPunish?: () => void;
  onStopPunish?: () => void;
  punishState?: CoachPunishState | null;
  onRetryMove?: () => void;
  canRetry?: boolean;
  isShowingBestArrow?: boolean;
}

export function CoachCard({
  analysis,
  allAnalyses,
  analyzing,
  onShowBestMove,
  onShowPunish,
  onReplayPunish,
  onStopPunish,
  punishState = null,
  onRetryMove,
  canRetry = false,
  isShowingBestArrow = false,
}: CoachCardProps) {
  const whiteAcc = computeAccuracy(allAnalyses, 'w');
  const blackAcc = computeAccuracy(allAnalyses, 'b');

  if (!analysis && !analyzing && !punishState) {
    return (
      <div className="p-2.5 rounded-lg bg-[#181613] border border-[#302B24] shrink-0 flex items-center gap-2.5">
        <div className="w-8 h-8 rounded-lg bg-[#26221D] border border-[#3B342B] flex items-center justify-center shrink-0">
          <GraduationCap className="w-4 h-4 text-[#C99B42]" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-[11px] font-semibold text-[#EFE9DE]">
            Satranç Eğitmeni
          </div>
          <p className="text-[11px] text-[#9E9484] leading-snug">
            Her hamlenizi değerlendirip hataları ve dâhiyane (!!) hamleleri gösterir.
          </p>
        </div>
      </div>
    );
  }

  const meta = analysis ? CLASSIFICATION_META[analysis.classification] : null;
  const isBrilliant = analysis?.classification === 'brilliant';
  const isGambit = analysis?.classification === 'gambit';
  const isBlunder = analysis?.classification === 'blunder';
  const isSevereError =
    analysis?.classification === 'blunder' ||
    analysis?.classification === 'mistake';

  const cardShadow = punishState
    ? '0 0 18px rgba(202, 52, 49, 0.28)'
    : isBrilliant
      ? '0 0 20px rgba(27, 172, 166, 0.24)'
      : isGambit
        ? '0 0 18px rgba(142, 107, 201, 0.22)'
        : isBlunder
          ? '0 0 16px rgba(202, 52, 49, 0.2)'
          : 'none';

  return (
    <div
      key={analysis ? `coach-${analysis.ply}` : 'coach-loading'}
      className={`animate-coach-in p-2.5 rounded-lg border shrink-0 space-y-2 transition-colors ${
        punishState
          ? 'bg-[#241413]'
          : isBrilliant
            ? 'bg-[#132221] animate-brilliant-shimmer'
            : isGambit
              ? 'bg-[#1D1824]'
              : isBlunder
                ? 'bg-[#211514]'
                : 'bg-[#181613]'
      }`}
      style={{
        borderColor: punishState
          ? '#CA3431CC'
          : meta
            ? `${meta.bg}99`
            : '#302B24',
        boxShadow: cardShadow,
      }}
    >
      {/* Active "Neden Kötüydü?" punishment line banner */}
      {punishState ? (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#F79D98]">
              Neden Kötüydü? {punishState.done ? '(Tamamlandı)' : 'Canlı Devam'}
            </span>
            <div className="flex items-center gap-1 shrink-0">
              {onReplayPunish && (
                <button
                  type="button"
                  onClick={onReplayPunish}
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#2E1A18] hover:bg-[#3B211E] border border-[#6D3B37] text-[10px] font-medium text-[#F5D2CF] transition-colors"
                  title="Tekrar oynat"
                >
                  <RotateCcw className="w-2.5 h-2.5" />
                  Tekrar
                </button>
              )}
              {onStopPunish && (
                <button
                  type="button"
                  onClick={onStopPunish}
                  className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#24201B] hover:bg-[#332E27] border border-[#3B342B] text-[10px] font-medium text-[#EFE9DE] transition-colors"
                >
                  <X className="w-2.5 h-2.5" />
                  Kapat
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1 font-mono text-[11px] tabular-nums">
            {punishState.moves.map((m, idx) => {
              const active = idx === punishState.stepIdx;
              const passed = idx < punishState.stepIdx || punishState.done;
              return (
                <span
                  key={`${m.san}-${idx}`}
                  className={`px-1.5 py-0.5 rounded border transition-all ${
                    active
                      ? 'bg-[#CA3431]/35 border-[#EF4444] text-[#FEE2E2] font-bold scale-[1.04]'
                      : passed
                        ? 'bg-[#2B1D1B] border-[#5D3734] text-[#E6BDB9]'
                        : 'bg-[#1A1513] border-[#332A26] text-[#8E8279]'
                  }`}
                >
                  {idx % 2 === 0 ? `${m.moveNumber}${m.piece.color === 'b' ? '...' : '.'} ` : ''}
                  {m.san}
                </span>
              );
            })}
          </div>

          <p className="text-[11px] text-[#E4C9C6] leading-snug">
            {punishState.moves[Math.max(0, punishState.stepIdx)]?.isCheckmate
              ? 'Bu devam yolu doğrudan şah mat ile bitiyor!'
              : punishState.moves[Math.max(0, punishState.stepIdx)]?.captured
                ? 'Rakip bu şekilde taş kazanarak büyük üstünlük kuruyor.'
                : 'Rakibin en sert cezalandırma dizisi tahtada canlı oynatılıyor.'}
          </p>
        </div>
      ) : (
        <>
          <div className="flex items-start gap-2.5">
            {meta ? (
              <div
                className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-extrabold shrink-0"
                style={{
                  backgroundColor: meta.bg,
                  color: meta.fg,
                  boxShadow: `0 2px 10px ${meta.bg}66`,
                }}
                title={meta.label}
              >
                {meta.symbol}
              </div>
            ) : (
              <div className="w-8 h-8 rounded-full bg-[#26221D] border border-[#3B342B] flex items-center justify-center shrink-0">
                <GraduationCap className="w-4 h-4 text-[#C99B42] animate-pulse" />
              </div>
            )}

            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span
                  className="text-xs font-bold leading-tight truncate"
                  style={{ color: meta ? meta.textColor : '#C8BEAE' }}
                >
                  {meta ? (
                    <>
                      {analysis?.san} · {meta.label}
                    </>
                  ) : (
                    'Eğitmen analiz ediyor...'
                  )}
                </span>
                {analysis && analysis.bestMove && meta?.isError && (
                  <span className="text-[10px] font-mono text-[#96BC4B] shrink-0">
                    En iyi: {analysis.bestMove.san}
                  </span>
                )}
              </div>

              {analysis && (
                <p className="text-[11px] text-[#CFC6B8] leading-snug mt-0.5">
                  {analysis.message}
                </p>
              )}
              {analysis?.openingName &&
                analysis.classification !== 'gambit' &&
                analysis.classification !== 'book' && (
                  <div className="mt-1 inline-flex items-center gap-1 text-[10px] text-[#D4B590] font-medium">
                    <span>📖</span>
                    <span>{analysis.openingName}</span>
                  </div>
                )}
            </div>
          </div>

          {/* Action buttons for inaccurate / mistake / blunder moves */}
          {analysis && meta?.isError && (analysis.bestMove || canRetry || isSevereError) && (
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              {isSevereError && onShowPunish && (
                <button
                  type="button"
                  onClick={onShowPunish}
                  className="flex-1 min-w-[116px] flex items-center justify-center gap-1 py-1 px-2 rounded bg-[#CA3431]/22 hover:bg-[#CA3431]/34 border border-[#CA3431]/65 text-[11px] font-semibold text-[#F9B4B1] transition-all active:scale-[0.97] whitespace-nowrap"
                >
                  <Play className="w-3 h-3 fill-current" />
                  Neden Kötüydü?
                </button>
              )}
              {analysis.bestMove && onShowBestMove && (
                <button
                  type="button"
                  onClick={() => onShowBestMove(analysis.bestMove!)}
                  className={`flex-1 flex items-center justify-center gap-1 py-1 px-2 rounded text-[11px] font-medium border transition-all active:scale-[0.97] whitespace-nowrap ${
                    isShowingBestArrow
                      ? 'bg-[#2C3A21] border-[#81B64C] text-[#BCE28E]'
                      : 'bg-[#24201B] hover:bg-[#2F2A23] border-[#3A332A] text-[#EFE9DE]'
                  }`}
                >
                  <Eye className="w-3 h-3 text-[#96BC4B]" />
                  Doğrusu
                </button>
              )}
              {canRetry && onRetryMove && (
                <button
                  type="button"
                  onClick={onRetryMove}
                  className="flex-1 flex items-center justify-center gap-1 py-1 px-2 rounded bg-[#C99B42]/18 hover:bg-[#C99B42]/28 border border-[#C99B42]/55 text-[11px] font-medium text-[#F2CF82] transition-all active:scale-[0.97] whitespace-nowrap"
                >
                  <Undo2 className="w-3 h-3" />
                  Geri Al
                </button>
              )}
            </div>
          )}
        </>
      )}

      {/* Compact live accuracy strip */}
      {(whiteAcc !== null || blackAcc !== null) && (
        <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[#2A251F] text-[10px] font-mono tabular-nums text-[#9E9484]">
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-[2px] bg-[#EFE9DE] inline-block" />
            Beyaz %{whiteAcc ?? '—'}
          </span>
          <span className="text-[#6E665A]">Doğruluk</span>
          <span className="flex items-center gap-1">
            %{blackAcc ?? '—'} Siyah
            <span className="w-2 h-2 rounded-[2px] bg-[#3A342C] border border-[#5D5346] inline-block" />
          </span>
        </div>
      )}
    </div>
  );
}
