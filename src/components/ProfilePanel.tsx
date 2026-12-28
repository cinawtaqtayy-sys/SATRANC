import { ArrowLeft, Flame, Lock, Trophy } from 'lucide-react';
import { GameStats } from '../chess/types';
import { LocalProfile } from '../tournament/types';

interface ProfilePanelProps {
  profile: LocalProfile;
  stats: GameStats;
  onBackToMenu: () => void;
  onOpenTournament: () => void;
}

const RESULT_LABEL: Record<'win' | 'loss' | 'draw', { text: string; color: string }> = {
  win: { text: 'Galibiyet', color: 'text-[#8FB988]' },
  draw: { text: 'Beraberlik', color: 'text-[#D6B16A]' },
  loss: { text: 'Mağlubiyet', color: 'text-[#E59B95]' },
};

function formatDateTr(timestamp: number): string {
  try {
    return new Intl.DateTimeFormat('tr-TR', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(timestamp));
  } catch {
    return '';
  }
}

export function ProfilePanel({
  profile,
  stats,
  onBackToMenu,
  onOpenTournament,
}: ProfilePanelProps) {
  const totalGames = stats.wins + stats.draws + stats.losses;
  const winRate =
    totalGames > 0 ? Math.round((stats.wins / totalGames) * 100) : 0;

  const winPct = totalGames > 0 ? (stats.wins / totalGames) * 100 : 0;
  const drawPct = totalGames > 0 ? (stats.draws / totalGames) * 100 : 0;
  const lossPct = totalGames > 0 ? (stats.losses / totalGames) * 100 : 0;

  const monogram = profile.className
    .replace(/[^A-ZÇĞİÖŞÜ0-9]/gi, '')
    .slice(0, 3);

  return (
    <div className="flex flex-col h-full min-h-0 justify-between gap-3">
      <div className="space-y-3.5 min-h-0 flex-1 overflow-y-auto moves-scroll pr-0.5">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onBackToMenu}
            className="flex items-center gap-1.5 text-xs text-[#A89E8E] hover:text-[#EFE9DE] transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Menü
          </button>
          <span className="text-[11px] text-[#9E9484]">Profil</span>
        </div>

        {/* Identity Card — displays locked şube instead of name */}
        <div className="flex items-center gap-3 p-3 rounded-xl bg-[#181613] border border-[#302B24]">
          <div className="w-12 h-12 rounded-lg bg-[#2E2922] border border-[#C99B42]/60 flex items-center justify-center font-mono text-base font-bold text-[#C99B42] shrink-0">
            {monogram}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <h2
                className="text-xl font-semibold text-[#F5EFE3] tracking-tight truncate"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {profile.className}
              </h2>
              <Lock
                className="w-3.5 h-3.5 text-[#C99B42] shrink-0"
                aria-label="Sabit şube"
              />
            </div>
            <p className="text-[11px] text-[#9E9484]">
              Sabit şube · Değiştirilemez
            </p>
          </div>
        </div>

        {/* Core Stats Summary */}
        <div className="grid grid-cols-3 gap-2">
          <div className="p-2.5 rounded-lg bg-[#181613] border border-[#302B24] text-center">
            <div className="font-mono text-lg font-semibold text-[#F5EFE3] tabular-nums">
              {totalGames}
            </div>
            <div className="text-[10px] text-[#9E9484]">Toplam Maç</div>
          </div>
          <div className="p-2.5 rounded-lg bg-[#181613] border border-[#302B24] text-center">
            <div className="font-mono text-lg font-semibold text-[#C99B42] tabular-nums">
              %{winRate}
            </div>
            <div className="text-[10px] text-[#9E9484]">Kazanma</div>
          </div>
          <div className="p-2.5 rounded-lg bg-[#181613] border border-[#302B24] text-center">
            <div className="flex items-center justify-center gap-1 font-mono text-lg font-semibold text-[#F5EFE3] tabular-nums">
              <Flame className="w-3.5 h-3.5 text-[#C99B42]" />
              {stats.currentStreak}
            </div>
            <div className="text-[10px] text-[#9E9484]">
              Seri (En iyi {stats.bestStreak})
            </div>
          </div>
        </div>

        {/* W / D / L Distribution Bar */}
        <div className="space-y-2 p-3 rounded-lg bg-[#181613] border border-[#302B24]">
          <div className="grid grid-cols-3 gap-2 text-center tabular-nums">
            <div>
              <div className="font-mono text-sm font-semibold text-[#8FB988]">
                {stats.wins}
              </div>
              <div className="text-[10px] text-[#9E9484]">Galibiyet</div>
            </div>
            <div>
              <div className="font-mono text-sm font-semibold text-[#D6B16A]">
                {stats.draws}
              </div>
              <div className="text-[10px] text-[#9E9484]">Beraberlik</div>
            </div>
            <div>
              <div className="font-mono text-sm font-semibold text-[#E59B95]">
                {stats.losses}
              </div>
              <div className="text-[10px] text-[#9E9484]">Mağlubiyet</div>
            </div>
          </div>

          <div className="h-2 rounded-full bg-[#2A251F] overflow-hidden flex">
            {totalGames > 0 && (
              <>
                <div
                  className="h-full bg-[#8FB988] transition-all duration-300"
                  style={{ width: `${winPct}%` }}
                />
                <div
                  className="h-full bg-[#D6B16A] transition-all duration-300"
                  style={{ width: `${drawPct}%` }}
                />
                <div
                  className="h-full bg-[#C96B65] transition-all duration-300"
                  style={{ width: `${lossPct}%` }}
                />
              </>
            )}
          </div>
        </div>

        {/* Mode Breakdown */}
        <div className="space-y-1.5">
          <div className="text-[11px] font-medium text-[#C8BEAE]">
            Modlara Göre
          </div>
          <div className="divide-y divide-[#302B24] rounded-lg bg-[#181613] border border-[#302B24]">
            <div className="flex items-center justify-between px-3 py-2 text-xs">
              <span className="text-[#CFC6B8]">Bilgisayara Karşı</span>
              <span className="font-mono text-[11px] text-[#A89E8E] tabular-nums">
                {stats.aiWins}G · {stats.aiDraws}B · {stats.aiLosses}M
              </span>
            </div>
            <div className="flex items-center justify-between px-3 py-2 text-xs">
              <span className="text-[#CFC6B8]">Turnuva Maçları</span>
              <span className="font-mono text-[11px] text-[#A89E8E] tabular-nums">
                {stats.tournamentWins}G · {stats.tournamentDraws}B ·{' '}
                {stats.tournamentLosses}M
              </span>
            </div>
          </div>
        </div>

        {/* Recent Matches */}
        <div className="space-y-1.5">
          <div className="text-[11px] font-medium text-[#C8BEAE]">
            Son Maçlar
          </div>
          {stats.recentMatches.length === 0 ? (
            <div className="px-3 py-6 rounded-lg bg-[#181613] border border-[#302B24] text-center text-xs text-[#857C6E]">
              Henüz tamamlanmış maç yok. İlk maçını oynadığında burada
              görünecek.
            </div>
          ) : (
            <div className="space-y-1.5">
              {stats.recentMatches.map((m) => {
                const badge = RESULT_LABEL[m.result];
                return (
                  <div
                    key={m.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#181613] border border-[#302B24]"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-[#EFE9DE] truncate">
                        {m.opponent}
                      </div>
                      <div className="text-[10px] text-[#8E8577] tabular-nums">
                        {m.mode === 'tournament' ? 'Turnuva' : 'Bilgisayar'} ·{' '}
                        {m.moves} hamle
                        {m.playedAt ? ` · ${formatDateTr(m.playedAt)}` : ''}
                      </div>
                    </div>
                    <span
                      className={`text-[11px] font-semibold shrink-0 ${badge.color}`}
                    >
                      {badge.text}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Quick jump to Tournament */}
      <div className="pt-2 border-t border-[#302B24] shrink-0">
        <button
          type="button"
          onClick={onOpenTournament}
          className="w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-[#2A251F] hover:bg-[#352F27] text-xs font-medium text-[#EFE9DE] border border-[#3B342B] transition-colors"
        >
          <Trophy className="w-3.5 h-3.5 text-[#C99B42]" />
          Turnuva Odalarına Git
        </button>
      </div>
    </div>
  );
}
