import {
  AdminOverview,
  Announcement,
  BracketSlotId,
  ClassStanding,
  LeagueSnapshot,
  LocalProfile,
  MatchStatus,
  RoomMatch,
  RoomPlayer,
  RoomSnapshot,
  RoomStatus,
  Top6Bracket,
  UserRoomRef,
} from './types';

const PROFILE_KEY = 'satranc_local_profile_v2';
const MY_ROOMS_KEY = 'satranc_my_rooms_v2';

function generatePlayerId(): string {
  const arr = new Uint8Array(8);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(arr);
  } else {
    for (let i = 0; i < arr.length; i++) {
      arr[i] = Math.floor(Math.random() * 256);
    }
  }
  const hex = Array.from(arr)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `p_${hex}`;
}

export function getOrCreateLocalProfile(): LocalProfile | null {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LocalProfile>;
    if (!parsed.playerId || !parsed.displayName || !parsed.className) {
      return null;
    }
    return {
      playerId: parsed.playerId,
      displayName: parsed.displayName,
      className: parsed.className,
    };
  } catch {
    return null;
  }
}

export function saveLocalProfile(className: string): LocalProfile {
  const existing = getOrCreateLocalProfile();
  if (existing) {
    return existing;
  }
  const safeClass = className.trim().slice(0, 24);
  const profile: LocalProfile = {
    playerId: generatePlayerId(),
    displayName: safeClass,
    className: safeClass,
  };
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage errors
  }
  return profile;
}

export function getSavedRooms(): UserRoomRef[] {
  try {
    const raw = localStorage.getItem(MY_ROOMS_KEY);
    if (!raw) return [];
    const list = JSON.parse(raw) as UserRoomRef[];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function rememberRoom(entry: UserRoomRef) {
  try {
    const list = getSavedRooms().filter((r) => r.roomId !== entry.roomId);
    list.unshift(entry);
    localStorage.setItem(MY_ROOMS_KEY, JSON.stringify(list.slice(0, 15)));
  } catch {
    // Ignore storage errors
  }
}

export function normalizeRoomCode(input: string): string {
  return input
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6);
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function apiJson<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options?.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(
      (data as { error?: string }).error || 'Sunucu hatası oluştu.',
      res.status
    );
  }
  return data as T;
}

export async function createTournamentRoom(params: {
  profile: LocalProfile;
  title: string;
  timeControlSeconds: number;
  incrementSeconds: number;
}): Promise<RoomSnapshot> {
  const snap = await apiJson<RoomSnapshot>('/api/rooms', {
    method: 'POST',
    body: JSON.stringify({
      playerId: params.profile.playerId,
      displayName: params.profile.displayName,
      className: params.profile.className,
      title: params.title,
      timeControlSeconds: params.timeControlSeconds,
      incrementSeconds: params.incrementSeconds,
    }),
  });
  rememberRoom({
    roomId: snap.room.code,
    title: snap.room.title,
    hostClass: snap.room.hostClass,
    myClass: params.profile.className,
    joinedAt: Date.now(),
  });
  return snap;
}

export async function joinTournamentRoom(params: {
  profile: LocalProfile;
  code: string;
}): Promise<RoomSnapshot> {
  const code = normalizeRoomCode(params.code);
  const snap = await apiJson<RoomSnapshot>(`/api/rooms/${code}/join`, {
    method: 'POST',
    body: JSON.stringify({
      playerId: params.profile.playerId,
      displayName: params.profile.displayName,
      className: params.profile.className,
    }),
  });
  rememberRoom({
    roomId: snap.room.code,
    title: snap.room.title,
    hostClass: snap.room.hostClass,
    myClass: params.profile.className,
    joinedAt: Date.now(),
  });
  return snap;
}

export async function updateRoomStatus(
  roomCode: string,
  playerId: string,
  status: 'open' | 'active' | 'finished'
): Promise<RoomSnapshot> {
  return apiJson<RoomSnapshot>(`/api/rooms/${roomCode}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ playerId, status }),
  });
}

export function subscribeToRoomStream(
  roomCode: string,
  onSnapshot: (snap: RoomSnapshot) => void,
  onError?: () => void
): () => void {
  const source = new EventSource(`/api/rooms/${roomCode}/stream`);
  source.onmessage = (event) => {
    try {
      const snap = JSON.parse(event.data) as RoomSnapshot;
      onSnapshot(snap);
    } catch {
      // Ignore malformed frame
    }
  };
  source.onerror = () => {
    onError?.();
  };
  return () => {
    source.close();
  };
}

export async function createRoomMatch(
  roomCode: string,
  playerId: string
): Promise<RoomMatch> {
  return apiJson<RoomMatch>(`/api/rooms/${roomCode}/matches`, {
    method: 'POST',
    body: JSON.stringify({ playerId }),
  });
}

export async function joinRoomMatch(
  roomCode: string,
  matchId: string,
  playerId: string
): Promise<RoomMatch> {
  return apiJson<RoomMatch>(`/api/rooms/${roomCode}/matches/${matchId}/join`, {
    method: 'POST',
    body: JSON.stringify({ playerId }),
  });
}

export async function cancelWaitingMatch(
  roomCode: string,
  matchId: string,
  playerId: string
): Promise<void> {
  await apiJson<{ ok: boolean }>(
    `/api/rooms/${roomCode}/matches/${matchId}?playerId=${encodeURIComponent(playerId)}`,
    { method: 'DELETE' }
  );
}

export async function submitMatchMove(params: {
  roomCode: string;
  matchId: string;
  playerId: string;
  uci: string;
  nextTurn: 'w' | 'b';
  status: MatchStatus;
  winnerUid: string;
}): Promise<RoomMatch> {
  return apiJson<RoomMatch>(
    `/api/rooms/${params.roomCode}/matches/${params.matchId}/move`,
    {
      method: 'POST',
      body: JSON.stringify({
        playerId: params.playerId,
        uci: params.uci,
        nextTurn: params.nextTurn,
        status: params.status,
        winnerUid: params.winnerUid,
      }),
    }
  );
}

export async function setMatchDrawOffer(
  roomCode: string,
  matchId: string,
  playerId: string,
  cancel = false
): Promise<RoomMatch> {
  return apiJson<RoomMatch>(
    `/api/rooms/${roomCode}/matches/${matchId}/draw-offer`,
    {
      method: 'POST',
      body: JSON.stringify({ playerId, cancel }),
    }
  );
}

export async function acceptMatchDraw(
  roomCode: string,
  matchId: string,
  playerId: string
): Promise<RoomMatch> {
  return apiJson<RoomMatch>(
    `/api/rooms/${roomCode}/matches/${matchId}/draw-accept`,
    {
      method: 'POST',
      body: JSON.stringify({ playerId }),
    }
  );
}

export async function resignMatch(
  roomCode: string,
  matchId: string,
  playerId: string
): Promise<RoomMatch> {
  return apiJson<RoomMatch>(
    `/api/rooms/${roomCode}/matches/${matchId}/resign`,
    {
      method: 'POST',
      body: JSON.stringify({ playerId }),
    }
  );
}

export function computeClassStandings(players: RoomPlayer[]): ClassStanding[] {
  const map = new Map<string, ClassStanding>();
  for (const p of players) {
    const key = p.className.trim();
    const existing = map.get(key) ?? {
      className: key,
      players: 0,
      wins: 0,
      draws: 0,
      losses: 0,
      points: 0,
    };
    existing.players += 1;
    existing.wins += p.wins;
    existing.draws += p.draws;
    existing.losses += p.losses;
    existing.points += p.points;
    map.set(key, existing);
  }
  return Array.from(map.values()).sort(
    (a, b) => b.points - a.points || b.wins - a.wins
  );
}

export async function registerLeagueClass(profile: LocalProfile): Promise<void> {
  await apiJson<{ ok: boolean }>('/api/league/register', {
    method: 'POST',
    body: JSON.stringify({
      playerId: profile.playerId,
      className: profile.className,
    }),
  });
}

export async function fetchLeagueSnapshot(): Promise<LeagueSnapshot> {
  return apiJson<LeagueSnapshot>('/api/league');
}

export function subscribeToLeagueStream(
  onSnapshot: (snap: LeagueSnapshot) => void,
  onError?: () => void
): () => void {
  const source = new EventSource('/api/league/stream');
  source.onmessage = (event) => {
    try {
      const snap = JSON.parse(event.data) as LeagueSnapshot;
      onSnapshot(snap);
    } catch {
      // Ignore malformed frame
    }
  };
  source.onerror = () => {
    onError?.();
  };
  return () => {
    source.close();
  };
}

// --- Bracket & Admin API ---

function adminHeaders(token: string): Record<string, string> {
  return { Authorization: `Bearer ${token}` };
}

export async function fetchAdminStatus(): Promise<{ configured: boolean }> {
  return apiJson<{ configured: boolean }>('/api/admin/status');
}

export async function adminSetupPassword(password: string): Promise<string> {
  const res = await apiJson<{ token: string }>('/api/admin/setup', {
    method: 'POST',
    body: JSON.stringify({ password }),
  });
  return res.token;
}

export async function adminLogin(password: string): Promise<string> {
  const res = await apiJson<{ token: string }>('/api/admin/login', {
    method: 'POST',
    body: JSON.stringify({ password }),
  });
  return res.token;
}

export async function adminLogout(token: string): Promise<void> {
  await apiJson<{ ok: boolean }>('/api/admin/logout', {
    method: 'POST',
    headers: adminHeaders(token),
  }).catch(() => {
    // Ignore logout failures
  });
}

export async function fetchAdminOverview(
  token: string
): Promise<AdminOverview> {
  return apiJson<AdminOverview>('/api/admin/overview', {
    headers: adminHeaders(token),
  });
}

export async function adminCreateOfficialRoom(
  token: string,
  params: {
    title: string;
    hostClass: string;
    timeControlSeconds: number;
    incrementSeconds: number;
    playerId: string;
  }
): Promise<RoomSnapshot> {
  return apiJson<RoomSnapshot>('/api/admin/tournaments', {
    method: 'POST',
    headers: adminHeaders(token),
    body: JSON.stringify(params),
  });
}

export async function adminUpdateRoomStatus(
  token: string,
  code: string,
  status: RoomStatus
): Promise<RoomSnapshot> {
  return apiJson<RoomSnapshot>(`/api/admin/rooms/${code}/status`, {
    method: 'PATCH',
    headers: adminHeaders(token),
    body: JSON.stringify({ status }),
  });
}

export async function adminDeleteRoom(
  token: string,
  code: string
): Promise<void> {
  await apiJson<{ ok: boolean }>(`/api/admin/rooms/${code}`, {
    method: 'DELETE',
    headers: adminHeaders(token),
  });
}

export async function adminDeleteMatch(
  token: string,
  roomCode: string,
  matchId: string
): Promise<void> {
  await apiJson<{ ok: boolean }>(
    `/api/admin/rooms/${roomCode}/matches/${matchId}`,
    {
      method: 'DELETE',
      headers: adminHeaders(token),
    }
  );
}

export async function adminForceMatchResult(
  token: string,
  roomCode: string,
  matchId: string,
  result: 'white' | 'black' | 'draw'
): Promise<RoomMatch> {
  return apiJson<RoomMatch>(
    `/api/admin/rooms/${roomCode}/matches/${matchId}/result`,
    {
      method: 'POST',
      headers: adminHeaders(token),
      body: JSON.stringify({ result }),
    }
  );
}

export async function adminAdjustLeague(
  token: string,
  params: {
    className: string;
    winsDelta?: number;
    drawsDelta?: number;
    lossesDelta?: number;
  }
): Promise<LeagueSnapshot> {
  const res = await apiJson<{ league: LeagueSnapshot }>(
    '/api/admin/league/adjust',
    {
      method: 'POST',
      headers: adminHeaders(token),
      body: JSON.stringify(params),
    }
  );
  return res.league;
}

export async function adminDeleteLeagueClass(
  token: string,
  className: string
): Promise<LeagueSnapshot> {
  const res = await apiJson<{ league: LeagueSnapshot }>(
    `/api/admin/league/class/${encodeURIComponent(className)}`,
    {
      method: 'DELETE',
      headers: adminHeaders(token),
    }
  );
  return res.league;
}

export async function adminResetLeague(
  token: string,
  archiveLeader: boolean
): Promise<LeagueSnapshot> {
  const res = await apiJson<{ league: LeagueSnapshot }>(
    '/api/admin/league/reset',
    {
      method: 'POST',
      headers: adminHeaders(token),
      body: JSON.stringify({ archiveLeader }),
    }
  );
  return res.league;
}

export async function adminExportBackup(token: string): Promise<unknown> {
  return apiJson<unknown>('/api/admin/export', {
    headers: adminHeaders(token),
  });
}

export async function fetchBracket(): Promise<Top6Bracket | null> {
  const res = await apiJson<{ bracket: Top6Bracket | null }>('/api/bracket');
  return res.bracket;
}

export function subscribeToBracketStream(
  onUpdate: (bracket: Top6Bracket | null) => void
): () => void {
  const source = new EventSource('/api/bracket/stream');
  source.onmessage = (event) => {
    try {
      const data = JSON.parse(event.data) as { bracket: Top6Bracket | null };
      onUpdate(data.bracket);
    } catch {
      // Ignore malformed frame
    }
  };
  return () => {
    source.close();
  };
}

export async function adminCreateBracket(
  token: string,
  params: { title: string; seeds: string[] }
): Promise<Top6Bracket> {
  const res = await apiJson<{ bracket: Top6Bracket }>('/api/admin/bracket', {
    method: 'POST',
    headers: adminHeaders(token),
    body: JSON.stringify(params),
  });
  return res.bracket;
}

export async function adminSetBracketWinner(
  token: string,
  slotId: BracketSlotId,
  winner: string
): Promise<Top6Bracket> {
  const res = await apiJson<{ bracket: Top6Bracket }>(
    `/api/admin/bracket/match/${slotId}/winner`,
    {
      method: 'POST',
      headers: adminHeaders(token),
      body: JSON.stringify({ winner }),
    }
  );
  return res.bracket;
}

export async function adminCreateBracketMatchRoom(
  token: string,
  slotId: BracketSlotId,
  timeControlSeconds = 600,
  incrementSeconds?: number
): Promise<{ bracket: Top6Bracket; roomCode: string }> {
  return apiJson<{ bracket: Top6Bracket; roomCode: string }>(
    `/api/admin/bracket/match/${slotId}/room`,
    {
      method: 'POST',
      headers: adminHeaders(token),
      body: JSON.stringify({ timeControlSeconds, incrementSeconds }),
    }
  );
}

export async function adminClearBracket(token: string): Promise<void> {
  await apiJson<{ ok: boolean }>('/api/admin/bracket', {
    method: 'DELETE',
    headers: adminHeaders(token),
  });
}

// --- Live Announcement API ---

export async function fetchAnnouncement(): Promise<Announcement | null> {
  const res = await apiJson<{ announcement: Announcement | null }>(
    '/api/announcement'
  );
  return res.announcement;
}

export function subscribeToAnnouncementStream(
  onUpdate: (announcement: Announcement | null) => void
): () => void {
  const source = new EventSource('/api/announcement/stream');
  source.onmessage = (event) => {
    try {
      const data = JSON.parse(event.data) as {
        announcement: Announcement | null;
      };
      onUpdate(data.announcement);
    } catch {
      // Ignore malformed frame
    }
  };
  return () => {
    source.close();
  };
}

export async function adminPublishAnnouncement(
  token: string,
  message: string
): Promise<Announcement> {
  const res = await apiJson<{ announcement: Announcement }>(
    '/api/admin/announcement',
    {
      method: 'POST',
      headers: adminHeaders(token),
      body: JSON.stringify({ message }),
    }
  );
  return res.announcement;
}

export async function adminClearAnnouncement(token: string): Promise<void> {
  await apiJson<{ ok: boolean }>('/api/admin/announcement', {
    method: 'DELETE',
    headers: adminHeaders(token),
  });
}

// --- Opening Trainer Password Gate ---

export async function unlockTrainer(password: string): Promise<boolean> {
  const res = await apiJson<{ ok: boolean }>('/api/trainer/unlock', {
    method: 'POST',
    body: JSON.stringify({ password }),
  });
  return Boolean(res.ok);
}
