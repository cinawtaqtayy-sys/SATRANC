import {
  ArrowLeft,
  Check,
  Copy,
  Lock,
  Plus,
  Swords,
  Trash2,
  Trophy,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  cancelWaitingMatch,
  computeClassStandings,
  createRoomMatch,
  createTournamentRoom,
  getSavedRooms,
  joinRoomMatch,
  joinTournamentRoom,
  normalizeRoomCode,
  subscribeToRoomStream,
  updateRoomStatus,
} from '../tournament/service';
import {
  LocalProfile,
  RoomMatch,
  RoomPlayer,
  TournamentRoom,
  UserRoomRef,
} from '../tournament/types';

interface TournamentPanelProps {
  profile: LocalProfile;
  activeRoomCode: string | null;
  activeMatchId: string | null;
  onSelectRoom: (code: string | null) => void;
  onOpenMatch: (room: TournamentRoom, match: RoomMatch) => void;
  onBackToMenu: () => void;
  showToast: (text: string) => void;
}

const MATCH_STATUS_TR: Record<string, string> = {
  waiting: 'Rakip bekleniyor',
  playing: 'Oynanıyor',
  checkmate: 'Şah mat',
  stalemate: 'Pat',
  draw_repetition: 'Tekrar (Berabere)',
  draw_fifty: '50 hamle (Berabere)',
  draw_insufficient: 'Yetersiz taş',
  draw_agreement: 'Anlaşmalı berabere',
  resigned: 'Terk edildi',
};

export function TournamentPanel({
  profile,
  activeRoomCode,
  activeMatchId,
  onSelectRoom,
  onOpenMatch,
  onBackToMenu,
  showToast,
}: TournamentPanelProps) {
  const [lobbyTab, setLobbyTab] = useState<'join' | 'create'>('create');
  const [roomTab, setRoomTab] = useState<'matches' | 'classes' | 'players'>(
    'matches'
  );

  const [roomTitle, setRoomTitle] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [timeControl, setTimeControl] = useState(600);

  const [myRooms, setMyRooms] = useState<UserRoomRef[]>([]);
  const [room, setRoom] = useState<TournamentRoom | null>(null);
  const [players, setPlayers] = useState<RoomPlayer[]>([]);
  const [matches, setMatches] = useState<RoomMatch[]>([]);

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  // Refresh saved rooms list when in lobby
  useEffect(() => {
    if (activeRoomCode) return;
    setMyRooms(getSavedRooms());
  }, [activeRoomCode]);

  // Live SSE stream for active room
  useEffect(() => {
    if (!activeRoomCode) {
      setRoom(null);
      setPlayers([]);
      setMatches([]);
      return;
    }

    setErrorMsg(null);
    const unsub = subscribeToRoomStream(
      activeRoomCode,
      (snap) => {
        setRoom(snap.room);
        setPlayers(snap.players);
        setMatches(snap.matches);
        setErrorMsg(null);
      },
      () => {
        setErrorMsg('Oda bağlantısı kesildi veya oda bulunamadı.');
      }
    );

    return unsub;
  }, [activeRoomCode]);

  const myPlayer = useMemo(
    () => players.find((p) => p.uid === profile.playerId) ?? null,
    [players, profile.playerId]
  );

  const classStandings = useMemo(
    () => computeClassStandings(players),
    [players]
  );

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setBusy(true);
    try {
      const snap = await createTournamentRoom({
        profile,
        title: roomTitle.trim() || `${profile.className} Satranç Turnuvası`,
        timeControlSeconds: timeControl,
        incrementSeconds: timeControl === 180 ? 2 : timeControl === 300 ? 3 : 0,
      });
      setRoomTitle('');
      onSelectRoom(snap.room.code);
      showToast(`Oda açıldı: ${snap.room.code}`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Oda oluşturulamadı.');
    } finally {
      setBusy(false);
    }
  };

  const handleJoinRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const code = normalizeRoomCode(joinCode);
    if (code.length !== 6) {
      setErrorMsg('6 karakterli oda kodunu girin.');
      return;
    }
    setBusy(true);
    try {
      const snap = await joinTournamentRoom({
        profile,
        code,
      });
      setJoinCode('');
      onSelectRoom(snap.room.code);
      showToast(`${snap.room.hostClass} odasına katıldınız`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Odaya katılınamadı.');
    } finally {
      setBusy(false);
    }
  };

  const handleCopyCode = async () => {
    if (!room) return;
    try {
      await navigator.clipboard.writeText(room.code);
      setCopiedCode(true);
      showToast(`Oda kodu kopyalandı: ${room.code}`);
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleCreateMatch = async () => {
    if (!room) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const created = await createRoomMatch(room.code, profile.playerId);
      onOpenMatch(room, created);
      showToast('Maç açıldı, rakip bekleniyor');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Maç oluşturulamadı.');
    } finally {
      setBusy(false);
    }
  };

  const handleJoinMatch = async (match: RoomMatch) => {
    if (!room) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const joined = await joinRoomMatch(room.code, match.id, profile.playerId);
      onOpenMatch(room, joined);
      showToast('Maç başladı!');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Maça katılınamadı.');
    } finally {
      setBusy(false);
    }
  };

  const handleCancelMatch = async (matchId: string) => {
    if (!room) return;
    try {
      await cancelWaitingMatch(room.code, matchId, profile.playerId);
      showToast('Bekleyen maç iptal edildi');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Maç iptal edilemedi.');
    }
  };

  const handleToggleRoomStatus = async () => {
    if (!room) return;
    try {
      await updateRoomStatus(
        room.code,
        profile.playerId,
        room.status === 'open' ? 'active' : 'finished'
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Durum güncellenemedi.');
    }
  };

  // --- Room Lobby View (Create / Join / My Rooms) ---
  if (!activeRoomCode) {
    return (
      <div className="flex flex-col h-full min-h-0 justify-between gap-3">
        <div className="space-y-3 min-h-0 flex-1 overflow-y-auto moves-scroll pr-0.5">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={onBackToMenu}
              className="flex items-center gap-1.5 text-xs text-[#A89E8E] hover:text-[#EFE9DE] transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Menü
            </button>
            <span
              className="flex items-center gap-1 text-xs font-mono font-semibold text-[#C99B42]"
              title="Şube sabitlenmiştir, değiştirilemez"
            >
              <Lock className="w-3 h-3" />
              {profile.className}
            </span>
          </div>

          <div>
            <h2
              className="text-xl font-semibold text-[#F5EFE3] tracking-tight"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Sınıflar Arası Turnuva
            </h2>
            <p className="text-xs text-[#A89E8E] mt-0.5">
              Oda oluşturun veya 6 haneli kodla katılın.
            </p>
          </div>

          {/* Create / Join Switch */}
          <div className="grid grid-cols-2 gap-1 p-1 bg-[#181613] rounded-lg">
            <button
              type="button"
              onClick={() => {
                setLobbyTab('create');
                setErrorMsg(null);
              }}
              className={`py-1.5 px-2 text-xs font-medium rounded-md transition-colors ${
                lobbyTab === 'create'
                  ? 'bg-[#2E2922] text-[#F5EFE3]'
                  : 'text-[#9F9586] hover:text-[#EFE9DE]'
              }`}
            >
              Oda Oluştur
            </button>
            <button
              type="button"
              onClick={() => {
                setLobbyTab('join');
                setErrorMsg(null);
              }}
              className={`py-1.5 px-2 text-xs font-medium rounded-md transition-colors ${
                lobbyTab === 'join'
                  ? 'bg-[#2E2922] text-[#F5EFE3]'
                  : 'text-[#9F9586] hover:text-[#EFE9DE]'
              }`}
            >
              Odaya Katıl
            </button>
          </div>

          {lobbyTab === 'create' ? (
            <form onSubmit={handleCreateRoom} className="space-y-2.5">
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-[#C8BEAE]">
                  Turnuva Adı (isteğe bağlı)
                </label>
                <input
                  type="text"
                  value={roomTitle}
                  maxLength={50}
                  onChange={(e) => setRoomTitle(e.target.value)}
                  placeholder={`${profile.className} Satranç Turnuvası`}
                  className="w-full px-2.5 py-1.5 text-xs rounded-md bg-[#181613] border border-[#352F27] text-[#EFE9DE] focus:outline-none focus:border-[#C99B42]"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-medium text-[#C8BEAE]">
                  Maç Süresi
                </label>
                <div className="grid grid-cols-4 gap-1 p-1 bg-[#181613] rounded-lg">
                  {[
                    { label: 'Süresiz', val: 0 },
                    { label: '3+2', val: 180 },
                    { label: '5+3', val: 300 },
                    { label: '10 dk', val: 600 },
                  ].map((opt) => (
                    <button
                      key={opt.val}
                      type="button"
                      onClick={() => setTimeControl(opt.val)}
                      className={`py-1 text-[11px] font-medium rounded-md transition-colors ${
                        timeControl === opt.val
                          ? 'bg-[#2E2922] text-[#F5EFE3]'
                          : 'text-[#9F9586] hover:text-[#EFE9DE]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full flex items-center justify-center gap-1.5 py-2 px-4 rounded-lg bg-[#C99B42] hover:bg-[#D7AA52] disabled:opacity-50 text-[#1A1612] text-xs font-semibold transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                {busy ? 'Oluşturuluyor...' : 'Turnuva Odası Oluştur'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleJoinRoom} className="space-y-2.5">
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-[#C8BEAE]">
                  6 Haneli Oda Kodu
                </label>
                <input
                  type="text"
                  value={joinCode}
                  maxLength={6}
                  onChange={(e) =>
                    setJoinCode(normalizeRoomCode(e.target.value))
                  }
                  placeholder="ABC123"
                  className="w-full px-3 py-2 text-sm font-mono tracking-widest uppercase text-center rounded-md bg-[#181613] border border-[#352F27] text-[#F5EFE3] focus:outline-none focus:border-[#C99B42]"
                />
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full py-2 px-4 rounded-lg bg-[#C99B42] hover:bg-[#D7AA52] disabled:opacity-50 text-[#1A1612] text-xs font-semibold transition-colors"
              >
                {busy ? 'Katılınıyor...' : `${profile.className} olarak Katıl`}
              </button>
            </form>
          )}

          {errorMsg && <p className="text-xs text-[#F09A92]">{errorMsg}</p>}

          {/* My Rooms List */}
          {myRooms.length > 0 && (
            <div className="pt-3 border-t border-[#302B24] space-y-1.5">
              <div className="text-[11px] font-medium text-[#9E9484]">
                Katıldığım Odalar
              </div>
              <div className="space-y-1">
                {myRooms.map((r) => (
                  <button
                    key={r.roomId}
                    type="button"
                    onClick={() => onSelectRoom(r.roomId)}
                    className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-md bg-[#181613] hover:bg-[#2A251F] border border-[#302B24] text-left transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-[#EFE9DE] truncate">
                        {r.title}
                      </div>
                      <div className="text-[11px] text-[#9E9484]">
                        {r.hostClass} · {r.myClass}
                      </div>
                    </div>
                    <span className="font-mono text-xs text-[#C99B42] shrink-0">
                      {r.roomId}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // --- Active Room View ---
  const isHost = room?.hostUid === profile.playerId;

  return (
    <div className="flex flex-col h-full min-h-0 justify-between gap-2.5">
      <div className="space-y-2.5 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => onSelectRoom(null)}
            className="flex items-center gap-1 text-xs text-[#A89E8E] hover:text-[#EFE9DE] transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Odalar
          </button>

          <button
            type="button"
            onClick={handleCopyCode}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#181613] border border-[#3B342B] text-xs font-mono text-[#C99B42] hover:border-[#C99B42] transition-colors"
            title="Oda kodunu kopyala"
          >
            <span>{room?.code ?? activeRoomCode}</span>
            {copiedCode ? (
              <Check className="w-3 h-3 text-[#8FB988]" />
            ) : (
              <Copy className="w-3 h-3" />
            )}
          </button>
        </div>

        <div className="pb-2 border-b border-[#302B24]">
          <h2 className="text-base font-semibold text-[#F5EFE3] truncate">
            {room?.title ?? 'Oda yükleniyor...'}
          </h2>
          <p className="text-[11px] text-[#9E9484] mt-0.5">
            {room ? (
              <>
                {room.hostClass} odası · {players.length} katılımcı ·{' '}
                {room.status === 'finished'
                  ? 'Bitti'
                  : room.status === 'active'
                    ? 'Devam ediyor'
                    : 'Açık'}
              </>
            ) : (
              'Bağlanıyor...'
            )}
          </p>
        </div>

        {/* Sub-tabs */}
        <div className="grid grid-cols-3 gap-1 p-1 bg-[#181613] rounded-lg">
          {(
            [
              { id: 'matches', label: 'Maçlar' },
              { id: 'classes', label: 'Sınıflar' },
              { id: 'players', label: 'Şubeler' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setRoomTab(t.id)}
              className={`py-1.5 text-[11px] font-medium rounded-md transition-colors ${
                roomTab === t.id
                  ? 'bg-[#2E2922] text-[#F5EFE3]'
                  : 'text-[#9F9586] hover:text-[#EFE9DE]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {errorMsg && <p className="text-xs text-[#F09A92]">{errorMsg}</p>}
      </div>

      {/* Scrollable Content */}
      <div className="flex-1 min-h-0 overflow-y-auto moves-scroll pr-0.5 space-y-2">
        {roomTab === 'matches' && (
          <>
            {room && room.status !== 'finished' && myPlayer && (
              <button
                type="button"
                onClick={handleCreateMatch}
                disabled={busy}
                className="w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-[#C99B42] hover:bg-[#D7AA52] disabled:opacity-50 text-[#1A1612] text-xs font-semibold transition-colors"
              >
                <Swords className="w-3.5 h-3.5" />
                Yeni Maç Aç
              </button>
            )}

            {matches.length === 0 ? (
              <div className="py-8 text-center text-xs text-[#857C6E]">
                Henüz maç yok. Yukarıdan ilk maçı açabilirsiniz.
              </div>
            ) : (
              <div className="space-y-1.5">
                {matches.map((m) => {
                  const amWhite = m.whiteUid === profile.playerId;
                  const amBlack = m.blackUid === profile.playerId;
                  const isMine = amWhite || amBlack;
                  const isActive = activeMatchId === m.id;
                  const winnerName =
                    m.winnerUid === m.whiteUid
                      ? m.whiteClass
                      : m.winnerUid === m.blackUid
                        ? m.blackClass
                        : '';

                  return (
                    <div
                      key={m.id}
                      className={`p-2.5 rounded-lg border space-y-1.5 ${
                        isActive
                          ? 'bg-[#2E2922] border-[#C99B42]/70'
                          : 'bg-[#181613] border-[#302B24]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-[#EFE9DE] truncate">
                          {m.whiteClass}
                        </span>
                        <span className="text-[10px] text-[#9E9484] whitespace-nowrap shrink-0">
                          {MATCH_STATUS_TR[m.status] ?? m.status}
                        </span>
                      </div>

                      <div className="text-xs text-[#B5AB9B] truncate">
                        {m.blackUid ? m.blackClass : 'Rakip bekleniyor...'}
                      </div>

                      {winnerName && (
                        <div className="text-[11px] text-[#C99B42] truncate">
                          Kazanan: {winnerName}
                        </div>
                      )}

                      <div className="flex items-center gap-1.5 pt-0.5">
                        {m.status === 'waiting' && !amWhite && myPlayer && (
                          <button
                            type="button"
                            onClick={() => handleJoinMatch(m)}
                            disabled={busy}
                            className="flex-1 py-1 px-2.5 rounded bg-[#C99B42] hover:bg-[#D7AA52] text-[#1A1612] text-[11px] font-semibold transition-colors"
                          >
                            Katıl ve Oyna
                          </button>
                        )}
                        {m.status === 'waiting' && amWhite && (
                          <>
                            <button
                              type="button"
                              onClick={() => room && onOpenMatch(room, m)}
                              className="flex-1 py-1 px-2.5 rounded bg-[#2E2922] hover:bg-[#3A342B] text-[#EFE9DE] text-[11px] font-medium transition-colors"
                            >
                              Tahtada Bekle
                            </button>
                            <button
                              type="button"
                              onClick={() => handleCancelMatch(m.id)}
                              aria-label="Maçı iptal et"
                              className="p-1 rounded bg-[#2A251F] hover:bg-[#3E2422] text-[#E5B0AA] transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                        {m.status !== 'waiting' && (
                          <button
                            type="button"
                            onClick={() => room && onOpenMatch(room, m)}
                            className="flex-1 py-1 px-2.5 rounded bg-[#2A251F] hover:bg-[#352F27] text-[#EFE9DE] text-[11px] font-medium border border-[#3B342B] transition-colors"
                          >
                            {isMine && m.status === 'playing'
                              ? 'Oyna'
                              : 'Maçı Gör'}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}

        {roomTab === 'classes' && (
          <div className="space-y-1.5">
            {classStandings.length === 0 ? (
              <p className="py-8 text-center text-xs text-[#857C6E]">
                Henüz sınıf kaydı yok.
              </p>
            ) : (
              classStandings.map((cs, idx) => (
                <div
                  key={cs.className}
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#181613] border border-[#302B24]"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="font-mono text-xs text-[#9E9484] w-4 tabular-nums">
                      {idx + 1}.
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#F5EFE3] truncate">
                        {cs.className}
                      </div>
                      <div className="text-[11px] text-[#9E9484] tabular-nums">
                        {cs.players} katılımcı · {cs.wins}G {cs.draws}B{' '}
                        {cs.losses}M
                      </div>
                    </div>
                  </div>
                  <div className="text-sm font-mono font-semibold text-[#C99B42] tabular-nums shrink-0">
                    {cs.points}p
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {roomTab === 'players' && (
          <div className="space-y-1.5">
            {players.map((p, idx) => (
              <div
                key={p.uid}
                className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#181613] border border-[#302B24]"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="font-mono text-xs text-[#9E9484] w-4 tabular-nums">
                    {idx + 1}.
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#EFE9DE] truncate">
                      {p.className}
                    </div>
                    <div className="text-[11px] text-[#9E9484] tabular-nums">
                      {p.wins}G {p.draws}B {p.losses}M
                    </div>
                  </div>
                </div>
                <span className="text-xs font-mono font-semibold text-[#C99B42] tabular-nums shrink-0">
                  {p.points}p
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Host Controls */}
      {isHost && room && room.status !== 'finished' && (
        <div className="pt-2 border-t border-[#302B24] shrink-0">
          <button
            type="button"
            onClick={handleToggleRoomStatus}
            className="w-full flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-md bg-[#2A251F] hover:bg-[#352F27] text-xs font-medium text-[#EFE9DE] border border-[#3B342B] transition-colors"
          >
            <Trophy className="w-3.5 h-3.5 text-[#C99B42]" />
            {room.status === 'open' ? 'Turnuvayı Başlat' : 'Turnuvayı Bitir'}
          </button>
        </div>
      )}
    </div>
  );
}
