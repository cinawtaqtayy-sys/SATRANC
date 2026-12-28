import {
  ArrowLeft,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Crown,
  Eye,
  EyeOff,
  Lock,
  Play,
  RotateCcw,
  Search,
  Shuffle,
  Star,
  Swords,
  Target,
  Trophy,
  Undo2,
  X,
  Zap,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  LessonCategory,
  LessonDifficulty,
  OpeningLesson,
  TrainerProgressMap,
} from '../chess/openingLessons';
import { GameState } from '../chess/types';

interface OpeningTrainerPanelProps {
  isUnlocked: boolean;
  onUnlock: (password: string) => Promise<void>;
  onLock: () => void;
  lessons: OpeningLesson[];
  activeLesson: OpeningLesson | null;
  trainerState: GameState;
  stepIndex: number;
  guidedMode: boolean;
  showPeekArrow: boolean;
  mistakes: number;
  wrongFeedback: string | null;
  waitingForOpponent: boolean;
  isCompleted: boolean;
  progress: TrainerProgressMap;
  onSelectLesson: (lesson: OpeningLesson) => void;
  onExitLesson: () => void;
  onBackToMenu: () => void;
  onToggleGuidedMode: (guided: boolean) => void;
  onPeekArrow: () => void;
  onUndoStep: () => void;
  onRestartLesson: () => void;
  onPlayFromPosition: () => void;
  onNextLesson: () => void;
  isLessonAlreadyMate?: boolean;
  mateReplay?: {
    moves: { san: string }[];
    tips: string[];
    stepIdx: number;
    done: boolean;
    endsInMate: boolean;
  } | null;
  onShowMate?: () => void;
  onStopMate?: () => void;
  onStepMate?: (delta: number) => void;
}

const CATEGORY_META: Record<
  LessonCategory,
  { label: string; badgeBg: string; badgeText: string; border: string }
> = {
  gambit: {
    label: 'Gambit',
    badgeBg: 'rgba(142, 107, 201, 0.2)',
    badgeText: '#D4C0FA',
    border: 'rgba(142, 107, 201, 0.5)',
  },
  trap: {
    label: 'Tuzak',
    badgeBg: 'rgba(202, 86, 52, 0.2)',
    badgeText: '#F6B89E',
    border: 'rgba(202, 86, 52, 0.5)',
  },
  opening: {
    label: 'Açılış',
    badgeBg: 'rgba(156, 126, 92, 0.22)',
    badgeText: '#E2C9A6',
    border: 'rgba(156, 126, 92, 0.5)',
  },
  tactic: {
    label: 'Taktik',
    badgeBg: 'rgba(56, 148, 124, 0.22)',
    badgeText: '#9EE8D3',
    border: 'rgba(56, 148, 124, 0.5)',
  },
};

const DIFF_META: Record<LessonDifficulty, { label: string; color: string }> = {
  easy: { label: 'Kolay', color: '#A9D174' },
  medium: { label: 'Orta', color: '#F0C66B' },
  hard: { label: 'Zor', color: '#F4978E' },
};

function CategoryIcon({ category }: { category: LessonCategory }) {
  if (category === 'gambit') return <Swords className="w-3 h-3" />;
  if (category === 'trap') return <Target className="w-3 h-3" />;
  if (category === 'tactic') return <Zap className="w-3 h-3" />;
  return <BookOpen className="w-3 h-3" />;
}

export function OpeningTrainerPanel({
  isUnlocked,
  onUnlock,
  onLock,
  lessons,
  activeLesson,
  trainerState,
  stepIndex,
  guidedMode,
  showPeekArrow,
  mistakes,
  wrongFeedback,
  waitingForOpponent,
  isCompleted,
  progress,
  onSelectLesson,
  onExitLesson,
  onBackToMenu,
  onToggleGuidedMode,
  onPeekArrow,
  onUndoStep,
  onRestartLesson,
  onPlayFromPosition,
  onNextLesson,
  isLessonAlreadyMate = false,
  mateReplay = null,
  onShowMate,
  onStopMate,
  onStepMate,
}: OpeningTrainerPanelProps) {
  const [filter, setFilter] = useState<'all' | LessonCategory>('all');
  const [colorFilter, setColorFilter] = useState<'all' | 'w' | 'b'>('all');
  const [onlyIncomplete, setOnlyIncomplete] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  // Password gate local state
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [unlockBusy, setUnlockBusy] = useState(false);
  const [unlockError, setUnlockError] = useState<string | null>(null);
  const [shakeKey, setShakeKey] = useState(0);

  const filteredLessons = useMemo(() => {
    const q = searchQuery.trim().toLocaleLowerCase('tr');
    return lessons.filter((l) => {
      if (filter !== 'all' && l.category !== filter) return false;
      if (colorFilter !== 'all' && l.playerColor !== colorFilter) return false;
      if (onlyIncomplete && progress[l.id]?.completed) return false;
      if (q) {
        const hay = `${l.name} ${l.shortName} ${l.summary} ${l.goal ?? ''}`.toLocaleLowerCase('tr');
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [lessons, filter, colorFilter, onlyIncomplete, searchQuery, progress]);

  const categoryCounts = useMemo(() => {
    const counts: Record<'all' | LessonCategory, number> = {
      all: lessons.length,
      gambit: 0,
      trap: 0,
      opening: 0,
      tactic: 0,
    };
    for (const l of lessons) {
      counts[l.category] += 1;
    }
    return counts;
  }, [lessons]);

  // --- Password Gate Screen ---
  if (!isUnlocked) {
    const handleSubmit = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!password.trim() || unlockBusy) return;
      setUnlockBusy(true);
      setUnlockError(null);
      try {
        await onUnlock(password);
        setPassword('');
      } catch (err) {
        setUnlockError(
          err instanceof Error ? err.message : 'Şifre hatalı.'
        );
        setShakeKey((k) => k + 1);
      } finally {
        setUnlockBusy(false);
      }
    };

    return (
      <div className="flex flex-col h-full justify-between gap-4">
        <div className="space-y-4">
          <button
            type="button"
            onClick={onBackToMenu}
            className="flex items-center gap-1.5 text-xs text-[#A89E8E] hover:text-[#EFE9DE] transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Ana Menü
          </button>

          <div>
            <div className="flex items-center gap-2 text-[#C99B42] mb-1">
              <Lock className="w-4 h-4" />
              <span className="text-xs font-semibold uppercase tracking-wider">
                Korumalı Alan
              </span>
            </div>
            <h1
              className="text-xl font-semibold text-[#F5EFE3] tracking-tight"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Çalışma Modu
            </h1>
            <p className="text-xs text-[#A89E8E] mt-1 leading-relaxed">
              {lessons.length} gambit, tuzak, klasik açılış ve mat taktiği dersine
              ulaşmak için şifreyi girin.
            </p>
          </div>

          <form
            key={shakeKey}
            onSubmit={handleSubmit}
            className={`space-y-3 ${shakeKey > 0 && unlockError ? 'animate-board-shake' : ''}`}
          >
            <div className="space-y-1">
              <label
                htmlFor="trainer-pass"
                className="text-xs font-medium text-[#C8BEAE]"
              >
                Çalışma Şifresi
              </label>
              <div className="relative">
                <input
                  id="trainer-pass"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (unlockError) setUnlockError(null);
                  }}
                  placeholder="Şifreyi girin..."
                  autoFocus
                  autoComplete="off"
                  className="w-full pl-3 pr-9 py-2 rounded-lg bg-[#181613] border border-[#3B342B] focus:border-[#C99B42] focus:outline-none text-sm text-[#F5EFE3] placeholder:text-[#6B6256] transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[#8E8577] hover:text-[#EFE9DE] transition-colors"
                  aria-label={showPassword ? 'Şifreyi gizle' : 'Şifreyi göster'}
                >
                  {showPassword ? (
                    <EyeOff className="w-3.5 h-3.5" />
                  ) : (
                    <Eye className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>

            {unlockError && (
              <p className="text-xs text-[#F59E9B] bg-[#2D1816] border border-[#8E322D] rounded-md px-2.5 py-1.5">
                {unlockError}
              </p>
            )}

            <button
              type="submit"
              disabled={unlockBusy || !password.trim()}
              className="w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-[#C99B42] hover:bg-[#D7AA52] disabled:opacity-50 text-[#1A1612] text-sm font-semibold transition-all active:scale-[0.98]"
            >
              <Lock className="w-3.5 h-3.5" />
              {unlockBusy ? 'Kontrol ediliyor...' : 'Kilidi Aç'}
            </button>
          </form>
        </div>

        <div className="p-3 rounded-lg bg-[#181613] border border-[#302B24] space-y-1.5">
          <div className="text-[11px] font-semibold text-[#DEC396]">
            İçerik Özeti
          </div>
          <div className="grid grid-cols-2 gap-1.5 text-[11px] text-[#A89E8E]">
            <span>• {categoryCounts.gambit} Gambit</span>
            <span>• {categoryCounts.trap} Tuzak</span>
            <span>• {categoryCounts.opening} Açılış</span>
            <span>• {categoryCounts.tactic} Taktik & Mat</span>
          </div>
        </div>
      </div>
    );
  }

  // --- Lesson Library View ---
  if (!activeLesson) {
    const completedCount = lessons.filter((l) => progress[l.id]?.completed).length;
    const totalStars = lessons.reduce(
      (sum, l) => sum + (progress[l.id]?.bestStars ?? 0),
      0
    );
    const completionPct =
      lessons.length > 0
        ? Math.round((completedCount / lessons.length) * 100)
        : 0;

    const handleRandomLesson = () => {
      const pool = filteredLessons.length > 0 ? filteredLessons : lessons;
      if (pool.length === 0) return;
      const pick = pool[Math.floor(Math.random() * pool.length)];
      onSelectLesson(pick);
    };

    return (
      <div className="flex flex-col h-full min-h-0 gap-2.5">
        <div className="space-y-2 shrink-0">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={onBackToMenu}
              className="flex items-center gap-1 text-xs text-[#A89E8E] hover:text-[#EFE9DE] transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Menü
            </button>
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1 text-[11px] font-mono text-[#F0C66B] tabular-nums">
                <Star className="w-3 h-3 fill-[#F0C66B] text-[#F0C66B]" />
                {totalStars}/{lessons.length * 3}
              </span>
              <button
                type="button"
                onClick={onLock}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#181613] hover:bg-[#2C2721] border border-[#352F27] text-[10px] font-medium text-[#A89E8E] hover:text-[#F5EFE3] transition-colors"
                title="Çalışma modunu kilitle"
              >
                <Lock className="w-2.5 h-2.5" />
                Kilitle
              </button>
            </div>
          </div>

          <div className="flex items-end justify-between gap-2">
            <div className="min-w-0">
              <h1
                className="text-lg font-semibold text-[#F5EFE3] tracking-tight truncate"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                Gambit & Açılış Antrenörü
              </h1>
              <p className="text-[11px] text-[#A89E8E] mt-0.5">
                {completedCount}/{lessons.length} ders tamamlandı (%{completionPct})
              </p>
            </div>
            <button
              type="button"
              onClick={handleRandomLesson}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[#2A251F] hover:bg-[#352F27] border border-[#3B342B] text-[11px] font-medium text-[#F0C66B] transition-colors whitespace-nowrap shrink-0 active:scale-[0.97]"
              title="Rastgele bir ders aç"
            >
              <Shuffle className="w-3 h-3" />
              Rastgele
            </button>
          </div>

          {/* Overall mastery bar */}
          <div className="h-1.5 rounded-full bg-[#181613] overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#C99B42] to-[#E6C36B] transition-[width] duration-300"
              style={{ width: `${completionPct}%` }}
            />
          </div>

          {/* Search input */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#7D7364] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Ders ara... (Alien, Mat, Sicilya)"
              className="w-full pl-8 pr-7 py-1.5 rounded-lg bg-[#181613] border border-[#302B24] focus:border-[#C99B42] focus:outline-none text-xs text-[#F5EFE3] placeholder:text-[#6E6559] transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-[#8E8577] hover:text-[#F5EFE3]"
                aria-label="Aramayı temizle"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Category filter tabs */}
          <div className="grid grid-cols-5 gap-0.5 p-1 bg-[#181613] rounded-lg">
            {(
              [
                { id: 'all', label: 'Tümü' },
                { id: 'gambit', label: 'Gambit' },
                { id: 'trap', label: 'Tuzak' },
                { id: 'opening', label: 'Açılış' },
                { id: 'tactic', label: 'Taktik' },
              ] as { id: 'all' | LessonCategory; label: string }[]
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`py-1 px-1 text-[10px] font-medium rounded-md transition-colors whitespace-nowrap ${
                  filter === tab.id
                    ? 'bg-[#2E2922] text-[#F5EFE3]'
                    : 'text-[#9F9586] hover:text-[#EFE9DE]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Color & Incomplete quick filters */}
          <div className="flex items-center justify-between gap-1.5">
            <div className="flex items-center gap-1">
              {(
                [
                  { id: 'all', label: 'İki Renk' },
                  { id: 'w', label: 'Beyaz' },
                  { id: 'b', label: 'Siyah' },
                ] as { id: 'all' | 'w' | 'b'; label: string }[]
              ).map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setColorFilter(c.id)}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium border transition-colors whitespace-nowrap ${
                    colorFilter === c.id
                      ? 'bg-[#2E2922] border-[#C99B42]/70 text-[#F5EFE3]'
                      : 'bg-[#181613] border-[#302B24] text-[#9F9586] hover:text-[#EFE9DE]'
                  }`}
                >
                  {c.id !== 'all' && (
                    <span
                      className="w-2 h-2 rounded-[2px] border"
                      style={{
                        backgroundColor: c.id === 'w' ? '#F5EFE3' : '#26221E',
                        borderColor: c.id === 'w' ? '#C7BCA8' : '#6A5E50',
                      }}
                    />
                  )}
                  {c.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setOnlyIncomplete((v) => !v)}
              className={`px-2 py-0.5 rounded text-[10px] font-medium border transition-colors whitespace-nowrap ${
                onlyIncomplete
                  ? 'bg-[#2C3A21] border-[#81B64C]/70 text-[#D5F0B0]'
                  : 'bg-[#181613] border-[#302B24] text-[#9F9586] hover:text-[#EFE9DE]'
              }`}
            >
              Kalanlar
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto moves-scroll pr-0.5 space-y-2">
          {filteredLessons.length === 0 ? (
            <div className="py-10 text-center text-xs text-[#857C6E] space-y-2">
              <p>Aramana uygun ders bulunamadı.</p>
              <button
                type="button"
                onClick={() => {
                  setFilter('all');
                  setColorFilter('all');
                  setOnlyIncomplete(false);
                  setSearchQuery('');
                }}
                className="text-[#C99B42] hover:underline"
              >
                Filtreleri temizle
              </button>
            </div>
          ) : (
            filteredLessons.map((lesson) => {
              const cat = CATEGORY_META[lesson.category];
              const diff = DIFF_META[lesson.difficulty];
              const entry = progress[lesson.id];
              const stars = entry?.bestStars ?? 0;
              return (
                <button
                  key={lesson.id}
                  type="button"
                  onClick={() => onSelectLesson(lesson)}
                  className="w-full text-left p-2.5 rounded-lg bg-[#181613] hover:bg-[#27221C] border border-[#302B24] hover:border-[#C99B42]/60 transition-all active:scale-[0.985] group"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-[2px] border shrink-0"
                        title={
                          lesson.playerColor === 'w'
                            ? 'Beyaz ile çalış'
                            : 'Siyah ile çalış'
                        }
                        style={{
                          backgroundColor:
                            lesson.playerColor === 'w' ? '#F5EFE3' : '#26221E',
                          borderColor:
                            lesson.playerColor === 'w' ? '#C7BCA8' : '#6A5E50',
                        }}
                      />
                      <span className="text-xs font-semibold text-[#F5EFE3] truncate group-hover:text-[#F0C66B] transition-colors">
                        {lesson.name}
                      </span>
                    </div>
                    <ChevronRight className="w-3.5 h-3.5 text-[#7D7364] group-hover:text-[#C99B42] shrink-0 mt-0.5 transition-transform group-hover:translate-x-0.5" />
                  </div>

                  <p className="text-[11px] text-[#9E9484] leading-snug mt-1 line-clamp-2">
                    {lesson.summary}
                  </p>

                  {lesson.goal && (
                    <p className="text-[10px] text-[#C99B42]/90 mt-1 truncate">
                      Hedef: {lesson.goal}
                    </p>
                  )}

                  <div className="flex items-center justify-between gap-2 mt-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold border shrink-0"
                        style={{
                          backgroundColor: cat.badgeBg,
                          color: cat.badgeText,
                          borderColor: cat.border,
                        }}
                      >
                        <CategoryIcon category={lesson.category} />
                        {cat.label}
                      </span>
                      <span
                        className="text-[10px] font-medium shrink-0"
                        style={{ color: diff.color }}
                      >
                        {diff.label}
                      </span>
                      <span className="text-[10px] text-[#7D7364] shrink-0">
                        · {Math.ceil(lesson.steps.length / 2)}h
                      </span>
                    </div>

                    <div className="flex items-center gap-0.5 shrink-0">
                      {[1, 2, 3].map((i) => (
                        <Star
                          key={i}
                          className={`w-3 h-3 ${
                            i <= stars
                              ? 'fill-[#F0C66B] text-[#F0C66B]'
                              : 'text-[#3E372E]'
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    );
  }

  // --- Active Lesson View ---
  const totalSteps = activeLesson.steps.length;
  const pct = Math.min(100, Math.round((stepIndex / totalSteps) * 100));
  const currentStep = activeLesson.steps[stepIndex] ?? null;
  const prevStep = stepIndex > 0 ? activeLesson.steps[stepIndex - 1] : null;
  const earnedStars = mistakes === 0 ? 3 : mistakes <= 2 ? 2 : 1;
  const lessonPos = lessons.findIndex((l) => l.id === activeLesson.id);
  const hasNextLesson = lessonPos >= 0 && lessonPos < lessons.length - 1;
  const cat = CATEGORY_META[activeLesson.category];

  // Pair played moves for compact readable history
  const moveRows: { num: number; w: string; b?: string }[] = [];
  for (let i = 0; i < trainerState.history.length; i += 2) {
    moveRows.push({
      num: Math.floor(i / 2) + 1,
      w: trainerState.history[i].san,
      b: trainerState.history[i + 1]?.san,
    });
  }

  const cardText = isCompleted
    ? 'Tebrikler! Tüm hamleleri başarıyla tamamladın. İstersen buradan bilgisayara karşı oyna veya sıradaki derse geç.'
    : wrongFeedback
      ? wrongFeedback
      : waitingForOpponent && prevStep
        ? prevStep.tip
        : currentStep
          ? currentStep.tip
          : 'Hazırsın! İlk hamleyi yap.';

  return (
    <div className="flex flex-col h-full min-h-0 justify-between gap-3">
      <div className="space-y-2.5 min-h-0 flex-1 flex flex-col">
        {/* Top nav & lesson title */}
        <div className="pb-2 border-b border-[#302B24] shrink-0 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={onExitLesson}
              className="flex items-center gap-1 text-xs text-[#A89E8E] hover:text-[#EFE9DE] transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Dersler ({lessonPos + 1}/{lessons.length})
            </button>
            <span
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold border"
              style={{
                backgroundColor: cat.badgeBg,
                color: cat.badgeText,
                borderColor: cat.border,
              }}
            >
              <CategoryIcon category={activeLesson.category} />
              {cat.label}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span
              className="w-3 h-3 rounded-[2px] border shrink-0"
              style={{
                backgroundColor:
                  activeLesson.playerColor === 'w' ? '#F5EFE3' : '#26221E',
                borderColor:
                  activeLesson.playerColor === 'w' ? '#C7BCA8' : '#6A5E50',
              }}
            />
            <h2 className="text-sm font-semibold text-[#F5EFE3] truncate">
              {activeLesson.name}
            </h2>
          </div>

          {activeLesson.goal && (
            <p className="text-[10px] text-[#C99B42]/90 truncate">
              Hedef: {activeLesson.goal}
            </p>
          )}

          {/* Progress bar */}
          <div className="space-y-1 pt-0.5">
            <div className="flex items-center justify-between text-[10px] font-mono text-[#A89E8E] tabular-nums">
              <span>
                Adım {Math.min(stepIndex, totalSteps)} / {totalSteps}
              </span>
              <span>
                {activeLesson.playerColor === 'w' ? 'Beyaz' : 'Siyah'} · Hata:{' '}
                {mistakes}
              </span>
            </div>
            <div className="h-1.5 rounded-full bg-[#181613] overflow-hidden">
              <div
                className="h-full rounded-full bg-[#C99B42] transition-[width] duration-300"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        </div>

        {/* Guided vs Test mode toggle */}
        <div className="grid grid-cols-2 gap-1 p-1 bg-[#181613] rounded-lg shrink-0">
          <button
            type="button"
            onClick={() => onToggleGuidedMode(true)}
            className={`flex items-center justify-center gap-1 py-1 px-2 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
              guidedMode
                ? 'bg-[#2E2922] text-[#F5EFE3]'
                : 'text-[#9F9586] hover:text-[#EFE9DE]'
            }`}
          >
            <Eye className="w-3 h-3 text-[#96BC4B]" />
            Okla Öğren
          </button>
          <button
            type="button"
            onClick={() => onToggleGuidedMode(false)}
            className={`flex items-center justify-center gap-1 py-1 px-2 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
              !guidedMode
                ? 'bg-[#2E2922] text-[#F5EFE3]'
                : 'text-[#9F9586] hover:text-[#EFE9DE]'
            }`}
          >
            <EyeOff className="w-3 h-3 text-[#C99B42]" />
            Test Modu
          </button>
        </div>

        {/* Coach Tip / Feedback / Completion Card */}
        <div
          key={`${isCompleted ? 'done' : wrongFeedback ? 'err' : `step-${stepIndex}`}`}
          className={`animate-coach-in p-3 rounded-lg border shrink-0 space-y-2 ${
            isCompleted
              ? 'bg-[#262013] border-[#C99B42]/75 shadow-[0_0_20px_rgba(201,155,66,0.22)]'
              : wrongFeedback
                ? 'bg-[#2A1715] border-[#CA3431]/70'
                : 'bg-[#181613] border-[#38322A]'
          }`}
        >
          {isCompleted ? (
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#F0C66B]">
                <Trophy className="w-4 h-4" />
                Ders Tamamlandı!
              </span>
              <span className="flex items-center gap-0.5">
                {[1, 2, 3].map((i) => (
                  <Star
                    key={i}
                    className={`w-3.5 h-3.5 ${
                      i <= earnedStars
                        ? 'fill-[#F0C66B] text-[#F0C66B]'
                        : 'text-[#443C32]'
                    }`}
                  />
                ))}
              </span>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2">
              <span
                className={`text-[11px] font-bold ${
                  wrongFeedback
                    ? 'text-[#F59E9B]'
                    : waitingForOpponent
                      ? 'text-[#C99B42]'
                      : 'text-[#A9D174]'
                }`}
              >
                {wrongFeedback
                  ? 'Tekrar Dene'
                  : waitingForOpponent
                    ? 'Rakip oynuyor...'
                    : currentStep?.label
                      ? `Sıradaki: ${currentStep.label}`
                      : guidedMode
                        ? 'Oku takip et'
                        : 'Doğru hamleyi bul!'}
              </span>
            </div>
          )}

          <p className="text-xs text-[#E4DCCE] leading-relaxed">{cardText}</p>
        </div>

        {/* Compact played moves list */}
        <div className="flex-1 min-h-[84px] overflow-y-auto moves-scroll pr-1">
          {moveRows.length === 0 ? (
            <div className="h-full flex items-center justify-center text-xs text-[#857C6E] py-4 text-center">
              {activeLesson.playerColor === 'w'
                ? 'Başlamak için okun gösterdiği hamleyi oyna.'
                : 'Rakibin açılış hamlesi oynanıyor...'}
            </div>
          ) : (
            <div className="space-y-0.5 font-mono text-xs tabular-nums">
              {moveRows.map((row) => (
                <div
                  key={row.num}
                  className="grid grid-cols-[26px_1fr_1fr] items-center gap-1"
                >
                  <span className="text-[#857C6E] pl-1">{row.num}.</span>
                  <span className="px-2 py-0.5 rounded bg-[#181613]/65 text-[#EFE9DE]">
                    {row.w}
                  </span>
                  {row.b ? (
                    <span className="px-2 py-0.5 rounded bg-[#181613]/65 text-[#CFC6B8]">
                      {row.b}
                    </span>
                  ) : (
                    <span />
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Action Buttons */}
      <div className="space-y-2 pt-2.5 border-t border-[#302B24] shrink-0">
        {isCompleted ? (
          <>
            {/* Live Şah Mat continuation card right below the finished lesson */}
            {mateReplay ? (
              <div className="rounded-lg border border-[#EF4444]/55 bg-[#2A1919]/90 p-2.5 space-y-2 animate-coach-in">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Crown className="w-3.5 h-3.5 text-[#FDE68A] shrink-0" />
                    <span className="text-[11px] font-bold tracking-wide text-[#FEE2E2] truncate">
                      {mateReplay.done && mateReplay.endsInMate
                        ? 'ŞAH MAT!'
                        : mateReplay.endsInMate
                          ? 'Şah Mat Yolu'
                          : 'Devam Saldırısı'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={onShowMate}
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium bg-[#3B2323] hover:bg-[#4B2C2C] text-[#FEE2E2] border border-[#EF4444]/40 transition-colors"
                      title="Tekrar oynat"
                    >
                      <RotateCcw className="w-2.5 h-2.5" />
                      Tekrar
                    </button>
                    <button
                      type="button"
                      onClick={onStopMate}
                      className="p-0.5 rounded text-[#FCA5A5] hover:bg-[#3B2323] transition-colors"
                      aria-label="Şah mat gösterimini kapat"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1">
                  {mateReplay.moves.map((m, i) => {
                    const isActive = mateReplay.stepIdx === i;
                    const isPlayed = mateReplay.stepIdx > i;
                    const isMateMove = m.san.includes('#');
                    return (
                      <span
                        key={i}
                        className={`px-1.5 py-0.5 rounded text-[11px] font-mono font-semibold transition-all ${
                          isActive
                            ? isMateMove
                              ? 'bg-[#EF4444] text-white scale-105'
                              : 'bg-[#F0C66B] text-[#1A1612]'
                            : isPlayed
                              ? 'bg-[#3D2525] text-[#FECACA]'
                              : 'bg-[#1F1515] text-[#A88A8A]'
                        }`}
                      >
                        {m.san}
                      </span>
                    );
                  })}
                </div>

                {mateReplay.stepIdx >= 0 && mateReplay.tips[mateReplay.stepIdx] && (
                  <p className="text-[11px] leading-snug text-[#FDE8E8]">
                    {mateReplay.tips[mateReplay.stepIdx]}
                  </p>
                )}

                {onStepMate && (
                  <div className="flex items-center justify-between gap-1.5 pt-0.5">
                    <button
                      type="button"
                      onClick={() => onStepMate(-1)}
                      disabled={mateReplay.stepIdx <= 0}
                      className="flex-1 flex items-center justify-center gap-0.5 py-1 rounded bg-[#231616] hover:bg-[#331F1F] disabled:opacity-35 text-[10px] font-medium text-[#FEE2E2] border border-[#EF4444]/30 transition-colors"
                    >
                      <ChevronLeft className="w-3 h-3" />
                      Geri
                    </button>
                    <span className="text-[10px] font-mono text-[#FCA5A5] tabular-nums px-1">
                      {Math.max(0, mateReplay.stepIdx + 1)}/{mateReplay.moves.length}
                    </span>
                    <button
                      type="button"
                      onClick={() => onStepMate(1)}
                      disabled={mateReplay.stepIdx >= mateReplay.moves.length - 1}
                      className="flex-1 flex items-center justify-center gap-0.5 py-1 rounded bg-[#231616] hover:bg-[#331F1F] disabled:opacity-35 text-[10px] font-medium text-[#FEE2E2] border border-[#EF4444]/30 transition-colors"
                    >
                      İleri
                      <ChevronRight className="w-3 h-3" />
                    </button>
                  </div>
                )}
              </div>
            ) : (
              onShowMate && (
                <button
                  type="button"
                  onClick={onShowMate}
                  className="w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-[#8F2424] hover:bg-[#A62D2D] active:scale-[0.98] text-[#FFF1F1] border border-[#EF4444]/65 text-xs font-semibold transition-all whitespace-nowrap"
                >
                  <Crown className="w-3.5 h-3.5 text-[#FDE68A]" />
                  {isLessonAlreadyMate
                    ? 'Şah Mat! — Tekrar Göster'
                    : 'Şah Mat — Devamını Göster'}
                </button>
              )
            )}

            <button
              type="button"
              onClick={onPlayFromPosition}
              className="w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-[#C99B42] hover:bg-[#D7AA52] active:scale-[0.98] text-[#1A1612] text-xs font-semibold transition-all whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5" />
              Bu Konumdan Oyna
            </button>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={onRestartLesson}
                className="flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-md bg-[#2A251F] hover:bg-[#352F27] text-xs font-medium text-[#EFE9DE] border border-[#3B342B] transition-colors whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Tekrar Çalış
              </button>
              {hasNextLesson ? (
                <button
                  type="button"
                  onClick={onNextLesson}
                  className="flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-md bg-[#2C3A21] hover:bg-[#364728] text-xs font-medium text-[#D5F0B0] border border-[#81B64C]/60 transition-colors whitespace-nowrap"
                >
                  Sonraki
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onExitLesson}
                  className="flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-md bg-[#2A251F] hover:bg-[#352F27] text-xs font-medium text-[#EFE9DE] border border-[#3B342B] transition-colors whitespace-nowrap"
                >
                  Tüm Dersler
                </button>
              )}
            </div>
          </>
        ) : (
          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={onPeekArrow}
              disabled={waitingForOpponent || (guidedMode && !wrongFeedback)}
              className={`flex items-center justify-center gap-1 py-1.5 px-2 rounded-md text-[11px] font-medium border transition-colors whitespace-nowrap disabled:opacity-40 ${
                showPeekArrow
                  ? 'bg-[#2C3A21] border-[#81B64C] text-[#D5F0B0]'
                  : 'bg-[#2A251F] hover:bg-[#352F27] border-[#3B342B] text-[#EFE9DE]'
              }`}
            >
              <Eye className="w-3 h-3 text-[#96BC4B]" />
              Ok
            </button>
            <button
              type="button"
              onClick={onUndoStep}
              disabled={stepIndex === 0 || waitingForOpponent}
              className="flex items-center justify-center gap-1 py-1.5 px-2 rounded-md bg-[#2A251F] hover:bg-[#352F27] disabled:opacity-40 text-[11px] font-medium text-[#EFE9DE] border border-[#3B342B] transition-colors whitespace-nowrap"
            >
              <Undo2 className="w-3 h-3" />
              Geri
            </button>
            <button
              type="button"
              onClick={onRestartLesson}
              className="flex items-center justify-center gap-1 py-1.5 px-2 rounded-md bg-[#2A251F] hover:bg-[#352F27] text-[11px] font-medium text-[#EFE9DE] border border-[#3B342B] transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-3 h-3" />
              Baştan
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
