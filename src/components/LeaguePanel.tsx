import { ArrowLeft, Crown, Medal, Trophy } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  fetchBracket,
  fetchLeagueSnapshot,
  subscribeToBracketStream,
  subscribeToLeagueStream,
} from '../tournament/service';
import {
  LeagueSnapshot,
  LocalProfile,
  Top6Bracket,
} from '../tournament/types';
import { Top6BracketView } from './Top6Bracket';

interface LeaguePanelProps {
  profile: LocalProfile;
  onBackToMenu: () => void;
  onOpenTournament: () => void;
  onJoinRoomCode?: (code: string) => void;
}

function getDaysRemaining(endsAt: number): number {
  const diff = endsAt - Date.now();
  if (diff <= 0) return 0;
  return Math.ceil(diff / (1000 * 60 * 60 * 24));
}

export function LeaguePanel({
  profile,
  onBackToMenu,
  onOpenTournament,
  onJoinRoomCode,
}: LeaguePanelProps) {
  const [view, setView] = useState<'table' | 'bracket'>('table');
  const [league, setLeague] = useState<LeagueSnapshot | null>(null);
  const [bracket, setBracket] = useState<Top6Bracket | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchLeagueSnapshot()
      .then((snap) => {
        if (active) {
          setLeague(snap);
          setErrorMsg(null);
        }
      })
      .catch(() => {
        if (active) setErrorMsg('Sıralama yüklenemedi.');
      });

    fetchBracket()
      .then((b) => {
        if (active) setBracket(b);
      })
      .catch(() => {
        // Ignore bracket load error
      });

    const unsubLeague = subscribeToLeagueStream(
      (snap) => {
        setLeague(snap);
        setErrorMsg(null);
      },
      () => {
        // Keep last loaded snapshot quietly
      }
    );

    const unsubBracket = subscribeToBracketStream((b) => {
      setBracket(b);
    });

    return () => {
      active = false;
      unsubLeague();
      unsubBracket();
    };
  }, []);

  const daysLeft = useMemo(
    () => (league ? getDaysRemaining(league.endsAt) : 0),
    [league]
  );

  const leader =
    league && league.standings.length > 0 && league.standings[0].played > 0
      ? league.standings[0]
      : null;

  const myRankIndex = useMemo(() => {
    if (!league) return -1;
    return league.standings.findIndex(
      (s) => s.className.toUpperCase() === profile.className.toUpperCase()
    );
  }, [league, profile.className]);

  const myStanding =
    league && myRankIndex >= 0 ? league.standings[myRankIndex] : null;

  return (
    <div className="flex flex-col h-full min-h-0 justify-between gap-3">
      <div className="space-y-2.5 min-h-0 flex-1 flex flex-col overflow-hidden">
        <div className="flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={onBackToMenu}
            className="flex items-center gap-1.5 text-xs text-[#A89E8E] hover:text-[#EFE9DE] transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Menü
          </button>
          <span className="text-[11px] text-[#9E9484]">Sınıflar Ligi</span>
        </div>

        {/* Switch: League Table vs Top 6 Bracket */}
        <div className="grid grid-cols-2 gap-1 p-1 bg-[#181613] rounded-lg shrink-0">
          <button
            type="button"
            onClick={() => setView('table')}
            className={`py-1.5 text-xs font-medium rounded-md transition-colors ${
              view === 'table'
                ? 'bg-[#2E2922] text-[#F5EFE3]'
                : 'text-[#9F9586] hover:text-[#EFE9DE]'
            }`}
          >
            Lig Tablosu
          </button>
          <button
            type="button"
            onClick={() => setView('bracket')}
            className={`py-1.5 text-xs font-medium rounded-md transition-colors ${
              view === 'bracket'
                ? 'bg-[#2E2922] text-[#F5EFE3]'
                : 'text-[#9F9586] hover:text-[#EFE9DE]'
            }`}
          >
            Son 6 Şema
          </button>
        </div>

        {view === 'bracket' ? (
          <div className="flex-1 min-h-0 overflow-y-auto moves-scroll pr-0.5 space-y-3">
            {bracket ? (
              <Top6BracketView
                bracket={bracket}
                onJoinRoomCode={onJoinRoomCode}
              />
            ) : (
              <div className="py-10 px-3 text-center text-xs text-[#857C6E] rounded-lg bg-[#181613] border border-[#302B24]">
                Dönem sonu Son 6 şeması henüz yönetici tarafından
                oluşturulmadı.
              </div>
            )}
          </div>
        ) : (
          <>
            {/* Season Championship Header Card */}
            <div className="p-3 rounded-xl bg-[#181613] border border-[#352F27] space-y-2.5 shrink-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#F5EFE3]">
                  {league?.termLabel ?? 'Dönem Ligi'}
                </span>
                <span className="text-[10px] font-mono text-[#C99B42] tabular-nums whitespace-nowrap">
                  {league
                    ? daysLeft > 0
                      ? `${daysLeft} gün kaldı`
                      : 'Dönem bitti'
                    : '...'}
                </span>
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#2A251F]">
                <div className="flex items-center gap-2 min-w-0">
                  <Crown className="w-4 h-4 text-[#C99B42] shrink-0" />
                  <div className="min-w-0">
                    <div className="text-[10px] text-[#9E9484]">
                      {daysLeft > 0 ? 'Şampiyonluk Lideri' : 'Dönem Şampiyonu'}
                    </div>
                    <div className="text-sm font-semibold text-[#F5EFE3] truncate">
                      {leader ? (
                        <>
                          <span className="font-mono text-[#C99B42]">
                            {leader.className}
                          </span>{' '}
                          <span className="text-xs font-normal text-[#B5AB9B]">
                            · {leader.points} puan
                          </span>
                        </>
                      ) : (
                        <span className="text-xs font-normal text-[#8E8577]">
                          İlk maç bekleniyor
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {myStanding && (
                  <div className="text-right shrink-0">
                    <div className="text-[10px] text-[#9E9484]">
                      {profile.className}
                    </div>
                    <div className="font-mono text-xs font-semibold text-[#EFE9DE] tabular-nums">
                      {myRankIndex + 1}. sıra · {myStanding.points}p
                    </div>
                  </div>
                )}
              </div>
            </div>

            {errorMsg && (
              <p className="text-xs text-[#F09A92] shrink-0">{errorMsg}</p>
            )}

            {/* League Standings Table */}
            <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
              <div className="grid grid-cols-[26px_1fr_24px_24px_24px_24px_34px] items-center gap-1 px-2 pb-1.5 text-[10px] font-medium text-[#8E8577] border-b border-[#302B24] shrink-0">
                <span>#</span>
                <span>Şube</span>
                <span className="text-center">O</span>
                <span className="text-center">G</span>
                <span className="text-center">B</span>
                <span className="text-center">M</span>
                <span className="text-right">P</span>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto moves-scroll pr-0.5 py-1.5 space-y-1">
                {!league ? (
                  <div className="py-8 text-center text-xs text-[#857C6E]">
                    Yükleniyor...
                  </div>
                ) : league.standings.length === 0 ? (
                  <div className="py-8 text-center text-xs text-[#857C6E] px-2">
                    Henüz kayıtlı şube yok. Turnuva maçları oynandıkça lig
                    tablosu canlı güncellenir.
                  </div>
                ) : (
                  league.standings.map((row, idx) => {
                    const isMine =
                      row.className.toUpperCase() ===
                      profile.className.toUpperCase();
                    const rankColor =
                      idx === 0 && row.played > 0
                        ? 'text-[#C99B42]'
                        : idx === 1 && row.played > 0
                          ? 'text-[#D4CEC3]'
                          : idx === 2 && row.played > 0
                            ? 'text-[#B8845B]'
                            : 'text-[#8E8577]';

                    return (
                      <div
                        key={row.className}
                        className={`grid grid-cols-[26px_1fr_24px_24px_24px_24px_34px] items-center gap-1 px-2 py-2 rounded-lg border text-xs tabular-nums ${
                          isMine
                            ? 'bg-[#2A241B] border-[#C99B42]/60'
                            : 'bg-[#181613] border-[#2C2721]'
                        }`}
                      >
                        <span
                          className={`font-mono font-semibold ${rankColor} flex items-center gap-0.5`}
                        >
                          {idx + 1}.
                        </span>
                        <div className="min-w-0 flex items-center gap-1.5">
                          <span
                            className={`font-mono font-semibold truncate ${
                              isMine ? 'text-[#F5EFE3]' : 'text-[#EFE9DE]'
                            }`}
                          >
                            {row.className}
                          </span>
                          {idx === 0 && row.played > 0 && (
                            <Crown className="w-3 h-3 text-[#C99B42] shrink-0" />
                          )}
                        </div>
                        <span className="text-center font-mono text-[11px] text-[#A89E8E]">
                          {row.played}
                        </span>
                        <span className="text-center font-mono text-[11px] text-[#8FB988]">
                          {row.wins}
                        </span>
                        <span className="text-center font-mono text-[11px] text-[#D6B16A]">
                          {row.draws}
                        </span>
                        <span className="text-center font-mono text-[11px] text-[#E59B95]">
                          {row.losses}
                        </span>
                        <span className="text-right font-mono font-semibold text-[#C99B42]">
                          {row.points}
                        </span>
                      </div>
                    );
                  })
                )}

                {/* Past Season Champions Archive */}
                {league && league.champions.length > 0 && (
                  <div className="pt-3 mt-2 border-t border-[#302B24] space-y-1.5">
                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#C8BEAE]">
                      <Medal className="w-3.5 h-3.5 text-[#C99B42]" />
                      Geçmiş Dönem Şampiyonları
                    </div>
                    <div className="space-y-1">
                      {league.champions.map((champ) => (
                        <div
                          key={champ.termId}
                          className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-[#181613] border border-[#302B24]"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-mono font-semibold text-[#C99B42] truncate">
                              {champ.championClass}
                            </div>
                            <div className="text-[10px] text-[#9E9484] truncate">
                              {champ.termLabel}
                            </div>
                          </div>
                          <span className="font-mono text-[11px] text-[#CFC6B8] tabular-nums shrink-0">
                            {champ.points}p · {champ.wins}G {champ.draws}B{' '}
                            {champ.losses}M
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </div>

      {/* Footer note & CTA */}
      <div className="space-y-2 pt-2 border-t border-[#302B24] shrink-0">
        <p className="text-[10px] text-[#8E8577] text-center">
          Galibiyet 3p · Beraberlik 1p · Turnuva maçları otomatik eklenir
        </p>
        <button
          type="button"
          onClick={onOpenTournament}
          className="w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-[#C99B42] hover:bg-[#D7AA52] text-[#1A1612] text-xs font-semibold transition-colors"
        >
          <Trophy className="w-3.5 h-3.5" />
          Turnuvada Puan Kazan
        </button>
      </div>
    </div>
  );
}
