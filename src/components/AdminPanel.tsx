import {
  ArrowLeft,
  Check,
  Copy,
  Crown,
  Download,
  Eye,
  EyeOff,
  GitBranch,
  History,
  LogOut,
  Medal,
  Megaphone,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Shield,
  Swords,
  Trash2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ApiError,
  adminAdjustLeague,
  adminClearAnnouncement,
  adminClearBracket,
  adminCreateBracket,
  adminCreateBracketMatchRoom,
  adminCreateOfficialRoom,
  adminDeleteLeagueClass,
  adminDeleteMatch,
  adminDeleteRoom,
  adminExportBackup,
  adminForceMatchResult,
  adminLogin,
  adminLogout,
  adminPublishAnnouncement,
  adminResetLeague,
  adminSetBracketWinner,
  adminSetupPassword,
  adminUpdateRoomStatus,
  fetchAdminOverview,
  fetchAdminStatus,
} from '../tournament/service';
import {
  AdminOverview,
  BracketSlotId,
  LocalProfile,
  RoomMatch,
  RoomStatus,
  TournamentRoom,
} from '../tournament/types';
import {
  ALL_IMAM_HATIP_SUBES,
  ALL_STANDARD_SUBES,
} from '../tournament/classes';
import { Top6BracketView } from './Top6Bracket';

// In-memory session token (persists across panel toggles in the same tab, never written to web storage)
let memoryAdminToken: string | null = null;

const MATCH_STATUS_TR: Record<string, string> = {
  waiting: 'Bekliyor',
  playing: 'Canlı',
  checkmate: 'Şah mat',
  stalemate: 'Pat',
  draw_repetition: 'Berabere',
  draw_fifty: 'Berabere',
  draw_insufficient: 'Berabere',
  draw_agreement: 'Berabere',
  resigned: 'Sonuçlandı',
};

const ROOM_STATUS_TR: Record<RoomStatus, string> = {
  open: 'Açık',
  active: 'Aktif',
  finished: 'Bitti',
};

const TIME_PRESETS = [
  { label: 'Süresiz', seconds: 0, inc: 0 },
  { label: '3+2', seconds: 180, inc: 2 },
  { label: '5+3', seconds: 300, inc: 3 },
  { label: '10 dk', seconds: 600, inc: 0 },
  { label: '15+10', seconds: 900, inc: 10 },
];

const ANNOUNCEMENT_TEMPLATES = [
  'Teneffüste maçlar başlıyor! Tüm şubeler hazır olsun.',
  'Final maçı şimdi canlı yayında! Skor tablosundan izleyebilirsiniz.',
  'Lütfen herkes kendi şube odasına giriş yapsın.',
  'Turnuva kayıtları sona erdi. Başarılar dileriz!',
];

interface AdminPanelProps {
  profile: LocalProfile;
  onBackToMenu: () => void;
  onWatchMatch: (room: TournamentRoom, match: RoomMatch) => void;
  onOpenRoomCode: (code: string) => void;
  showToast: (text: string) => void;
}

type AdminTab = 'matches' | 'rooms' | 'league' | 'bracket' | 'announcement';
type MatchFilter = 'all' | 'playing' | 'waiting' | 'finished';

function formatLogTime(ts: number): string {
  try {
    return new Date(ts).toLocaleTimeString('tr-TR', {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export function AdminPanel({
  profile,
  onBackToMenu,
  onWatchMatch,
  onOpenRoomCode,
  showToast,
}: AdminPanelProps) {
  const [token, setToken] = useState<string | null>(() => memoryAdminToken);
  const [authMode, setAuthMode] = useState<'checking' | 'setup' | 'login'>(
    () => (memoryAdminToken ? 'login' : 'checking')
  );
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loginShakeKey, setLoginShakeKey] = useState(0);

  const [tab, setTab] = useState<AdminTab>('matches');
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  // Two-click inline confirmation state (no window.confirm in iframe)
  const [confirmKey, setConfirmKey] = useState<string | null>(null);
  const confirmTimerRef = useRef<number | null>(null);

  const armConfirm = useCallback((key: string, action: () => void) => {
    if (confirmKey === key) {
      if (confirmTimerRef.current !== null) {
        window.clearTimeout(confirmTimerRef.current);
        confirmTimerRef.current = null;
      }
      setConfirmKey(null);
      action();
      return;
    }
    if (confirmTimerRef.current !== null) {
      window.clearTimeout(confirmTimerRef.current);
    }
    setConfirmKey(key);
    confirmTimerRef.current = window.setTimeout(() => {
      setConfirmKey(null);
      confirmTimerRef.current = null;
    }, 3500);
  }, [confirmKey]);

  useEffect(() => {
    return () => {
      if (confirmTimerRef.current !== null) {
        window.clearTimeout(confirmTimerRef.current);
      }
    };
  }, []);

  // Matches filter state
  const [matchFilter, setMatchFilter] = useState<MatchFilter>('all');
  const [matchSearch, setMatchSearch] = useState('');

  // Official tournament form
  const [newTitle, setNewTitle] = useState('Okul Geneli Şampiyona');
  const [newHostLabel, setNewHostLabel] = useState('Okul Geneli');
  const [newTimeControl, setNewTimeControl] = useState(600);

  // League manager state
  const [addClass, setAddClass] = useState('5-A');
  const [archiveLeaderOnReset, setArchiveLeaderOnReset] = useState(true);

  // Top 6 Bracket form
  const [bracketTitle, setBracketTitle] = useState('Dönem Sonu · Son 6');
  const [bracketTimeControl, setBracketTimeControl] = useState(600);
  const [seeds, setSeeds] = useState<string[]>([
    '8-A',
    '7-A',
    '8-B',
    '7-B',
    '6-A',
    '5-A',
  ]);

  // Live announcement form
  const [annText, setAnnText] = useState('');

  const handleAuthError = useCallback((err: unknown): boolean => {
    if (err instanceof ApiError && err.status === 401) {
      memoryAdminToken = null;
      setToken(null);
      setOverview(null);
      setLoginError('Oturum sona erdi. Tekrar giriş yapın.');
      return true;
    }
    return false;
  }, []);

  const loadOverview = useCallback(
    async (activeToken: string, silent = false) => {
      if (!silent) setLoading(true);
      setErrorMsg(null);
      try {
        const data = await fetchAdminOverview(activeToken);
        setOverview(data);
        if (data.announcement && !annText) {
          setAnnText(data.announcement.message);
        }
        if (data.league.standings.length >= 6 && !data.bracket) {
          setSeeds(data.league.standings.slice(0, 6).map((s) => s.className));
        }
      } catch (err) {
        if (!handleAuthError(err)) {
          setErrorMsg(
            err instanceof Error ? err.message : 'Veriler alınamadı.'
          );
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [annText, handleAuthError]
  );

  useEffect(() => {
    if (token) return;
    let active = true;
    setAuthMode('checking');
    fetchAdminStatus()
      .then((res) => {
        if (!active) return;
        setAuthMode(res.configured ? 'login' : 'setup');
      })
      .catch(() => {
        if (!active) return;
        setAuthMode('login');
      });
    return () => {
      active = false;
    };
  }, [token]);

  useEffect(() => {
    if (!token) return;
    loadOverview(token);
    const id = window.setInterval(() => loadOverview(token, true), 10000);
    return () => window.clearInterval(id);
  }, [token, loadOverview]);

  const handleSetupPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = password.trim();
    const cleanConfirm = confirmPassword.trim();
    if (clean.length < 3 || clean.length > 64) {
      setLoginError('Şifre 3 ile 64 karakter arasında olmalıdır.');
      setLoginShakeKey((k) => k + 1);
      return;
    }
    if (clean !== cleanConfirm) {
      setLoginError('Girilen şifreler birbiriyle eşleşmiyor.');
      setLoginShakeKey((k) => k + 1);
      return;
    }
    if (loginBusy) return;
    setLoginBusy(true);
    setLoginError(null);
    try {
      const nextToken = await adminSetupPassword(clean);
      memoryAdminToken = nextToken;
      setToken(nextToken);
      setAuthMode('login');
      setPassword('');
      setConfirmPassword('');
      showToast('Admin şifresi kaydedildi');
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setAuthMode('login');
        setConfirmPassword('');
        setLoginError('Şifre zaten belirlenmiş. Lütfen giriş yapın.');
      } else {
        setLoginError(err instanceof Error ? err.message : 'Şifre kaydedilemedi.');
      }
      setLoginShakeKey((k) => k + 1);
    } finally {
      setLoginBusy(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password.trim() || loginBusy) return;
    setLoginBusy(true);
    setLoginError(null);
    try {
      const nextToken = await adminLogin(password);
      memoryAdminToken = nextToken;
      setToken(nextToken);
      setPassword('');
      showToast('Admin paneli açıldı');
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setAuthMode('setup');
        setLoginError(null);
      } else {
        setLoginError(err instanceof Error ? err.message : 'Şifre hatalı.');
      }
      setLoginShakeKey((k) => k + 1);
    } finally {
      setLoginBusy(false);
    }
  };

  const handleLogout = async () => {
    if (token) {
      await adminLogout(token);
    }
    memoryAdminToken = null;
    setToken(null);
    setOverview(null);
    setConfirmKey(null);
    showToast('Yönetici çıkışı yapıldı');
  };

  const handleCreateOfficial = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    const preset =
      TIME_PRESETS.find((t) => t.seconds === newTimeControl) ?? TIME_PRESETS[3];
    setActionBusy(true);
    setErrorMsg(null);
    try {
      const snap = await adminCreateOfficialRoom(token, {
        title: newTitle.trim() || 'Okul Geneli Şampiyona',
        hostClass: newHostLabel.trim() || 'Okul Geneli',
        timeControlSeconds: preset.seconds,
        incrementSeconds: preset.inc,
        playerId: profile.playerId,
      });
      await loadOverview(token, true);
      showToast(`Resmî oda açıldı: ${snap.room.code}`);
    } catch (err) {
      if (!handleAuthError(err)) {
        setErrorMsg(err instanceof Error ? err.message : 'Oda oluşturulamadı.');
      }
    } finally {
      setActionBusy(false);
    }
  };

  const handleChangeRoomStatus = async (code: string, status: RoomStatus) => {
    if (!token) return;
    setActionBusy(true);
    try {
      await adminUpdateRoomStatus(token, code, status);
      await loadOverview(token, true);
      showToast(`${code}: ${ROOM_STATUS_TR[status]}`);
    } catch (err) {
      if (!handleAuthError(err)) {
        setErrorMsg(err instanceof Error ? err.message : 'Durum değiştirilemedi.');
      }
    } finally {
      setActionBusy(false);
    }
  };

  const handleDeleteRoom = async (code: string) => {
    if (!token) return;
    setActionBusy(true);
    try {
      await adminDeleteRoom(token, code);
      await loadOverview(token, true);
      showToast(`Oda silindi: ${code}`);
    } catch (err) {
      if (!handleAuthError(err)) {
        setErrorMsg(err instanceof Error ? err.message : 'Oda silinemedi.');
      }
    } finally {
      setActionBusy(false);
    }
  };

  const handleDeleteMatch = async (roomCode: string, matchId: string) => {
    if (!token) return;
    setActionBusy(true);
    try {
      await adminDeleteMatch(token, roomCode, matchId);
      await loadOverview(token, true);
      showToast('Maç silindi');
    } catch (err) {
      if (!handleAuthError(err)) {
        setErrorMsg(err instanceof Error ? err.message : 'Maç silinemedi.');
      }
    } finally {
      setActionBusy(false);
    }
  };

  const handleForceResult = async (
    roomCode: string,
    matchId: string,
    result: 'white' | 'black' | 'draw'
  ) => {
    if (!token) return;
    setActionBusy(true);
    try {
      await adminForceMatchResult(token, roomCode, matchId, result);
      await loadOverview(token, true);
      showToast(
        result === 'draw'
          ? 'Maç berabere bitirildi'
          : result === 'white'
            ? 'Beyaz galip ilan edildi'
            : 'Siyah galip ilan edildi'
      );
    } catch (err) {
      if (!handleAuthError(err)) {
        setErrorMsg(err instanceof Error ? err.message : 'Sonuçlandırılamadı.');
      }
    } finally {
      setActionBusy(false);
    }
  };

  const handleAdjustLeague = async (
    className: string,
    deltas: { winsDelta?: number; drawsDelta?: number; lossesDelta?: number }
  ) => {
    if (!token) return;
    setActionBusy(true);
    setErrorMsg(null);
    try {
      const nextLeague = await adminAdjustLeague(token, { className, ...deltas });
      setOverview((prev) => (prev ? { ...prev, league: nextLeague } : prev));
      await loadOverview(token, true);
    } catch (err) {
      if (!handleAuthError(err)) {
        setErrorMsg(err instanceof Error ? err.message : 'Puan güncellenemedi.');
      }
    } finally {
      setActionBusy(false);
    }
  };

  const handleDeleteLeagueClass = async (className: string) => {
    if (!token) return;
    setActionBusy(true);
    try {
      const nextLeague = await adminDeleteLeagueClass(token, className);
      setOverview((prev) => (prev ? { ...prev, league: nextLeague } : prev));
      await loadOverview(token, true);
      showToast(`${className} ligden kaldırıldı`);
    } catch (err) {
      if (!handleAuthError(err)) {
        setErrorMsg(err instanceof Error ? err.message : 'Şube kaldırılamadı.');
      }
    } finally {
      setActionBusy(false);
    }
  };

  const handleResetLeague = async () => {
    if (!token) return;
    setActionBusy(true);
    try {
      const nextLeague = await adminResetLeague(token, archiveLeaderOnReset);
      setOverview((prev) => (prev ? { ...prev, league: nextLeague } : prev));
      await loadOverview(token, true);
      showToast(
        archiveLeaderOnReset
          ? 'Dönem sıfırlandı, lider arşive eklendi'
          : 'Lig puanları sıfırlandı'
      );
    } catch (err) {
      if (!handleAuthError(err)) {
        setErrorMsg(err instanceof Error ? err.message : 'Lig sıfırlanamadı.');
      }
    } finally {
      setActionBusy(false);
    }
  };

  const handleExportBackup = async () => {
    if (!token) return;
    setActionBusy(true);
    try {
      const payload = await adminExportBackup(token);
      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const stamp = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = `satranc-yedek-${stamp}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast('Yedek dosyası indirildi');
    } catch (err) {
      if (!handleAuthError(err)) {
        setErrorMsg(err instanceof Error ? err.message : 'Yedek alınamadı.');
      }
    } finally {
      setActionBusy(false);
    }
  };

  const duplicateSeeds = useMemo(() => {
    const seen = new Set<string>();
    const dupes = new Set<string>();
    for (const s of seeds) {
      const key = s.toLocaleUpperCase('tr');
      if (seen.has(key)) dupes.add(key);
      seen.add(key);
    }
    return dupes;
  }, [seeds]);

  const handleCreateBracket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    if (duplicateSeeds.size > 0) {
      setErrorMsg('Aynı şube birden fazla kez seçilemez.');
      return;
    }
    setActionBusy(true);
    setErrorMsg(null);
    try {
      const next = await adminCreateBracket(token, {
        title: bracketTitle.trim() || 'Dönem Sonu · Son 6',
        seeds,
      });
      setOverview((prev) => (prev ? { ...prev, bracket: next } : prev));
      await loadOverview(token, true);
      showToast('Son 6 şeması yayınlandı');
    } catch (err) {
      if (!handleAuthError(err)) {
        setErrorMsg(err instanceof Error ? err.message : 'Şema oluşturulamadı.');
      }
    } finally {
      setActionBusy(false);
    }
  };

  const handleBracketWinner = async (slotId: BracketSlotId, winner: string) => {
    if (!token) return;
    setActionBusy(true);
    setErrorMsg(null);
    try {
      const next = await adminSetBracketWinner(token, slotId, winner);
      setOverview((prev) => (prev ? { ...prev, bracket: next } : prev));
      await loadOverview(token, true);
      showToast(winner ? `${winner} üst tura çıktı` : 'Sonuç geri alındı');
    } catch (err) {
      if (!handleAuthError(err)) {
        setErrorMsg(err instanceof Error ? err.message : 'Güncellenemedi.');
      }
    } finally {
      setActionBusy(false);
    }
  };

  const handleOpenBracketRoom = async (slotId: BracketSlotId) => {
    if (!token) return;
    const preset =
      TIME_PRESETS.find((t) => t.seconds === bracketTimeControl) ??
      TIME_PRESETS[3];
    setActionBusy(true);
    setErrorMsg(null);
    try {
      const res = await adminCreateBracketMatchRoom(
        token,
        slotId,
        preset.seconds,
        preset.inc
      );
      setOverview((prev) => (prev ? { ...prev, bracket: res.bracket } : prev));
      await loadOverview(token, true);
      showToast(`Maç odası hazır: ${res.roomCode}`);
    } catch (err) {
      if (!handleAuthError(err)) {
        setErrorMsg(err instanceof Error ? err.message : 'Oda açılamadı.');
      }
    } finally {
      setActionBusy(false);
    }
  };

  const handleResetBracket = async () => {
    if (!token) return;
    setActionBusy(true);
    try {
      await adminClearBracket(token);
      setOverview((prev) => (prev ? { ...prev, bracket: null } : prev));
      await loadOverview(token, true);
      showToast('Son 6 şeması sıfırlandı');
    } catch (err) {
      if (!handleAuthError(err)) {
        setErrorMsg(err instanceof Error ? err.message : 'Şema sıfırlanamadı.');
      }
    } finally {
      setActionBusy(false);
    }
  };

  const handlePublishAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    const trimmed = annText.trim();
    if (!trimmed) {
      setErrorMsg('Duyuru metni boş olamaz.');
      return;
    }
    setActionBusy(true);
    setErrorMsg(null);
    try {
      const published = await adminPublishAnnouncement(token, trimmed);
      setOverview((prev) =>
        prev ? { ...prev, announcement: published } : prev
      );
      await loadOverview(token, true);
      showToast('Duyuru tüm tahtalara gönderildi');
    } catch (err) {
      if (!handleAuthError(err)) {
        setErrorMsg(err instanceof Error ? err.message : 'Duyuru gönderilemedi.');
      }
    } finally {
      setActionBusy(false);
    }
  };

  const handleClearAnnouncement = async () => {
    if (!token) return;
    setActionBusy(true);
    try {
      await adminClearAnnouncement(token);
      setOverview((prev) => (prev ? { ...prev, announcement: null } : prev));
      setAnnText('');
      await loadOverview(token, true);
      showToast('Duyuru yayından kaldırıldı');
    } catch (err) {
      if (!handleAuthError(err)) {
        setErrorMsg(err instanceof Error ? err.message : 'Duyuru kaldırılamadı.');
      }
    } finally {
      setActionBusy(false);
    }
  };

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      showToast(`Kod kopyalandı: ${code}`);
      setTimeout(() => setCopiedCode(null), 1500);
    } catch {
      // Ignore clipboard failures
    }
  };

  const allMatches = useMemo(() => {
    if (!overview) return [];
    const list: { room: TournamentRoom; match: RoomMatch }[] = [];
    for (const snap of overview.rooms) {
      for (const m of snap.matches) {
        list.push({ room: snap.room, match: m });
      }
    }
    return list.sort((a, b) => {
      const rank = (s: string) =>
        s === 'playing' ? 0 : s === 'waiting' ? 1 : 2;
      return (
        rank(a.match.status) - rank(b.match.status) ||
        b.match.updatedAt - a.match.updatedAt
      );
    });
  }, [overview]);

  const filteredMatches = useMemo(() => {
    const q = matchSearch.trim().toLocaleLowerCase('tr');
    return allMatches.filter(({ room, match }) => {
      if (matchFilter === 'playing' && match.status !== 'playing') return false;
      if (matchFilter === 'waiting' && match.status !== 'waiting') return false;
      if (
        matchFilter === 'finished' &&
        (match.status === 'playing' || match.status === 'waiting')
      ) {
        return false;
      }
      if (q) {
        const hay = `${room.code} ${room.title} ${match.whiteClass} ${match.blackClass}`.toLocaleLowerCase('tr');
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allMatches, matchFilter, matchSearch]);

  // --- One-Time Setup / Password Login Screen ---
  if (!token) {
    const isSetup = authMode === 'setup';
    const isChecking = authMode === 'checking';

    return (
      <div className="flex flex-col h-full min-h-0 justify-between gap-4">
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={onBackToMenu}
              className="flex items-center gap-1.5 text-xs text-[#A89E8E] hover:text-[#EFE9DE] transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Menü
            </button>
          </div>

          <div className="space-y-1">
            <div className="flex items-center gap-2 text-[#C99B42]">
              <Shield className="w-5 h-5" />
              <span className="text-xs font-semibold uppercase tracking-wider">
                {isSetup ? 'İlk Kurulum' : 'Yönetici Erişimi'}
              </span>
            </div>
            <h2
              className="text-xl font-semibold text-[#F5EFE3]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {isSetup ? 'Admin Şifresini Belirle' : 'Admin Paneli'}
            </h2>
            <p className="text-xs text-[#A89E8E] leading-relaxed">
              {isChecking
                ? 'Yönetici erişimi kontrol ediliyor...'
                : isSetup
                  ? 'Bu şifre sadece Admin Paneli için bir kez belirlenir ve sonraki tüm girişlerde bu şifre istenir.'
                  : 'Turnuvaları, lig puanlarını, Son 6 şemasını ve duyuruları yönetmek için şifre girin.'}
            </p>
          </div>

          {!isChecking && (
            <form
              key={`${authMode}-${loginShakeKey}`}
              onSubmit={isSetup ? handleSetupPassword : handleLogin}
              className={`space-y-3 pt-2 ${loginShakeKey > 0 && loginError ? 'animate-board-shake' : ''}`}
            >
              <div className="space-y-1">
                <label
                  htmlFor="admin-password-input"
                  className="text-[11px] font-medium text-[#C8BEAE]"
                >
                  {isSetup ? 'Yeni Yönetici Şifresi' : 'Yönetici Şifresi'}
                </label>
                <div className="relative">
                  <input
                    id="admin-password-input"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (loginError) setLoginError(null);
                    }}
                    placeholder={isSetup ? 'En az 3 karakter' : 'Şifreyi yazın'}
                    autoFocus
                    autoComplete="off"
                    className="w-full pl-3 pr-9 py-2 rounded-lg bg-[#181613] border border-[#3B342B] text-sm text-[#F5EFE3] focus:outline-none focus:border-[#C99B42]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[#8E8577] hover:text-[#EFE9DE]"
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

              {isSetup && (
                <div className="space-y-1">
                  <label
                    htmlFor="admin-password-confirm"
                    className="text-[11px] font-medium text-[#C8BEAE]"
                  >
                    Şifreyi Tekrar Yazın
                  </label>
                  <input
                    id="admin-password-confirm"
                    type={showPassword ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(e) => {
                      setConfirmPassword(e.target.value);
                      if (loginError) setLoginError(null);
                    }}
                    placeholder="Şifreyi doğrulayın"
                    autoComplete="off"
                    className="w-full px-3 py-2 rounded-lg bg-[#181613] border border-[#3B342B] text-sm text-[#F5EFE3] focus:outline-none focus:border-[#C99B42]"
                  />
                </div>
              )}

              {loginError && (
                <p className="text-xs text-[#F59E9B] bg-[#2D1816] border border-[#8E322D] rounded-md px-2.5 py-1.5">
                  {loginError}
                </p>
              )}

              <button
                type="submit"
                disabled={
                  loginBusy ||
                  !password.trim() ||
                  (isSetup && !confirmPassword.trim())
                }
                className="w-full py-2.5 rounded-lg bg-[#C99B42] hover:bg-[#D7AA52] disabled:opacity-50 text-xs font-semibold text-[#1A1612] transition-colors"
              >
                {loginBusy
                  ? 'Kaydediliyor...'
                  : isSetup
                    ? 'Şifreyi Kaydet ve Giriş Yap'
                    : 'Giriş Yap'}
              </button>
            </form>
          )}
        </div>

        {isSetup && (
          <div className="p-3 rounded-lg bg-[#181613] border border-[#302B24] text-[11px] text-[#A89E8E] leading-relaxed">
            Bu işlem yalnızca bir kez yapılır. Şifrenizi unutmayın.
          </div>
        )}
      </div>
    );
  }

  const stats = overview?.stats;

  // --- Authenticated Admin Panel ---
  return (
    <div className="flex flex-col h-full min-h-0 gap-2.5">
      {/* Header */}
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

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={handleExportBackup}
              disabled={actionBusy}
              className="p-1.5 rounded bg-[#181613] hover:bg-[#2A251F] border border-[#302B24] text-[#C8BEAE] disabled:opacity-40"
              title="JSON yedeği indir"
              aria-label="Yedek indir"
            >
              <Download className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => token && loadOverview(token)}
              className="p-1.5 rounded bg-[#181613] hover:bg-[#2A251F] border border-[#302B24] text-[#C8BEAE]"
              title="Yenile"
              aria-label="Yenile"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`}
              />
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="flex items-center gap-1 px-2 py-1 rounded bg-[#181613] hover:bg-[#3A2220] border border-[#302B24] text-[11px] text-[#E5B0AA]"
              title="Yönetici çıkışı"
            >
              <LogOut className="w-3 h-3" />
              Çıkış
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Shield className="w-4 h-4 text-[#C99B42] shrink-0" />
          <h2
            className="text-lg font-semibold text-[#F5EFE3] truncate"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Admin Paneli
          </h2>
        </div>

        {/* Compact KPI Summary Strip */}
        <div className="grid grid-cols-4 gap-1">
          <div className="px-1.5 py-1.5 rounded-md bg-[#181613] border border-[#302B24] text-center">
            <div className="font-mono text-sm font-bold text-[#8FB988] tabular-nums leading-none">
              {stats?.liveMatches ?? 0}
            </div>
            <div className="text-[9px] text-[#8E8577] mt-0.5 truncate">Canlı Maç</div>
          </div>
          <div className="px-1.5 py-1.5 rounded-md bg-[#181613] border border-[#302B24] text-center">
            <div className="font-mono text-sm font-bold text-[#C99B42] tabular-nums leading-none">
              {stats?.activeRooms ?? 0}
            </div>
            <div className="text-[9px] text-[#8E8577] mt-0.5 truncate">Aktif Oda</div>
          </div>
          <div className="px-1.5 py-1.5 rounded-md bg-[#181613] border border-[#302B24] text-center">
            <div className="font-mono text-sm font-bold text-[#F5EFE3] tabular-nums leading-none">
              {overview?.league.standings.length ?? 0}
            </div>
            <div className="text-[9px] text-[#8E8577] mt-0.5 truncate">Şube</div>
          </div>
          <div className="px-1.5 py-1.5 rounded-md bg-[#181613] border border-[#302B24] text-center">
            <div className="font-mono text-sm font-bold text-[#DEC396] tabular-nums leading-none">
              {stats?.connectedScreens ?? 0}
            </div>
            <div className="text-[9px] text-[#8E8577] mt-0.5 truncate">Ekran</div>
          </div>
        </div>

        {/* 5 Tabs */}
        <div className="grid grid-cols-5 gap-0.5 p-1 bg-[#181613] rounded-lg">
          {(
            [
              { id: 'matches', label: 'Maçlar' },
              { id: 'rooms', label: 'Odalar' },
              { id: 'league', label: 'Lig' },
              { id: 'bracket', label: 'Son 6' },
              { id: 'announcement', label: 'Duyuru' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTab(t.id);
                setErrorMsg(null);
                setConfirmKey(null);
              }}
              className={`py-1.5 text-[10px] font-medium rounded-md transition-colors whitespace-nowrap ${
                tab === t.id
                  ? 'bg-[#2E2922] text-[#F5EFE3]'
                  : 'text-[#9F9586] hover:text-[#EFE9DE]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {errorMsg && (
          <div className="flex items-center justify-between gap-2 text-xs text-[#F59E9B] bg-[#2D1816] border border-[#8E322D] rounded-md px-2.5 py-1.5">
            <span className="min-w-0 break-words">{errorMsg}</span>
            <button
              type="button"
              onClick={() => setErrorMsg(null)}
              className="shrink-0 text-[#F59E9B]/80 hover:text-[#F59E9B]"
              aria-label="Hata mesajını kapat"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Scrollable Tab Content */}
      <div className="flex-1 min-h-0 overflow-y-auto moves-scroll pr-0.5 space-y-2.5">
        {/* === MATCHES TAB === */}
        {tab === 'matches' && (
          <>
            <div className="space-y-1.5">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#7D7364] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={matchSearch}
                  onChange={(e) => setMatchSearch(e.target.value)}
                  placeholder="Şube veya oda kodu ara..."
                  className="w-full pl-8 pr-7 py-1.5 rounded-md bg-[#181613] border border-[#302B24] text-xs text-[#F5EFE3] placeholder:text-[#6E6559] focus:outline-none focus:border-[#C99B42]"
                />
                {matchSearch && (
                  <button
                    type="button"
                    onClick={() => setMatchSearch('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-[#8E8577] hover:text-[#F5EFE3]"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>

              <div className="grid grid-cols-4 gap-1">
                {(
                  [
                    { id: 'all', label: `Tümü (${allMatches.length})` },
                    { id: 'playing', label: `Canlı (${stats?.liveMatches ?? 0})` },
                    { id: 'waiting', label: `Bekleyen (${stats?.waitingMatches ?? 0})` },
                    { id: 'finished', label: `Biten (${stats?.finishedMatches ?? 0})` },
                  ] as { id: MatchFilter; label: string }[]
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setMatchFilter(f.id)}
                    className={`py-1 rounded text-[9px] font-medium border transition-colors whitespace-nowrap ${
                      matchFilter === f.id
                        ? 'bg-[#2E2922] border-[#C99B42]/70 text-[#F5EFE3]'
                        : 'bg-[#181613] border-[#302B24] text-[#9F9586] hover:text-[#EFE9DE]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {filteredMatches.length === 0 ? (
              <div className="text-center py-8 text-xs text-[#857C6E]">
                Bu filtrede maç bulunamadı.
              </div>
            ) : (
              filteredMatches.map(({ room, match }) => {
                const isLive = match.status === 'playing';
                const isWaiting = match.status === 'waiting';
                const delKey = `del_match_${match.id}`;
                const whiteKey = `res_w_${match.id}`;
                const drawKey = `res_d_${match.id}`;
                const blackKey = `res_b_${match.id}`;

                return (
                  <div
                    key={match.id}
                    className="p-2.5 rounded-lg bg-[#181613] border border-[#302B24] space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-[#F5EFE3]">
                          <span className="font-mono">{match.whiteClass}</span>
                          <span className="text-[#8E8577]">vs</span>
                          <span className="font-mono">
                            {match.blackClass || 'Bekleniyor'}
                          </span>
                        </div>
                        <div className="text-[10px] text-[#9E9484] truncate mt-0.5">
                          <span className="font-mono text-[#C99B42]">{room.code}</span>
                          {' · '}
                          {MATCH_STATUS_TR[match.status] ?? match.status}
                          {isLive && (
                            <>
                              {' · '}
                              {match.historyUci.length} hm
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => onWatchMatch(room, match)}
                          className={`flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold transition-colors ${
                            isLive
                              ? 'bg-[#C99B42] hover:bg-[#D7AA52] text-[#1A1612]'
                              : 'bg-[#2A251F] hover:bg-[#352F27] text-[#EFE9DE]'
                          }`}
                        >
                          <Eye className="w-3 h-3" />
                          İzle
                        </button>
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() =>
                            armConfirm(delKey, () =>
                              handleDeleteMatch(room.code, match.id)
                            )
                          }
                          className={`px-1.5 py-1 rounded text-[10px] font-medium border transition-colors ${
                            confirmKey === delKey
                              ? 'bg-[#5A1F1C] border-[#EF4444] text-[#FEE2E2]'
                              : 'bg-[#1F1C18] border-[#302B24] text-[#A89E8E] hover:text-[#F09A92]'
                          }`}
                          title="Maçı sil"
                        >
                          {confirmKey === delKey ? (
                            'Sil?'
                          ) : (
                            <Trash2 className="w-3 h-3" />
                          )}
                        </button>
                      </div>
                    </div>

                    {/* Force-end controls for stuck live matches */}
                    {isLive && (
                      <div className="flex items-center justify-between gap-1.5 pt-1.5 border-t border-[#2A251F]">
                        <span className="text-[10px] text-[#8E8577]">
                          Sonuçlandır:
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={() =>
                              armConfirm(whiteKey, () =>
                                handleForceResult(room.code, match.id, 'white')
                              )
                            }
                            className={`px-2 py-0.5 rounded text-[10px] font-mono font-semibold border transition-colors ${
                              confirmKey === whiteKey
                                ? 'bg-[#C99B42] border-[#C99B42] text-[#1A1612]'
                                : 'bg-[#24201B] border-[#352F27] text-[#F5EFE3] hover:border-[#C99B42]'
                            }`}
                            title={`${match.whiteClass} kazansın`}
                          >
                            {confirmKey === whiteKey ? 'Emin?' : `B`}
                          </button>
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={() =>
                              armConfirm(drawKey, () =>
                                handleForceResult(room.code, match.id, 'draw')
                              )
                            }
                            className={`px-2 py-0.5 rounded text-[10px] font-mono font-semibold border transition-colors ${
                              confirmKey === drawKey
                                ? 'bg-[#C99B42] border-[#C99B42] text-[#1A1612]'
                                : 'bg-[#24201B] border-[#352F27] text-[#DEC396] hover:border-[#C99B42]'
                            }`}
                            title="Berabere bitir"
                          >
                            {confirmKey === drawKey ? 'Emin?' : '='}
                          </button>
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={() =>
                              armConfirm(blackKey, () =>
                                handleForceResult(room.code, match.id, 'black')
                              )
                            }
                            className={`px-2 py-0.5 rounded text-[10px] font-mono font-semibold border transition-colors ${
                              confirmKey === blackKey
                                ? 'bg-[#C99B42] border-[#C99B42] text-[#1A1612]'
                                : 'bg-[#24201B] border-[#352F27] text-[#F5EFE3] hover:border-[#C99B42]'
                            }`}
                            title={`${match.blackClass} kazansın`}
                          >
                            {confirmKey === blackKey ? 'Emin?' : `S`}
                          </button>
                        </div>
                      </div>
                    )}

                    {isWaiting && (
                      <div className="text-[10px] text-[#C99B42]/80">
                        İkinci oyuncu bekleniyor...
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </>
        )}

        {/* === ROOMS TAB === */}
        {tab === 'rooms' && (
          <div className="space-y-3">
            <form
              onSubmit={handleCreateOfficial}
              className="p-3 rounded-lg bg-[#181613] border border-[#352F27] space-y-2"
            >
              <div className="text-xs font-semibold text-[#F5EFE3] flex items-center gap-1.5">
                <Swords className="w-3.5 h-3.5 text-[#C99B42]" />
                Resmî Turnuva Odası Aç
              </div>
              <input
                type="text"
                value={newTitle}
                maxLength={50}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Turnuva başlığı"
                className="w-full px-2.5 py-1.5 text-xs rounded bg-[#211E1A] border border-[#352F27] text-[#F5EFE3] focus:outline-none focus:border-[#C99B42]"
              />
              <input
                type="text"
                value={newHostLabel}
                maxLength={24}
                onChange={(e) => setNewHostLabel(e.target.value)}
                placeholder="Etiket (ör. Okul Geneli)"
                className="w-full px-2.5 py-1.5 text-xs rounded bg-[#211E1A] border border-[#352F27] text-[#F5EFE3] focus:outline-none focus:border-[#C99B42]"
              />
              <div className="grid grid-cols-5 gap-1">
                {TIME_PRESETS.map((opt) => (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() => setNewTimeControl(opt.seconds)}
                    className={`py-1 text-[10px] font-medium rounded border transition-colors ${
                      newTimeControl === opt.seconds
                        ? 'bg-[#2E2922] border-[#C99B42] text-[#F5EFE3]'
                        : 'bg-[#211E1A] border-[#302B24] text-[#9F9586]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <button
                type="submit"
                disabled={actionBusy}
                className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded bg-[#C99B42] hover:bg-[#D7AA52] disabled:opacity-50 text-xs font-semibold text-[#1A1612]"
              >
                <Plus className="w-3.5 h-3.5" />
                Oda Oluştur
              </button>
            </form>

            <div className="space-y-1.5">
              {!overview || overview.rooms.length === 0 ? (
                <div className="text-center py-6 text-xs text-[#857C6E]">
                  Henüz oda yok.
                </div>
              ) : (
                overview.rooms.map((snap) => {
                  const delKey = `del_room_${snap.room.code}`;
                  const liveCount = snap.matches.filter(
                    (m) => m.status === 'playing'
                  ).length;

                  return (
                    <div
                      key={snap.room.code}
                      className="p-2.5 rounded-lg bg-[#181613] border border-[#302B24] space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[#F5EFE3] truncate">
                            {snap.room.title}
                          </div>
                          <div className="text-[10px] text-[#9E9484] flex items-center gap-1.5 flex-wrap mt-0.5">
                            <span className="font-mono text-[#C99B42]">
                              {snap.room.code}
                            </span>
                            <span>·</span>
                            <span>{snap.players.length} oyuncu</span>
                            <span>·</span>
                            <span>{snap.matches.length} maç</span>
                            {liveCount > 0 && (
                              <span className="text-[#8FB988] font-semibold">
                                ({liveCount} canlı)
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleCopyCode(snap.room.code)}
                            className="p-1 rounded bg-[#24201B] text-[#C8BEAE] hover:text-[#F5EFE3]"
                            title="Kodu kopyala"
                          >
                            {copiedCode === snap.room.code ? (
                              <Check className="w-3 h-3 text-[#8FB988]" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenRoomCode(snap.room.code)}
                            className="px-2 py-1 rounded bg-[#2A251F] hover:bg-[#352F27] text-[10px] font-medium text-[#EFE9DE]"
                          >
                            Gir
                          </button>
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={() =>
                              armConfirm(delKey, () =>
                                handleDeleteRoom(snap.room.code)
                              )
                            }
                            className={`px-1.5 py-1 rounded text-[10px] font-medium border transition-colors ${
                              confirmKey === delKey
                                ? 'bg-[#5A1F1C] border-[#EF4444] text-[#FEE2E2]'
                                : 'bg-[#24201B] border-[#302B24] text-[#E5B0AA] hover:bg-[#4A2220]'
                            }`}
                            title="Odayı sil"
                          >
                            {confirmKey === delKey ? (
                              'Sil?'
                            ) : (
                              <Trash2 className="w-3 h-3" />
                            )}
                          </button>
                        </div>
                      </div>

                      {/* Room status switcher */}
                      <div className="grid grid-cols-3 gap-1">
                        {(['open', 'active', 'finished'] as RoomStatus[]).map(
                          (st) => (
                            <button
                              key={st}
                              type="button"
                              disabled={actionBusy || snap.room.status === st}
                              onClick={() =>
                                handleChangeRoomStatus(snap.room.code, st)
                              }
                              className={`py-1 rounded text-[10px] font-medium border transition-colors ${
                                snap.room.status === st
                                  ? st === 'finished'
                                    ? 'bg-[#3D2422] border-[#8A3B36] text-[#F7B7B2]'
                                    : st === 'active'
                                      ? 'bg-[#2B3723] border-[#6A994E] text-[#D7F0C2]'
                                      : 'bg-[#2E2922] border-[#C99B42] text-[#F5EFE3]'
                                  : 'bg-[#211E1A] border-[#2C2721] text-[#8E8577] hover:text-[#EFE9DE]'
                              }`}
                            >
                              {ROOM_STATUS_TR[st]}
                            </button>
                          )
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* === LEAGUE MANAGEMENT TAB === */}
        {tab === 'league' && overview && (
          <div className="space-y-3">
            <div className="p-2.5 rounded-lg bg-[#181613] border border-[#352F27] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-semibold text-[#F5EFE3] flex items-center gap-1.5">
                  <Medal className="w-3.5 h-3.5 text-[#C99B42]" />
                  Şube Ekle / Puan Yönetimi
                </div>
                <span className="text-[10px] font-mono text-[#9E9484]">
                  {overview.league.totalMatches} maç
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <select
                  value={addClass}
                  onChange={(e) => setAddClass(e.target.value)}
                  className="flex-1 px-2 py-1.5 rounded bg-[#211E1A] border border-[#352F27] text-xs font-mono text-[#F5EFE3] focus:outline-none focus:border-[#C99B42]"
                >
                  <optgroup label="Ortaokul">
                    {ALL_STANDARD_SUBES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="İmam Hatip">
                    {ALL_IMAM_HATIP_SUBES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </optgroup>
                </select>
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => handleAdjustLeague(addClass, { winsDelta: 0 })}
                  className="px-2.5 py-1.5 rounded bg-[#2E2922] hover:bg-[#3A332A] border border-[#C99B42]/60 text-[11px] font-semibold text-[#F5EFE3] whitespace-nowrap"
                >
                  + Ekle
                </button>
              </div>
            </div>

            {overview.league.standings.length === 0 ? (
              <div className="text-center py-6 text-xs text-[#857C6E]">
                Lig tablosunda henüz şube yok.
              </div>
            ) : (
              <div className="space-y-1.5">
                {overview.league.standings.map((row, idx) => {
                  const delKey = `del_cls_${row.className}`;
                  return (
                    <div
                      key={row.className}
                      className="p-2 rounded-lg bg-[#181613] border border-[#302B24] space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-mono text-[11px] text-[#8E8577] w-4">
                            {idx + 1}.
                          </span>
                          <span className="font-mono text-xs font-bold text-[#F5EFE3]">
                            {row.className}
                          </span>
                          {idx === 0 && row.points > 0 && (
                            <Crown className="w-3 h-3 text-[#C99B42] shrink-0" />
                          )}
                          <span className="text-[10px] font-mono text-[#9E9484]">
                            {row.wins}G {row.draws}B {row.losses}M
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="font-mono text-xs font-bold text-[#C99B42] tabular-nums">
                            {row.points}p
                          </span>
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={() =>
                              armConfirm(delKey, () =>
                                handleDeleteLeagueClass(row.className)
                              )
                            }
                            className={`px-1 py-0.5 rounded text-[9px] border ${
                              confirmKey === delKey
                                ? 'bg-[#5A1F1C] border-[#EF4444] text-[#FEE2E2]'
                                : 'bg-[#211E1A] border-[#302B24] text-[#8E8577] hover:text-[#F09A92]'
                            }`}
                            title="Şubeyi kaldır"
                          >
                            {confirmKey === delKey ? (
                              'Sil?'
                            ) : (
                              <Trash2 className="w-3 h-3" />
                            )}
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-4 gap-1">
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() =>
                            handleAdjustLeague(row.className, { winsDelta: 1 })
                          }
                          className="py-1 rounded bg-[#232F1D] hover:bg-[#2F4026] border border-[#4E6E3B] text-[10px] font-semibold text-[#C8E6B0]"
                        >
                          +1 G
                        </button>
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() =>
                            handleAdjustLeague(row.className, { drawsDelta: 1 })
                          }
                          className="py-1 rounded bg-[#2B261E] hover:bg-[#3A3226] border border-[#6E5C3E] text-[10px] font-semibold text-[#E8CFA0]"
                        >
                          +1 B
                        </button>
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() =>
                            handleAdjustLeague(row.className, { lossesDelta: 1 })
                          }
                          className="py-1 rounded bg-[#2F201E] hover:bg-[#412A27] border border-[#74403B] text-[10px] font-semibold text-[#F0B5AE]"
                        >
                          +1 M
                        </button>
                        <button
                          type="button"
                          disabled={actionBusy || row.wins === 0}
                          onClick={() =>
                            handleAdjustLeague(row.className, { winsDelta: -1 })
                          }
                          className="py-1 rounded bg-[#211E1A] hover:bg-[#2C2721] disabled:opacity-35 border border-[#352F27] text-[10px] font-medium text-[#A89E8E]"
                        >
                          -1 G
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Season Reset */}
            <div className="p-2.5 rounded-lg bg-[#181613] border border-[#3D2A26] space-y-2">
              <div className="text-xs font-semibold text-[#F5EFE3] flex items-center gap-1.5">
                <RotateCcw className="w-3.5 h-3.5 text-[#E5B0AA]" />
                Dönem Sıfırlama ({overview.league.termLabel})
              </div>
              <label className="flex items-center gap-2 text-[11px] text-[#CFC6B8] cursor-pointer">
                <input
                  type="checkbox"
                  checked={archiveLeaderOnReset}
                  onChange={(e) => setArchiveLeaderOnReset(e.target.checked)}
                  className="accent-[#C99B42]"
                />
                Lideri şampiyon olarak arşive kaydet
              </label>
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => armConfirm('reset_league', handleResetLeague)}
                className={`w-full py-1.5 rounded text-xs font-semibold border transition-colors ${
                  confirmKey === 'reset_league'
                    ? 'bg-[#8E2823] border-[#EF4444] text-white'
                    : 'bg-[#2A201E] hover:bg-[#3A2824] border-[#6D3B37] text-[#F0B5AE]'
                }`}
              >
                {confirmKey === 'reset_league'
                  ? 'Emin misin? Tekrar dokun!'
                  : 'Dönem Puanlarını Sıfırla'}
              </button>
            </div>
          </div>
        )}

        {/* === TOP 6 BRACKET TAB === */}
        {tab === 'bracket' && (
          <div className="space-y-3">
            {overview?.bracket ? (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-md bg-[#181613] border border-[#302B24]">
                  <span className="text-[10px] text-[#A89E8E]">
                    Maç odası süresi:
                  </span>
                  <div className="flex items-center gap-1">
                    {TIME_PRESETS.slice(1, 5).map((opt) => (
                      <button
                        key={opt.label}
                        type="button"
                        onClick={() => setBracketTimeControl(opt.seconds)}
                        className={`px-1.5 py-0.5 rounded text-[10px] font-medium border ${
                          bracketTimeControl === opt.seconds
                            ? 'bg-[#2E2922] border-[#C99B42] text-[#F5EFE3]'
                            : 'bg-[#211E1A] border-[#302B24] text-[#8E8577]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <Top6BracketView
                  bracket={overview.bracket}
                  isAdmin
                  onSelectWinner={handleBracketWinner}
                  onOpenMatchRoom={handleOpenBracketRoom}
                  onJoinRoomCode={onOpenRoomCode}
                />

                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => armConfirm('reset_bracket', handleResetBracket)}
                  className={`w-full py-1.5 rounded border text-xs font-medium transition-colors ${
                    confirmKey === 'reset_bracket'
                      ? 'bg-[#5A1F1C] border-[#EF4444] text-[#FEE2E2] font-semibold'
                      : 'bg-[#181613] hover:bg-[#3A2220] border-[#352F27] text-[#E5B0AA]'
                  }`}
                >
                  {confirmKey === 'reset_bracket'
                    ? 'Şema silinecek! Emin misin?'
                    : 'Şemayı Sıfırla / Yeniden Oluştur'}
                </button>
              </div>
            ) : (
              <form
                onSubmit={handleCreateBracket}
                className="p-3 rounded-lg bg-[#181613] border border-[#352F27] space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#F5EFE3] flex items-center gap-1.5">
                    <GitBranch className="w-3.5 h-3.5 text-[#C99B42]" />
                    Son 6 Şeması Oluştur
                  </span>
                  {overview && overview.league.standings.length >= 6 && (
                    <button
                      type="button"
                      onClick={() =>
                        setSeeds(
                          overview.league.standings
                            .slice(0, 6)
                            .map((s) => s.className)
                        )
                      }
                      className="text-[10px] text-[#C99B42] hover:underline"
                    >
                      Ligden doldur
                    </button>
                  )}
                </div>

                <input
                  type="text"
                  value={bracketTitle}
                  maxLength={50}
                  onChange={(e) => setBracketTitle(e.target.value)}
                  placeholder="Şema başlığı"
                  className="w-full px-2.5 py-1.5 text-xs rounded bg-[#211E1A] border border-[#352F27] text-[#F5EFE3] focus:outline-none focus:border-[#C99B42]"
                />

                <div className="grid grid-cols-2 gap-1.5">
                  {seeds.map((val, idx) => {
                    const isDup = duplicateSeeds.has(val.toLocaleUpperCase('tr'));
                    return (
                      <div key={idx} className="space-y-0.5">
                        <label
                          className={`text-[10px] font-mono ${
                            isDup ? 'text-[#F59E9B]' : 'text-[#9E9484]'
                          }`}
                        >
                          #{idx + 1} {idx < 2 ? '(BAY)' : ''}
                          {isDup ? ' · Tekrar!' : ''}
                        </label>
                        <select
                          value={val}
                          onChange={(e) => {
                            const next = [...seeds];
                            next[idx] = e.target.value;
                            setSeeds(next);
                          }}
                          className={`w-full px-2 py-1.5 rounded bg-[#211E1A] border text-xs font-mono text-[#F5EFE3] focus:outline-none ${
                            isDup
                              ? 'border-[#EF4444]'
                              : 'border-[#352F27] focus:border-[#C99B42]'
                          }`}
                        >
                          <optgroup label="Ortaokul">
                            {ALL_STANDARD_SUBES.map((s) => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            ))}
                          </optgroup>
                          <optgroup label="İmam Hatip">
                            {ALL_IMAM_HATIP_SUBES.map((s) => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            ))}
                          </optgroup>
                        </select>
                      </div>
                    );
                  })}
                </div>

                {duplicateSeeds.size > 0 && (
                  <p className="text-[11px] text-[#F59E9B]">
                    6 farklı şube seçmelisiniz.
                  </p>
                )}

                <p className="text-[10px] text-[#8E8577]">
                  #1 ve #2 doğrudan yarı finale kalır. ÇF: #4 vs #5 ve #3 vs #6.
                </p>

                <button
                  type="submit"
                  disabled={actionBusy || duplicateSeeds.size > 0}
                  className="w-full py-2 rounded bg-[#C99B42] hover:bg-[#D7AA52] disabled:opacity-45 text-xs font-semibold text-[#1A1612]"
                >
                  Şemayı Yayınla
                </button>
              </form>
            )}
          </div>
        )}

        {/* === ANNOUNCEMENT & AUDIT LOG TAB === */}
        {tab === 'announcement' && (
          <div className="space-y-3">
            <form
              onSubmit={handlePublishAnnouncement}
              className="p-3 rounded-lg bg-[#181613] border border-[#352F27] space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#F5EFE3] flex items-center gap-1.5">
                  <Megaphone className="w-3.5 h-3.5 text-[#C99B42]" />
                  Canlı Duyuru Gönder
                </span>
                <span className="text-[10px] font-mono text-[#8E8577]">
                  {annText.length}/240
                </span>
              </div>

              <textarea
                value={annText}
                onChange={(e) => setAnnText(e.target.value)}
                maxLength={240}
                rows={3}
                placeholder="Tüm akıllı tahtalarda görünecek kısa mesaj..."
                className="w-full px-2.5 py-2 text-xs rounded-md bg-[#211E1A] border border-[#352F27] text-[#F5EFE3] focus:outline-none focus:border-[#C99B42] resize-none"
              />

              {/* Quick Templates */}
              <div className="space-y-1">
                <div className="text-[10px] text-[#8E8577]">Hızlı Şablonlar:</div>
                <div className="flex flex-wrap gap-1">
                  {ANNOUNCEMENT_TEMPLATES.map((tpl, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => setAnnText(tpl)}
                      className="px-2 py-1 rounded bg-[#211E1A] hover:bg-[#2E2922] border border-[#302B24] text-[10px] text-[#CFC6B8] text-left"
                    >
                      {tpl.slice(0, 26)}…
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="submit"
                disabled={actionBusy || !annText.trim()}
                className="w-full flex items-center justify-center gap-1.5 py-2 rounded-md bg-[#C99B42] hover:bg-[#D7AA52] disabled:opacity-50 text-xs font-semibold text-[#1A1612] transition-colors"
              >
                <Megaphone className="w-3.5 h-3.5" />
                Tüm Tahtalarda Yayınla
              </button>
            </form>

            {overview?.announcement && (
              <div className="p-3 rounded-lg bg-[#241F19] border border-[#C99B42]/60 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[#C99B42]">
                    Yayındaki Duyuru
                  </span>
                  <span className="text-[10px] font-mono text-[#9E9484]">
                    {formatLogTime(overview.announcement.updatedAt)}
                  </span>
                </div>
                <p className="text-xs text-[#F7F1E5] leading-relaxed break-words">
                  {overview.announcement.message}
                </p>
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() =>
                    armConfirm('clear_ann', handleClearAnnouncement)
                  }
                  className={`w-full flex items-center justify-center gap-1.5 py-1.5 rounded border text-xs font-medium transition-colors ${
                    confirmKey === 'clear_ann'
                      ? 'bg-[#5A1F1C] border-[#EF4444] text-[#FEE2E2] font-semibold'
                      : 'bg-[#181613] hover:bg-[#3A2220] border-[#352F27] text-[#E5B0AA]'
                  }`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {confirmKey === 'clear_ann'
                    ? 'Emin misin? Kaldır'
                    : 'Duyuruyu Yayından Kaldır'}
                </button>
              </div>
            )}

            {/* Recent Admin Activity Log */}
            <div className="p-2.5 rounded-lg bg-[#181613] border border-[#302B24] space-y-1.5">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#DEC396]">
                <History className="w-3.5 h-3.5 text-[#C99B42]" />
                Son Yönetici İşlemleri
              </div>
              {!overview || !overview.logs || overview.logs.length === 0 ? (
                <p className="text-[11px] text-[#857C6E]">
                  Henüz işlem kaydı yok.
                </p>
              ) : (
                <div className="space-y-1 max-h-[160px] overflow-y-auto moves-scroll pr-1">
                  {overview.logs.slice(0, 15).map((entry) => (
                    <div
                      key={entry.id}
                      className="flex items-start gap-2 text-[10px] leading-snug border-b border-[#26221C] pb-1 last:border-b-0 last:pb-0"
                    >
                      <span className="font-mono text-[#8E8577] shrink-0">
                        {formatLogTime(entry.timestamp)}
                      </span>
                      <span className="text-[#CFC6B8] break-words min-w-0">
                        {entry.message}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
