import express, { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { createServer as createViteServer } from 'vite';

type RoomStatus = 'open' | 'active' | 'finished';
type MatchStatus =
  | 'waiting'
  | 'playing'
  | 'checkmate'
  | 'stalemate'
  | 'draw_repetition'
  | 'draw_fifty'
  | 'draw_insufficient'
  | 'draw_agreement'
  | 'resigned';

interface Room {
  code: string;
  title: string;
  hostClass: string;
  hostUid: string;
  hostName: string;
  timeControlSeconds: number;
  incrementSeconds: number;
  status: RoomStatus;
  participantCount: number;
  createdAt: number;
  updatedAt: number;
}

interface RoomPlayer {
  uid: string;
  roomId: string;
  displayName: string;
  className: string;
  wins: number;
  draws: number;
  losses: number;
  points: number;
  joinedAt: number;
}

interface RoomMatch {
  id: string;
  roomId: string;
  whiteUid: string;
  whiteName: string;
  whiteClass: string;
  blackUid: string;
  blackName: string;
  blackClass: string;
  status: MatchStatus;
  winnerUid: string;
  turn: 'w' | 'b';
  historyUci: string[];
  lastMoveUci: string;
  drawOfferBy: string;
  resultsRecorded: boolean;
  createdAt: number;
  updatedAt: number;
}

interface StoredRoomBundle {
  room: Room;
  players: Record<string, RoomPlayer>;
  matches: Record<string, RoomMatch>;
}

interface LeagueClassData {
  className: string;
  wins: number;
  draws: number;
  losses: number;
  points: number;
  playerIds: string[];
}

interface SeasonChampion {
  termId: string;
  termLabel: string;
  championClass: string;
  points: number;
  wins: number;
  draws: number;
  losses: number;
  crownedAt: number;
}

interface StoredLeague {
  termId: string;
  termLabel: string;
  endsAt: number;
  totalMatches: number;
  classes: Record<string, LeagueClassData>;
  champions: SeasonChampion[];
}

type BracketSlotId = 'qf1' | 'qf2' | 'sf1' | 'sf2' | 'final';

interface BracketSlot {
  id: BracketSlotId;
  round: 'qf' | 'sf' | 'final';
  label: string;
  a: string;
  b: string;
  winner: string;
  roomCode: string;
}

interface Top6Bracket {
  title: string;
  seeds: string[];
  slots: Record<BracketSlotId, BracketSlot>;
  champion: string;
  updatedAt: number;
}

interface Announcement {
  id: string;
  message: string;
  updatedAt: number;
}

interface AdminLogEntry {
  id: string;
  action: string;
  message: string;
  timestamp: number;
}

interface StoredAdminAuth {
  salt: string;
  hash: string;
  createdAt: number;
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const DATA_FILE = path.join(DATA_DIR, 'tournaments.json');
const LEAGUE_FILE = path.join(DATA_DIR, 'league.json');
const BRACKET_FILE = path.join(DATA_DIR, 'bracket.json');
const ANNOUNCEMENT_FILE = path.join(DATA_DIR, 'announcement.json');
const ADMIN_LOG_FILE = path.join(DATA_DIR, 'admin_logs.json');
const ADMIN_AUTH_FILE = path.join(DATA_DIR, 'admin_auth.json');

const ENV_ADMIN_PASSWORD = (process.env.ADMIN_PASSWORD || '').trim().normalize('NFC');
const TRAINER_PASSWORD = (process.env.TRAINER_PASSWORD || 'wasd').normalize('NFC');
const ADMIN_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_ADMIN_TOKENS = 50;
const adminTokens = new Map<string, number>();

const authAttempts = new Map<
  string,
  { count: number; resetAt: number; lockedUntil: number }
>();

const rooms = new Map<string, StoredRoomBundle>();
const roomStreams = new Map<string, Set<Response>>();
const leagueStreams = new Set<Response>();
const bracketStreams = new Set<Response>();
const announcementStreams = new Set<Response>();
let bracket: Top6Bracket | null = null;
let announcement: Announcement | null = null;
let adminLogs: AdminLogEntry[] = [];
let adminAuth: StoredAdminAuth | null = null;

function addAdminLog(action: string, message: string) {
  adminLogs.unshift({
    id: `log_${crypto.randomBytes(4).toString('hex')}`,
    action,
    message: message.slice(0, 180),
    timestamp: Date.now(),
  });
  if (adminLogs.length > 40) {
    adminLogs = adminLogs.slice(0, 40);
  }
}

function pruneAdminTokens() {
  const now = Date.now();
  for (const [tok, exp] of adminTokens.entries()) {
    if (exp <= now) adminTokens.delete(tok);
  }
  while (adminTokens.size >= MAX_ADMIN_TOKENS) {
    const oldest = adminTokens.keys().next().value;
    if (!oldest) break;
    adminTokens.delete(oldest);
  }
}

function getClientKey(req: Request, scope: string): string {
  const rawIp =
    (typeof req.headers['x-forwarded-for'] === 'string'
      ? req.headers['x-forwarded-for'].split(',')[0].trim()
      : req.socket.remoteAddress) || 'local';
  return `${scope}:${rawIp}`;
}

function checkRateLimit(key: string): number {
  const now = Date.now();
  const entry = authAttempts.get(key);
  if (!entry) return 0;
  if (entry.lockedUntil > now) {
    return Math.ceil((entry.lockedUntil - now) / 1000);
  }
  if (entry.resetAt <= now) {
    authAttempts.delete(key);
    return 0;
  }
  return 0;
}

function recordFailedAuth(key: string) {
  const now = Date.now();
  const entry = authAttempts.get(key);
  if (!entry || entry.resetAt <= now) {
    authAttempts.set(key, { count: 1, resetAt: now + 120_000, lockedUntil: 0 });
    return;
  }
  entry.count += 1;
  if (entry.count >= 8) {
    entry.lockedUntil = now + 30_000;
    entry.count = 0;
    entry.resetAt = now + 120_000;
  }
}

function clearAuthAttempts(key: string) {
  authAttempts.delete(key);
}

function hasOwn(obj: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function broadcastAnnouncement() {
  if (announcementStreams.size === 0) return;
  const payload = `data: ${JSON.stringify({ announcement })}\n\n`;
  for (const res of announcementStreams) {
    try {
      res.write(payload);
    } catch {
      announcementStreams.delete(res);
    }
  }
}

function broadcastBracket() {
  if (bracketStreams.size === 0) return;
  const payload = `data: ${JSON.stringify({ bracket })}\n\n`;
  for (const res of bracketStreams) {
    try {
      res.write(payload);
    } catch {
      bracketStreams.delete(res);
    }
  }
}

function buildTop6Bracket(title: string, seeds: string[]): Top6Bracket {
  const [s1, s2, s3, s4, s5, s6] = seeds;
  return {
    title,
    seeds: [s1, s2, s3, s4, s5, s6],
    slots: {
      qf1: {
        id: 'qf1',
        round: 'qf',
        label: 'Çeyrek Final 1',
        a: s3,
        b: s6,
        winner: '',
        roomCode: '',
      },
      qf2: {
        id: 'qf2',
        round: 'qf',
        label: 'Çeyrek Final 2',
        a: s4,
        b: s5,
        winner: '',
        roomCode: '',
      },
      sf1: {
        id: 'sf1',
        round: 'sf',
        label: 'Yarı Final 1',
        a: s1,
        b: '',
        winner: '',
        roomCode: '',
      },
      sf2: {
        id: 'sf2',
        round: 'sf',
        label: 'Yarı Final 2',
        a: s2,
        b: '',
        winner: '',
        roomCode: '',
      },
      final: {
        id: 'final',
        round: 'final',
        label: 'Final',
        a: '',
        b: '',
        winner: '',
        roomCode: '',
      },
    },
    champion: '',
    updatedAt: Date.now(),
  };
}

function isAdminConfigured(): boolean {
  return Boolean(ENV_ADMIN_PASSWORD || adminAuth);
}

function hashAdminPassword(plain: string): StoredAdminAuth {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto
    .scryptSync(plain.trim().normalize('NFC'), salt, 64)
    .toString('hex');
  return { salt, hash, createdAt: Date.now() };
}

function saveAdminAuthAtomic(auth: StoredAdminAuth) {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmp = `${ADMIN_AUTH_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(auth), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmp, ADMIN_AUTH_FILE);
}

function verifyAdminPassword(candidate: unknown): boolean {
  if (typeof candidate !== 'string') return false;
  const normalized = candidate.trim().normalize('NFC');
  if (!normalized) return false;
  if (ENV_ADMIN_PASSWORD) {
    const a = Buffer.from(normalized, 'utf8');
    const b = Buffer.from(ENV_ADMIN_PASSWORD, 'utf8');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  }
  if (!adminAuth) return false;
  try {
    const derived = crypto.scryptSync(normalized, adminAuth.salt, 64);
    const stored = Buffer.from(adminAuth.hash, 'hex');
    if (derived.length !== stored.length) return false;
    return crypto.timingSafeEqual(derived, stored);
  } catch {
    return false;
  }
}

function verifyTrainerPassword(candidate: unknown): boolean {
  if (typeof candidate !== 'string') return false;
  const a = Buffer.from(candidate.trim().normalize('NFC'), 'utf8');
  const b = Buffer.from(TRAINER_PASSWORD, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function extractAdminToken(req: Request): string {
  const auth = req.headers.authorization || '';
  if (!auth.startsWith('Bearer ')) return '';
  return auth.slice(7).trim();
}

function requireAdmin(req: Request, res: Response): boolean {
  res.setHeader('Cache-Control', 'no-store');
  const token = extractAdminToken(req);
  if (!token) {
    res.status(401).json({ error: 'Yönetici girişi gerekli.' });
    return false;
  }
  const expiresAt = adminTokens.get(token);
  if (!expiresAt || expiresAt <= Date.now()) {
    if (expiresAt) adminTokens.delete(token);
    res.status(401).json({ error: 'Yönetici oturumu sona erdi. Tekrar giriş yapın.' });
    return false;
  }
  return true;
}

function getCurrentTerm(now = new Date()): {
  termId: string;
  termLabel: string;
  endsAt: number;
} {
  const year = now.getFullYear();
  const month = now.getMonth(); // 0=Jan..11=Dec
  if (month >= 8) {
    return {
      termId: `${year}-T1`,
      termLabel: `${year}-${year + 1} · 1. Dönem`,
      endsAt: new Date(year + 1, 0, 24, 23, 59, 59).getTime(),
    };
  }
  if (month === 0) {
    return {
      termId: `${year - 1}-T1`,
      termLabel: `${year - 1}-${year} · 1. Dönem`,
      endsAt: new Date(year, 0, 24, 23, 59, 59).getTime(),
    };
  }
  return {
    termId: `${year - 1}-T2`,
    termLabel: `${year - 1}-${year} · 2. Dönem`,
    endsAt: new Date(year, 5, 20, 23, 59, 59).getTime(),
  };
}

function createFreshLeague(champions: SeasonChampion[] = []): StoredLeague {
  const term = getCurrentTerm();
  return {
    termId: term.termId,
    termLabel: term.termLabel,
    endsAt: term.endsAt,
    totalMatches: 0,
    classes: {},
    champions,
  };
}

let league: StoredLeague = createFreshLeague();

function serializeLeague() {
  const standings = Object.values(league.classes)
    .map((c) => ({
      className: c.className,
      played: c.wins + c.draws + c.losses,
      wins: c.wins,
      draws: c.draws,
      losses: c.losses,
      points: c.points,
      players: c.playerIds.length,
    }))
    .sort(
      (a, b) =>
        b.points - a.points ||
        b.wins - a.wins ||
        a.losses - b.losses ||
        a.className.localeCompare(b.className, 'tr')
    );
  return {
    termId: league.termId,
    termLabel: league.termLabel,
    endsAt: league.endsAt,
    totalMatches: league.totalMatches,
    standings,
    champions: league.champions,
  };
}

function broadcastLeague() {
  if (leagueStreams.size === 0) return;
  const payload = `data: ${JSON.stringify(serializeLeague())}\n\n`;
  for (const res of leagueStreams) {
    try {
      res.write(payload);
    } catch {
      leagueStreams.delete(res);
    }
  }
}

function checkTermRollover() {
  const current = getCurrentTerm();
  if (league.termId === current.termId) return;
  const sorted = serializeLeague().standings;
  const nextChampions = [...league.champions];
  if (sorted.length > 0 && sorted[0].played > 0) {
    const leader = sorted[0];
    nextChampions.unshift({
      termId: league.termId,
      termLabel: league.termLabel,
      championClass: leader.className,
      points: leader.points,
      wins: leader.wins,
      draws: leader.draws,
      losses: leader.losses,
      crownedAt: Date.now(),
    });
  }
  league = createFreshLeague(nextChampions.slice(0, 12));
  scheduleSave();
}

function ensureLeagueClass(className: string, playerId?: string): LeagueClassData {
  checkTermRollover();
  const key = className.trim().toLocaleUpperCase('tr-TR');
  let entry = league.classes[key];
  if (!entry) {
    entry = {
      className: className.trim(),
      wins: 0,
      draws: 0,
      losses: 0,
      points: 0,
      playerIds: [],
    };
    league.classes[key] = entry;
  }
  if (playerId && !entry.playerIds.includes(playerId)) {
    entry.playerIds.push(playerId);
  }
  return entry;
}

function recordLeagueMatch(match: RoomMatch) {
  if (!match.whiteClass || !match.blackClass) return;
  const white = ensureLeagueClass(match.whiteClass, match.whiteUid);
  const black = ensureLeagueClass(match.blackClass, match.blackUid);
  league.totalMatches += 1;

  if (!match.winnerUid) {
    white.draws += 1;
    white.points = white.wins * 3 + white.draws;
    black.draws += 1;
    black.points = black.wins * 3 + black.draws;
  } else if (match.winnerUid === match.whiteUid) {
    white.wins += 1;
    white.points = white.wins * 3 + white.draws;
    black.losses += 1;
  } else if (match.winnerUid === match.blackUid) {
    black.wins += 1;
    black.points = black.wins * 3 + black.draws;
    white.losses += 1;
  }
  broadcastLeague();
}

function loadData() {
  try {
    if (fs.existsSync(DATA_FILE)) {
      const raw = fs.readFileSync(DATA_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Record<string, StoredRoomBundle>;
      for (const [code, bundle] of Object.entries(parsed)) {
        if (/^[A-Z0-9]{6}$/.test(code) && bundle?.room) {
          rooms.set(code, bundle);
        }
      }
    }
    if (fs.existsSync(LEAGUE_FILE)) {
      const rawLeague = fs.readFileSync(LEAGUE_FILE, 'utf8');
      const parsedLeague = JSON.parse(rawLeague) as Partial<StoredLeague>;
      if (parsedLeague?.termId && parsedLeague?.classes) {
        league = {
          ...createFreshLeague(),
          ...parsedLeague,
          champions: Array.isArray(parsedLeague.champions)
            ? parsedLeague.champions
            : [],
        };
      }
    }
    if (fs.existsSync(BRACKET_FILE)) {
      const rawBracket = fs.readFileSync(BRACKET_FILE, 'utf8');
      const parsedBracket = JSON.parse(rawBracket) as Top6Bracket | null;
      if (parsedBracket?.slots?.final) {
        bracket = parsedBracket;
      }
    }
    if (fs.existsSync(ANNOUNCEMENT_FILE)) {
      const rawAnn = fs.readFileSync(ANNOUNCEMENT_FILE, 'utf8');
      const parsedAnn = JSON.parse(rawAnn) as Announcement | null;
      if (parsedAnn?.id && typeof parsedAnn.message === 'string' && parsedAnn.message.trim()) {
        announcement = parsedAnn;
      }
    }
    if (fs.existsSync(ADMIN_LOG_FILE)) {
      const rawLogs = fs.readFileSync(ADMIN_LOG_FILE, 'utf8');
      const parsedLogs = JSON.parse(rawLogs) as AdminLogEntry[];
      if (Array.isArray(parsedLogs)) {
        adminLogs = parsedLogs
          .filter((l) => l && typeof l.message === 'string' && typeof l.timestamp === 'number')
          .slice(0, 40);
      }
    }
    if (fs.existsSync(ADMIN_AUTH_FILE)) {
      const rawAuth = fs.readFileSync(ADMIN_AUTH_FILE, 'utf8');
      const parsedAuth = JSON.parse(rawAuth) as Partial<StoredAdminAuth>;
      if (
        typeof parsedAuth?.salt === 'string' &&
        parsedAuth.salt.length >= 16 &&
        typeof parsedAuth?.hash === 'string' &&
        parsedAuth.hash.length === 128
      ) {
        adminAuth = {
          salt: parsedAuth.salt,
          hash: parsedAuth.hash,
          createdAt:
            typeof parsedAuth.createdAt === 'number'
              ? parsedAuth.createdAt
              : Date.now(),
        };
      }
    }
    checkTermRollover();
  } catch (err) {
    console.error('Tournament data load error:', err);
  }
}

let saveTimer: NodeJS.Timeout | null = null;
function scheduleSave() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      const obj: Record<string, StoredRoomBundle> = {};
      for (const [code, bundle] of rooms.entries()) {
        obj[code] = bundle;
      }
      const tmp = `${DATA_FILE}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(obj), 'utf8');
      fs.renameSync(tmp, DATA_FILE);

      const tmpLeague = `${LEAGUE_FILE}.tmp`;
      fs.writeFileSync(tmpLeague, JSON.stringify(league), 'utf8');
      fs.renameSync(tmpLeague, LEAGUE_FILE);

      if (bracket) {
        const tmpBracket = `${BRACKET_FILE}.tmp`;
        fs.writeFileSync(tmpBracket, JSON.stringify(bracket), 'utf8');
        fs.renameSync(tmpBracket, BRACKET_FILE);
      } else if (fs.existsSync(BRACKET_FILE)) {
        fs.unlinkSync(BRACKET_FILE);
      }

      if (announcement) {
        const tmpAnn = `${ANNOUNCEMENT_FILE}.tmp`;
        fs.writeFileSync(tmpAnn, JSON.stringify(announcement), 'utf8');
        fs.renameSync(tmpAnn, ANNOUNCEMENT_FILE);
      } else if (fs.existsSync(ANNOUNCEMENT_FILE)) {
        fs.unlinkSync(ANNOUNCEMENT_FILE);
      }

      const tmpLogs = `${ADMIN_LOG_FILE}.tmp`;
      fs.writeFileSync(tmpLogs, JSON.stringify(adminLogs.slice(0, 40)), 'utf8');
      fs.renameSync(tmpLogs, ADMIN_LOG_FILE);
    } catch (err) {
      console.error('Tournament data save error:', err);
    }
  }, 150);
}

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function generateRoomCode(): string {
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  }
  return code;
}

function sanitizeStr(val: unknown, maxLen: number, fallback: string): string {
  if (typeof val !== 'string') return fallback;
  const cleaned = val.trim().slice(0, maxLen);
  return cleaned.length > 0 ? cleaned : fallback;
}

function isValidCode(code: string): boolean {
  return /^[A-Z0-9]{6}$/.test(code);
}

function isValidPlayerId(id: unknown): id is string {
  return typeof id === 'string' && /^[a-zA-Z0-9_-]{4,80}$/.test(id);
}

function isValidUci(uci: unknown): uci is string {
  return typeof uci === 'string' && /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci);
}

function isTerminal(status: MatchStatus): boolean {
  return status !== 'waiting' && status !== 'playing';
}

function serializeRoom(bundle: StoredRoomBundle) {
  const players = Object.values(bundle.players).sort(
    (a, b) => b.points - a.points || b.wins - a.wins
  );
  const matches = Object.values(bundle.matches).sort(
    (a, b) => b.updatedAt - a.updatedAt
  );
  return {
    room: bundle.room,
    players,
    matches,
  };
}

function broadcastRoom(code: string) {
  const bundle = rooms.get(code);
  const listeners = roomStreams.get(code);
  if (!bundle || !listeners || listeners.size === 0) return;

  const payload = `data: ${JSON.stringify(serializeRoom(bundle))}\n\n`;
  for (const res of listeners) {
    try {
      res.write(payload);
    } catch {
      listeners.delete(res);
    }
  }
}

function recordMatchOutcome(bundle: StoredRoomBundle, match: RoomMatch) {
  if (match.resultsRecorded || !isTerminal(match.status)) return;
  match.resultsRecorded = true;

  const white = bundle.players[match.whiteUid];
  const black = bundle.players[match.blackUid];
  if (!white || !black) return;

  if (!match.winnerUid) {
    white.draws += 1;
    white.points = white.wins * 3 + white.draws;
    black.draws += 1;
    black.points = black.wins * 3 + black.draws;
  } else if (match.winnerUid === match.whiteUid) {
    white.wins += 1;
    white.points = white.wins * 3 + white.draws;
    black.losses += 1;
  } else if (match.winnerUid === match.blackUid) {
    black.wins += 1;
    black.points = black.wins * 3 + black.draws;
    white.losses += 1;
  }
  recordLeagueMatch(match);
}

loadData();

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  // League standings endpoints
  app.get('/api/league', (_req: Request, res: Response) => {
    checkTermRollover();
    res.json(serializeLeague());
  });

  app.get('/api/league/stream', (req: Request, res: Response) => {
    checkTermRollover();
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    leagueStreams.add(res);
    res.write(`data: ${JSON.stringify(serializeLeague())}\n\n`);

    const keepAlive = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(keepAlive);
        leagueStreams.delete(res);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(keepAlive);
      leagueStreams.delete(res);
    });
  });

  app.post('/api/league/register', (req: Request, res: Response) => {
    const { playerId, className } = req.body ?? {};
    if (!isValidPlayerId(playerId)) {
      res.status(400).json({ error: 'Geçersiz kimlik.' });
      return;
    }
    const safeClass = sanitizeStr(className, 24, '');
    if (!safeClass) {
      res.status(400).json({ error: 'Geçersiz şube.' });
      return;
    }
    ensureLeagueClass(safeClass, playerId);
    scheduleSave();
    broadcastLeague();
    res.json({ ok: true });
  });

  // Public Top 6 bracket endpoints
  app.get('/api/bracket', (_req: Request, res: Response) => {
    res.json({ bracket });
  });

  app.get('/api/bracket/stream', (req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    bracketStreams.add(res);
    res.write(`data: ${JSON.stringify({ bracket })}\n\n`);

    const keepAlive = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(keepAlive);
        bracketStreams.delete(res);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(keepAlive);
      bracketStreams.delete(res);
    });
  });

  // Public announcement endpoints (all smartboards receive live updates)
  app.get('/api/announcement', (_req: Request, res: Response) => {
    res.json({ announcement });
  });

  app.get('/api/announcement/stream', (req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    announcementStreams.add(res);
    res.write(`data: ${JSON.stringify({ announcement })}\n\n`);

    const keepAlive = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(keepAlive);
        announcementStreams.delete(res);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(keepAlive);
      announcementStreams.delete(res);
    });
  });

  // Admin Auth endpoints
  app.get('/api/admin/status', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ configured: isAdminConfigured() });
  });

  app.post('/api/admin/setup', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const key = getClientKey(req, 'admin');
    const retrySec = checkRateLimit(key);
    if (retrySec > 0) {
      res.status(429).json({
        error: `Çok fazla deneme. ${retrySec} saniye bekleyin.`,
      });
      return;
    }
    if (isAdminConfigured()) {
      res.status(409).json({
        error: 'Yönetici şifresi zaten belirlenmiş.',
      });
      return;
    }
    const rawPassword =
      typeof req.body?.password === 'string'
        ? req.body.password.trim().normalize('NFC')
        : '';
    if (rawPassword.length < 3 || rawPassword.length > 64) {
      res.status(400).json({
        error: 'Şifre 3 ile 64 karakter arasında olmalıdır.',
      });
      return;
    }
    const nextAuth = hashAdminPassword(rawPassword);
    try {
      saveAdminAuthAtomic(nextAuth);
    } catch {
      res.status(500).json({ error: 'Şifre kaydedilemedi.' });
      return;
    }
    adminAuth = nextAuth;
    clearAuthAttempts(key);
    pruneAdminTokens();
    const token = crypto.randomBytes(24).toString('hex');
    adminTokens.set(token, Date.now() + ADMIN_TOKEN_TTL_MS);
    addAdminLog('auth', 'Yönetici şifresi ilk kez belirlendi.');
    scheduleSave();
    res.status(201).json({ token });
  });

  app.post('/api/admin/login', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isAdminConfigured()) {
      res.status(409).json({
        error: 'Önce yönetici şifresi belirlenmelidir.',
        needsSetup: true,
      });
      return;
    }
    const key = getClientKey(req, 'admin');
    const retrySec = checkRateLimit(key);
    if (retrySec > 0) {
      res.status(429).json({
        error: `Çok fazla hatalı deneme. ${retrySec} saniye bekleyin.`,
      });
      return;
    }
    if (!verifyAdminPassword(req.body?.password)) {
      recordFailedAuth(key);
      res.status(401).json({ error: 'Şifre hatalı.' });
      return;
    }
    clearAuthAttempts(key);
    pruneAdminTokens();
    const token = crypto.randomBytes(24).toString('hex');
    adminTokens.set(token, Date.now() + ADMIN_TOKEN_TTL_MS);
    res.json({ token });
  });

  app.post('/api/admin/logout', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const token = extractAdminToken(req);
    if (token) adminTokens.delete(token);
    res.json({ ok: true });
  });

  // Opening Trainer unlock endpoint
  app.post('/api/trainer/unlock', (req: Request, res: Response) => {
    const key = getClientKey(req, 'trainer');
    const retrySec = checkRateLimit(key);
    if (retrySec > 0) {
      res.status(429).json({
        error: `Çok fazla hatalı deneme. ${retrySec} saniye bekleyin.`,
      });
      return;
    }
    if (!verifyTrainerPassword(req.body?.password)) {
      recordFailedAuth(key);
      res.status(401).json({ error: 'Şifre hatalı.' });
      return;
    }
    clearAuthAttempts(key);
    res.json({ ok: true });
  });

  // Admin publish / clear announcement
  app.post('/api/admin/announcement', (req: Request, res: Response) => {
    if (!requireAdmin(req, res)) return;
    const message = sanitizeStr(req.body?.message, 240, '');
    if (!message) {
      res.status(400).json({ error: 'Duyuru metni boş olamaz.' });
      return;
    }
    announcement = {
      id: `ann_${crypto.randomBytes(6).toString('hex')}`,
      message,
      updatedAt: Date.now(),
    };
    addAdminLog('announcement', `Duyuru yayınlandı: "${message.slice(0, 60)}"`);
    scheduleSave();
    broadcastAnnouncement();
    res.json({ announcement });
  });

  app.delete('/api/admin/announcement', (req: Request, res: Response) => {
    if (!requireAdmin(req, res)) return;
    announcement = null;
    addAdminLog('announcement', 'Duyuru yayından kaldırıldı.');
    scheduleSave();
    broadcastAnnouncement();
    res.json({ ok: true });
  });

  // Admin overview (all rooms + matches + league + bracket + announcement + stats + logs)
  app.get('/api/admin/overview', (req: Request, res: Response) => {
    if (!requireAdmin(req, res)) return;
    checkTermRollover();
    const roomSnapshots = Array.from(rooms.values())
      .sort((a, b) => b.room.updatedAt - a.room.updatedAt)
      .map(serializeRoom);
    let activeRooms = 0;
    let liveMatches = 0;
    let waitingMatches = 0;
    let finishedMatches = 0;
    const uniquePlayers = new Set<string>();
    for (const snap of roomSnapshots) {
      if (snap.room.status !== 'finished') activeRooms += 1;
      for (const p of snap.players) uniquePlayers.add(p.uid);
      for (const m of snap.matches) {
        if (m.status === 'playing') liveMatches += 1;
        else if (m.status === 'waiting') waitingMatches += 1;
        else finishedMatches += 1;
      }
    }
    res.json({
      rooms: roomSnapshots,
      league: serializeLeague(),
      bracket,
      announcement,
      stats: {
        totalRooms: roomSnapshots.length,
        activeRooms,
        liveMatches,
        waitingMatches,
        finishedMatches,
        totalPlayers: uniquePlayers.size,
        connectedScreens: announcementStreams.size,
      },
      logs: adminLogs,
    });
  });

  // Admin JSON backup export
  app.get('/api/admin/export', (req: Request, res: Response) => {
    if (!requireAdmin(req, res)) return;
    checkTermRollover();
    const roomSnapshots = Array.from(rooms.values()).map(serializeRoom);
    res.json({
      exportedAt: new Date().toISOString(),
      rooms: roomSnapshots,
      league: serializeLeague(),
      bracket,
      announcement,
      logs: adminLogs,
    });
  });

  // Admin create official school-wide tournament room
  app.post('/api/admin/tournaments', (req: Request, res: Response) => {
    if (!requireAdmin(req, res)) return;
    const {
      title,
      hostClass,
      timeControlSeconds,
      incrementSeconds,
      playerId,
    } = req.body ?? {};
    const safeHost = sanitizeStr(hostClass, 24, 'Okul Geneli');
    const safeTitle = sanitizeStr(
      title,
      50,
      'Okul Geneli Sınıflar Arası Turnuva'
    );
    const safePlayerId = isValidPlayerId(playerId)
      ? playerId
      : `admin_${crypto.randomBytes(6).toString('hex')}`;
    const validTimes = [0, 180, 300, 600, 900];
    const validIncs = [0, 2, 3, 10];
    const tc = validTimes.includes(Number(timeControlSeconds))
      ? Number(timeControlSeconds)
      : 600;
    const inc = validIncs.includes(Number(incrementSeconds))
      ? Number(incrementSeconds)
      : 0;

    let code = generateRoomCode();
    while (rooms.has(code)) code = generateRoomCode();

    const now = Date.now();
    const bundle: StoredRoomBundle = {
      room: {
        code,
        title: safeTitle,
        hostClass: safeHost,
        hostUid: safePlayerId,
        hostName: 'Yönetici',
        timeControlSeconds: tc,
        incrementSeconds: inc,
        status: 'active',
        participantCount: 0,
        createdAt: now,
        updatedAt: now,
      },
      players: {},
      matches: {},
    };
    rooms.set(code, bundle);
    addAdminLog('room', `Resmî oda açıldı: ${safeTitle} (${code})`);
    scheduleSave();
    res.status(201).json(serializeRoom(bundle));
  });

  // Admin update room status
  app.patch('/api/admin/rooms/:code/status', (req: Request, res: Response) => {
    if (!requireAdmin(req, res)) return;
    const code = String(req.params.code || '').toUpperCase();
    if (!isValidCode(code)) {
      res.status(400).json({ error: 'Geçersiz oda kodu.' });
      return;
    }
    const bundle = rooms.get(code);
    if (!bundle) {
      res.status(404).json({ error: 'Oda bulunamadı.' });
      return;
    }
    const status = req.body?.status;
    if (status !== 'open' && status !== 'active' && status !== 'finished') {
      res.status(400).json({ error: 'Geçersiz oda durumu.' });
      return;
    }
    bundle.room.status = status;
    bundle.room.updatedAt = Date.now();
    const statusTr =
      status === 'open' ? 'Açık' : status === 'active' ? 'Aktif' : 'Bitti';
    addAdminLog('room', `${code} oda durumu "${statusTr}" yapıldı.`);
    scheduleSave();
    broadcastRoom(code);
    res.json(serializeRoom(bundle));
  });

  // Admin delete room (also clears dangling Top 6 bracket roomCode)
  app.delete('/api/admin/rooms/:code', (req: Request, res: Response) => {
    if (!requireAdmin(req, res)) return;
    const code = String(req.params.code || '').toUpperCase();
    if (!isValidCode(code)) {
      res.status(400).json({ error: 'Geçersiz oda kodu.' });
      return;
    }
    const existing = rooms.get(code);
    if (!existing) {
      res.status(404).json({ error: 'Oda bulunamadı.' });
      return;
    }
    rooms.delete(code);

    let bracketChanged = false;
    if (bracket) {
      const slotIds: BracketSlotId[] = ['qf1', 'qf2', 'sf1', 'sf2', 'final'];
      for (const sid of slotIds) {
        if (bracket.slots[sid]?.roomCode === code) {
          bracket.slots[sid].roomCode = '';
          bracketChanged = true;
        }
      }
      if (bracketChanged) {
        bracket.updatedAt = Date.now();
        broadcastBracket();
      }
    }

    const listeners = roomStreams.get(code);
    if (listeners) {
      for (const listener of listeners) {
        try {
          listener.end();
        } catch {
          // Ignore close error
        }
      }
      roomStreams.delete(code);
    }
    addAdminLog('room', `Oda silindi: ${existing.room.title} (${code})`);
    scheduleSave();
    res.json({ ok: true });
  });

  // Admin delete a waiting or stuck match
  app.delete(
    '/api/admin/rooms/:code/matches/:matchId',
    (req: Request, res: Response) => {
      if (!requireAdmin(req, res)) return;
      const code = String(req.params.code || '').toUpperCase();
      const matchId = String(req.params.matchId || '');
      if (!isValidCode(code)) {
        res.status(400).json({ error: 'Geçersiz oda kodu.' });
        return;
      }
      const bundle = rooms.get(code);
      if (!bundle || !hasOwn(bundle.matches, matchId)) {
        res.status(404).json({ error: 'Maç bulunamadı.' });
        return;
      }
      const m = bundle.matches[matchId];
      delete bundle.matches[matchId];
      bundle.room.updatedAt = Date.now();
      addAdminLog(
        'match',
        `Maç silindi (${code}): ${m.whiteClass} vs ${m.blackClass || 'Bekleyen'}`
      );
      scheduleSave();
      broadcastRoom(code);
      res.json({ ok: true });
    }
  );

  // Admin force-end a live match (white win / black win / draw)
  app.post(
    '/api/admin/rooms/:code/matches/:matchId/result',
    (req: Request, res: Response) => {
      if (!requireAdmin(req, res)) return;
      const code = String(req.params.code || '').toUpperCase();
      const matchId = String(req.params.matchId || '');
      const result = req.body?.result;
      if (!isValidCode(code)) {
        res.status(400).json({ error: 'Geçersiz oda kodu.' });
        return;
      }
      const bundle = rooms.get(code);
      if (!bundle || !hasOwn(bundle.matches, matchId)) {
        res.status(404).json({ error: 'Maç bulunamadı.' });
        return;
      }
      const match = bundle.matches[matchId];
      if (match.status !== 'playing') {
        res.status(400).json({ error: 'Sadece oynanan maçlar sonuçlandırılabilir.' });
        return;
      }
      if (result !== 'white' && result !== 'black' && result !== 'draw') {
        res.status(400).json({ error: 'Geçersiz sonuç seçimi.' });
        return;
      }
      match.status = result === 'draw' ? 'draw_agreement' : 'resigned';
      match.winnerUid =
        result === 'white'
          ? match.whiteUid
          : result === 'black'
            ? match.blackUid
            : '';
      match.drawOfferBy = '';
      match.updatedAt = Date.now();
      bundle.room.updatedAt = match.updatedAt;
      recordMatchOutcome(bundle, match);

      const label =
        result === 'white'
          ? `${match.whiteClass} kazandı`
          : result === 'black'
            ? `${match.blackClass} kazandı`
            : 'Berabere';
      addAdminLog(
        'match',
        `Maç sonuçlandırıldı (${code}): ${match.whiteClass} vs ${match.blackClass} → ${label}`
      );
      scheduleSave();
      broadcastRoom(code);
      res.json(match);
    }
  );

  // Admin adjust/add league class standing
  app.post('/api/admin/league/adjust', (req: Request, res: Response) => {
    if (!requireAdmin(req, res)) return;
    checkTermRollover();
    const className = sanitizeStr(req.body?.className, 24, '').toLocaleUpperCase('tr-TR');
    if (!className || !/^[5-8]-[A-ZÇĞİÖŞÜ0-9]{1,3}(?: İH)?$/i.test(className)) {
      res.status(400).json({ error: 'Geçerli bir şube girin (ör. 5-A, 6-T, 8-C İH).' });
      return;
    }
    const winsDelta = Number(req.body?.winsDelta ?? 0);
    const drawsDelta = Number(req.body?.drawsDelta ?? 0);
    const lossesDelta = Number(req.body?.lossesDelta ?? 0);
    if (
      !Number.isFinite(winsDelta) ||
      !Number.isFinite(drawsDelta) ||
      !Number.isFinite(lossesDelta) ||
      Math.abs(winsDelta) > 50 ||
      Math.abs(drawsDelta) > 50 ||
      Math.abs(lossesDelta) > 50
    ) {
      res.status(400).json({ error: 'Geçersiz puan güncellemesi.' });
      return;
    }
    const entry = ensureLeagueClass(className);
    entry.wins = Math.max(0, entry.wins + Math.trunc(winsDelta));
    entry.draws = Math.max(0, entry.draws + Math.trunc(drawsDelta));
    entry.losses = Math.max(0, entry.losses + Math.trunc(lossesDelta));
    entry.points = entry.wins * 3 + entry.draws;
    addAdminLog(
      'league',
      `${entry.className} puanı güncellendi (${entry.wins}G ${entry.draws}B ${entry.losses}M · ${entry.points}p).`
    );
    scheduleSave();
    broadcastLeague();
    res.json({ league: serializeLeague() });
  });

  // Admin remove a class from league standings
  app.delete('/api/admin/league/class/:className', (req: Request, res: Response) => {
    if (!requireAdmin(req, res)) return;
    checkTermRollover();
    const rawName = decodeURIComponent(String(req.params.className || ''));
    const key = rawName.trim().toLocaleUpperCase('tr-TR');
    if (!key || !hasOwn(league.classes, key)) {
      res.status(404).json({ error: 'Şube ligde bulunamadı.' });
      return;
    }
    const removed = league.classes[key].className;
    delete league.classes[key];
    addAdminLog('league', `${removed} şubesi lig tablosundan kaldırıldı.`);
    scheduleSave();
    broadcastLeague();
    res.json({ league: serializeLeague() });
  });

  // Admin reset current league season (optionally archiving leader as champion)
  app.post('/api/admin/league/reset', (req: Request, res: Response) => {
    if (!requireAdmin(req, res)) return;
    checkTermRollover();
    const archiveLeader = Boolean(req.body?.archiveLeader);
    const sorted = serializeLeague().standings;
    const nextChampions = [...league.champions];
    let crownedName = '';
    if (archiveLeader && sorted.length > 0 && sorted[0].played > 0) {
      const leader = sorted[0];
      crownedName = leader.className;
      nextChampions.unshift({
        termId: league.termId,
        termLabel: league.termLabel,
        championClass: leader.className,
        points: leader.points,
        wins: leader.wins,
        draws: leader.draws,
        losses: leader.losses,
        crownedAt: Date.now(),
      });
    }
    league = createFreshLeague(nextChampions.slice(0, 12));
    addAdminLog(
      'league',
      crownedName
        ? `Dönem sıfırlandı. Şampiyon ilan edildi: ${crownedName}`
        : 'Dönem lig puanları sıfırlandı.'
    );
    scheduleSave();
    broadcastLeague();
    res.json({ league: serializeLeague() });
  });

  // Admin create/replace Top 6 bracket
  app.post('/api/admin/bracket', (req: Request, res: Response) => {
    if (!requireAdmin(req, res)) return;
    const rawSeeds = Array.isArray(req.body?.seeds) ? req.body.seeds : [];
    const seeds = rawSeeds
      .slice(0, 6)
      .map((s: unknown) => sanitizeStr(s, 24, ''));
    if (seeds.length !== 6 || seeds.some((s: string) => !s)) {
      res.status(400).json({ error: '6 farklı şube girilmelidir.' });
      return;
    }
    const uniqueSeeds = new Set(seeds.map((s: string) => s.toLocaleUpperCase('tr')));
    if (uniqueSeeds.size !== 6) {
      res.status(400).json({ error: 'Aynı şube birden fazla kez seçilemez.' });
      return;
    }
    const safeTitle = sanitizeStr(
      req.body?.title,
      50,
      `${league.termLabel} · Son 6`
    );
    bracket = buildTop6Bracket(safeTitle, seeds);
    addAdminLog('bracket', `Son 6 şeması oluşturuldu: ${seeds.join(', ')}`);
    scheduleSave();
    broadcastBracket();
    res.status(201).json({ bracket });
  });

  // Admin set winner for a bracket slot
  app.post(
    '/api/admin/bracket/match/:slotId/winner',
    (req: Request, res: Response) => {
      if (!requireAdmin(req, res)) return;
      if (!bracket) {
        res.status(404).json({ error: 'Aktif şema yok.' });
        return;
      }
      const slotId = String(req.params.slotId || '') as BracketSlotId;
      const validIds: BracketSlotId[] = ['qf1', 'qf2', 'sf1', 'sf2', 'final'];
      if (!validIds.includes(slotId)) {
        res.status(400).json({ error: 'Geçersiz eşleşme.' });
        return;
      }
      const slot = bracket.slots[slotId];
      const winner = sanitizeStr(req.body?.winner, 24, '');
      if (winner && (!slot.a || !slot.b)) {
        res.status(400).json({ error: 'Bu eşleşmenin iki tarafı da belli olmadan kazanan seçilemez.' });
        return;
      }
      if (winner && winner !== slot.a && winner !== slot.b) {
        res.status(400).json({ error: 'Kazanan bu maçtaki şubelerden olmalı.' });
        return;
      }

      slot.winner = winner;
      // Propagate downstream & clear invalidated selections
      if (slotId === 'qf1') {
        if (bracket.slots.sf2.b !== winner) {
          bracket.slots.sf2.b = winner;
          bracket.slots.sf2.winner = '';
          bracket.slots.final.b = '';
          bracket.slots.final.winner = '';
          bracket.champion = '';
        }
      } else if (slotId === 'qf2') {
        if (bracket.slots.sf1.b !== winner) {
          bracket.slots.sf1.b = winner;
          bracket.slots.sf1.winner = '';
          bracket.slots.final.a = '';
          bracket.slots.final.winner = '';
          bracket.champion = '';
        }
      } else if (slotId === 'sf1') {
        if (bracket.slots.final.a !== winner) {
          bracket.slots.final.a = winner;
          bracket.slots.final.winner = '';
          bracket.champion = '';
        }
      } else if (slotId === 'sf2') {
        if (bracket.slots.final.b !== winner) {
          bracket.slots.final.b = winner;
          bracket.slots.final.winner = '';
          bracket.champion = '';
        }
      } else if (slotId === 'final') {
        bracket.champion = winner;
      }

      bracket.updatedAt = Date.now();
      addAdminLog(
        'bracket',
        winner
          ? `${slot.label} galibi: ${winner}`
          : `${slot.label} sonucu geri alındı.`
      );
      scheduleSave();
      broadcastBracket();
      res.json({ bracket });
    }
  );

  // Admin open a live playable room for a bracket match
  app.post(
    '/api/admin/bracket/match/:slotId/room',
    (req: Request, res: Response) => {
      if (!requireAdmin(req, res)) return;
      if (!bracket) {
        res.status(404).json({ error: 'Aktif şema yok.' });
        return;
      }
      const slotId = String(req.params.slotId || '') as BracketSlotId;
      const validIds: BracketSlotId[] = ['qf1', 'qf2', 'sf1', 'sf2', 'final'];
      if (!validIds.includes(slotId)) {
        res.status(400).json({ error: 'Geçersiz eşleşme.' });
        return;
      }
      const slot = bracket.slots[slotId];
      if (!slot || !slot.a || !slot.b) {
        res.status(400).json({ error: 'Eşleşme henüz hazır değil.' });
        return;
      }

      if (slot.roomCode && rooms.has(slot.roomCode)) {
        res.json({ bracket, roomCode: slot.roomCode });
        return;
      }

      const validTimes = [0, 180, 300, 600, 900];
      const validIncs = [0, 2, 3, 10];
      const tc = validTimes.includes(Number(req.body?.timeControlSeconds))
        ? Number(req.body.timeControlSeconds)
        : 600;
      const inc = validIncs.includes(Number(req.body?.incrementSeconds))
        ? Number(req.body.incrementSeconds)
        : tc === 180
          ? 2
          : tc === 300
            ? 3
            : tc === 900
              ? 10
              : 0;

      let code = generateRoomCode();
      while (rooms.has(code)) code = generateRoomCode();
      const now = Date.now();
      const hostUid = `admin_${crypto.randomBytes(6).toString('hex')}`;
      const bundle: StoredRoomBundle = {
        room: {
          code,
          title: `${slot.label}: ${slot.a} vs ${slot.b}`,
          hostClass: `${slot.a} vs ${slot.b}`,
          hostUid,
          hostName: 'Yönetici',
          timeControlSeconds: tc,
          incrementSeconds: inc,
          status: 'active',
          participantCount: 0,
          createdAt: now,
          updatedAt: now,
        },
        players: {},
        matches: {},
      };
      rooms.set(code, bundle);
      slot.roomCode = code;
      bracket.updatedAt = now;
      addAdminLog(
        'bracket',
        `${slot.label} için maç odası açıldı: ${code} (${slot.a} vs ${slot.b})`
      );
      scheduleSave();
      broadcastBracket();
      res.status(201).json({ bracket, roomCode: code });
    }
  );

  // Admin clear Top 6 bracket
  app.delete('/api/admin/bracket', (req: Request, res: Response) => {
    if (!requireAdmin(req, res)) return;
    bracket = null;
    addAdminLog('bracket', 'Son 6 şeması sıfırlandı.');
    scheduleSave();
    broadcastBracket();
    res.json({ ok: true });
  });

  // Create tournament room
  app.post('/api/rooms', (req: Request, res: Response) => {
    const {
      title,
      className,
      displayName,
      playerId,
      timeControlSeconds,
      incrementSeconds,
    } = req.body ?? {};

    if (!isValidPlayerId(playerId)) {
      res.status(400).json({ error: 'Geçersiz oyuncu kimliği.' });
      return;
    }

    const safeClass = sanitizeStr(className, 24, '5-A');
    const safeName = sanitizeStr(displayName, 40, 'Oyuncu');
    const safeTitle = sanitizeStr(title, 50, `${safeClass} Satranç Turnuvası`);
    const validTimes = [0, 180, 300, 600, 900];
    const validIncs = [0, 2, 3, 10];
    const tc = validTimes.includes(Number(timeControlSeconds))
      ? Number(timeControlSeconds)
      : 600;
    const inc = validIncs.includes(Number(incrementSeconds))
      ? Number(incrementSeconds)
      : 0;

    let code = generateRoomCode();
    while (rooms.has(code)) code = generateRoomCode();

    const now = Date.now();
    const room: Room = {
      code,
      title: safeTitle,
      hostClass: safeClass,
      hostUid: playerId,
      hostName: safeName,
      timeControlSeconds: tc,
      incrementSeconds: inc,
      status: 'open',
      participantCount: 1,
      createdAt: now,
      updatedAt: now,
    };

    const player: RoomPlayer = {
      uid: playerId,
      roomId: code,
      displayName: safeName,
      className: safeClass,
      wins: 0,
      draws: 0,
      losses: 0,
      points: 0,
      joinedAt: now,
    };

    const bundle: StoredRoomBundle = {
      room,
      players: { [playerId]: player },
      matches: {},
    };
    rooms.set(code, bundle);
    ensureLeagueClass(safeClass, playerId);
    scheduleSave();
    broadcastLeague();

    res.status(201).json(serializeRoom(bundle));
  });

  // Fetch room snapshot
  app.get('/api/rooms/:code', (req: Request, res: Response) => {
    const code = String(req.params.code || '').toUpperCase();
    if (!isValidCode(code)) {
      res.status(400).json({ error: 'Oda kodu 6 karakter olmalıdır.' });
      return;
    }
    const bundle = rooms.get(code);
    if (!bundle) {
      res.status(404).json({ error: 'Bu kodla bir turnuva odası bulunamadı.' });
      return;
    }
    res.json(serializeRoom(bundle));
  });

  // Live SSE stream for room updates
  app.get('/api/rooms/:code/stream', (req: Request, res: Response) => {
    const code = String(req.params.code || '').toUpperCase();
    if (!isValidCode(code)) {
      res.status(400).end();
      return;
    }
    const bundle = rooms.get(code);
    if (!bundle) {
      res.status(404).end();
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    let listeners = roomStreams.get(code);
    if (!listeners) {
      listeners = new Set();
      roomStreams.set(code, listeners);
    }
    listeners.add(res);

    // Send initial snapshot immediately
    res.write(`data: ${JSON.stringify(serializeRoom(bundle))}\n\n`);

    const keepAlive = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(keepAlive);
        listeners?.delete(res);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(keepAlive);
      listeners?.delete(res);
      if (listeners && listeners.size === 0) {
        roomStreams.delete(code);
      }
    });
  });

  // Join room
  app.post('/api/rooms/:code/join', (req: Request, res: Response) => {
    const code = String(req.params.code || '').toUpperCase();
    const { playerId, className, displayName } = req.body ?? {};
    if (!isValidCode(code)) {
      res.status(400).json({ error: 'Oda kodu 6 karakter olmalıdır.' });
      return;
    }
    if (!isValidPlayerId(playerId)) {
      res.status(400).json({ error: 'Geçersiz oyuncu kimliği.' });
      return;
    }
    const bundle = rooms.get(code);
    if (!bundle) {
      res.status(404).json({ error: 'Bu kodla bir turnuva odası bulunamadı.' });
      return;
    }

    const safeClass = sanitizeStr(className, 24, '5-B');
    const safeName = sanitizeStr(displayName, 40, 'Oyuncu');

    const existing = bundle.players[playerId];
    if (!existing) {
      if (bundle.room.status === 'finished') {
        res.status(400).json({ error: 'Bu turnuva sona ermiş.' });
        return;
      }
      if (Object.keys(bundle.players).length >= 64) {
        res.status(400).json({ error: 'Oda kapasitesi doldu.' });
        return;
      }
      bundle.players[playerId] = {
        uid: playerId,
        roomId: code,
        displayName: safeName,
        className: safeClass,
        wins: 0,
        draws: 0,
        losses: 0,
        points: 0,
        joinedAt: Date.now(),
      };
      bundle.room.participantCount = Object.keys(bundle.players).length;
    }
    bundle.room.updatedAt = Date.now();
    ensureLeagueClass(existing ? existing.className : safeClass, playerId);
    scheduleSave();
    broadcastRoom(code);
    broadcastLeague();

    res.json(serializeRoom(bundle));
  });

  // Update room status (host only)
  app.patch('/api/rooms/:code/status', (req: Request, res: Response) => {
    const code = String(req.params.code || '').toUpperCase();
    if (!isValidCode(code)) {
      res.status(400).json({ error: 'Geçersiz oda kodu.' });
      return;
    }
    const { playerId, status } = req.body ?? {};
    const bundle = rooms.get(code);
    if (!bundle) {
      res.status(404).json({ error: 'Oda bulunamadı.' });
      return;
    }
    if (bundle.room.hostUid !== playerId) {
      res.status(403).json({ error: 'Sadece oda sahibi değiştirebilir.' });
      return;
    }
    if (status !== 'open' && status !== 'active' && status !== 'finished') {
      res.status(400).json({ error: 'Geçersiz durum.' });
      return;
    }
    bundle.room.status = status;
    bundle.room.updatedAt = Date.now();
    scheduleSave();
    broadcastRoom(code);
    res.json(serializeRoom(bundle));
  });

  // Create waiting match
  app.post('/api/rooms/:code/matches', (req: Request, res: Response) => {
    const code = String(req.params.code || '').toUpperCase();
    if (!isValidCode(code)) {
      res.status(400).json({ error: 'Geçersiz oda kodu.' });
      return;
    }
    const { playerId } = req.body ?? {};
    const bundle = rooms.get(code);
    if (!bundle) {
      res.status(404).json({ error: 'Oda bulunamadı.' });
      return;
    }
    const pid = String(playerId || '');
    const player = hasOwn(bundle.players, pid) ? bundle.players[pid] : undefined;
    if (!player) {
      res.status(403).json({ error: 'Önce odaya katılın.' });
      return;
    }
    if (bundle.room.status === 'finished') {
      res.status(400).json({ error: 'Turnuva sona ermiş.' });
      return;
    }

    const id = crypto.randomBytes(6).toString('hex');
    const now = Date.now();
    const match: RoomMatch = {
      id,
      roomId: code,
      whiteUid: player.uid,
      whiteName: player.displayName,
      whiteClass: player.className,
      blackUid: '',
      blackName: '',
      blackClass: '',
      status: 'waiting',
      winnerUid: '',
      turn: 'w',
      historyUci: [],
      lastMoveUci: '',
      drawOfferBy: '',
      resultsRecorded: false,
      createdAt: now,
      updatedAt: now,
    };
    bundle.matches[id] = match;
    bundle.room.updatedAt = now;
    scheduleSave();
    broadcastRoom(code);
    res.status(201).json(match);
  });

  // Cancel waiting match
  app.delete('/api/rooms/:code/matches/:matchId', (req: Request, res: Response) => {
    const code = String(req.params.code || '').toUpperCase();
    if (!isValidCode(code)) {
      res.status(400).json({ error: 'Geçersiz oda kodu.' });
      return;
    }
    const matchId = String(req.params.matchId || '');
    const playerId = String(req.query.playerId || req.body?.playerId || '');
    const bundle = rooms.get(code);
    if (!bundle) {
      res.status(404).json({ error: 'Oda bulunamadı.' });
      return;
    }
    const match = hasOwn(bundle.matches, matchId)
      ? bundle.matches[matchId]
      : undefined;
    if (!match || match.status !== 'waiting' || match.whiteUid !== playerId) {
      res.status(403).json({ error: 'Bu maç iptal edilemez.' });
      return;
    }
    delete bundle.matches[matchId];
    bundle.room.updatedAt = Date.now();
    scheduleSave();
    broadcastRoom(code);
    res.json({ ok: true });
  });

  // Join waiting match as Black
  app.post('/api/rooms/:code/matches/:matchId/join', (req: Request, res: Response) => {
    const code = String(req.params.code || '').toUpperCase();
    if (!isValidCode(code)) {
      res.status(400).json({ error: 'Geçersiz oda kodu.' });
      return;
    }
    const matchId = String(req.params.matchId || '');
    const { playerId } = req.body ?? {};
    const bundle = rooms.get(code);
    if (!bundle) {
      res.status(404).json({ error: 'Oda bulunamadı.' });
      return;
    }
    if (bundle.room.status === 'finished') {
      res.status(400).json({ error: 'Turnuva sona ermiş.' });
      return;
    }
    const pid = String(playerId || '');
    const match = hasOwn(bundle.matches, matchId)
      ? bundle.matches[matchId]
      : undefined;
    const player = hasOwn(bundle.players, pid) ? bundle.players[pid] : undefined;
    if (!match || !player) {
      res.status(404).json({ error: 'Maç veya oyuncu bulunamadı.' });
      return;
    }
    if (match.status !== 'waiting' || match.whiteUid === player.uid) {
      res.status(400).json({ error: 'Bu maça katılınamıyor.' });
      return;
    }

    match.blackUid = player.uid;
    match.blackName = player.displayName;
    match.blackClass = player.className;
    match.status = 'playing';
    match.updatedAt = Date.now();
    bundle.room.updatedAt = match.updatedAt;
    scheduleSave();
    broadcastRoom(code);
    res.json(match);
  });

  // Submit move
  app.post('/api/rooms/:code/matches/:matchId/move', (req: Request, res: Response) => {
    const code = String(req.params.code || '').toUpperCase();
    if (!isValidCode(code)) {
      res.status(400).json({ error: 'Geçersiz oda kodu.' });
      return;
    }
    const matchId = String(req.params.matchId || '');
    const { playerId, uci, status, winnerUid } = req.body ?? {};
    const bundle = rooms.get(code);
    const match =
      bundle && hasOwn(bundle.matches, matchId)
        ? bundle.matches[matchId]
        : undefined;
    if (!bundle || !match) {
      res.status(404).json({ error: 'Maç bulunamadı.' });
      return;
    }
    if (match.status !== 'playing') {
      res.status(400).json({ error: 'Maç aktif değil.' });
      return;
    }
    const expectedUid = match.turn === 'w' ? match.whiteUid : match.blackUid;
    if (playerId !== expectedUid) {
      res.status(403).json({ error: 'Hamle sırası sizde değil.' });
      return;
    }
    if (!isValidUci(uci)) {
      res.status(400).json({ error: 'Geçersiz hamle.' });
      return;
    }
    if (match.historyUci.length >= 300) {
      res.status(400).json({ error: 'Maksimum hamle sayısına ulaşıldı.' });
      return;
    }

    const allowedStatuses: MatchStatus[] = [
      'playing',
      'checkmate',
      'stalemate',
      'draw_repetition',
      'draw_fifty',
      'draw_insufficient',
    ];
    const safeStatus: MatchStatus = allowedStatuses.includes(status)
      ? status
      : 'playing';

    let safeWinner = '';
    if (safeStatus === 'checkmate') {
      if (winnerUid !== expectedUid) {
        res.status(400).json({ error: 'Geçersiz mat sonucu.' });
        return;
      }
      safeWinner = expectedUid;
    } else if (safeStatus !== 'playing') {
      safeWinner = '';
    }

    match.historyUci.push(uci);
    match.lastMoveUci = uci;
    match.turn = match.turn === 'w' ? 'b' : 'w';
    match.status = safeStatus;
    match.winnerUid = safeWinner;
    match.drawOfferBy = '';
    match.updatedAt = Date.now();
    bundle.room.updatedAt = match.updatedAt;

    if (isTerminal(safeStatus)) {
      recordMatchOutcome(bundle, match);
    }

    scheduleSave();
    broadcastRoom(code);
    res.json(match);
  });

  // Offer or cancel draw
  app.post('/api/rooms/:code/matches/:matchId/draw-offer', (req: Request, res: Response) => {
    const code = String(req.params.code || '').toUpperCase();
    if (!isValidCode(code)) {
      res.status(400).json({ error: 'Geçersiz oda kodu.' });
      return;
    }
    const matchId = String(req.params.matchId || '');
    const { playerId, cancel } = req.body ?? {};
    const bundle = rooms.get(code);
    const match =
      bundle && hasOwn(bundle.matches, matchId)
        ? bundle.matches[matchId]
        : undefined;
    if (!bundle || !match || match.status !== 'playing') {
      res.status(404).json({ error: 'Aktif maç bulunamadı.' });
      return;
    }
    if (playerId !== match.whiteUid && playerId !== match.blackUid) {
      res.status(403).json({ error: 'Yetkisiz işlem.' });
      return;
    }
    match.drawOfferBy = cancel ? '' : playerId;
    match.updatedAt = Date.now();
    scheduleSave();
    broadcastRoom(code);
    res.json(match);
  });

  // Accept draw
  app.post('/api/rooms/:code/matches/:matchId/draw-accept', (req: Request, res: Response) => {
    const code = String(req.params.code || '').toUpperCase();
    if (!isValidCode(code)) {
      res.status(400).json({ error: 'Geçersiz oda kodu.' });
      return;
    }
    const matchId = String(req.params.matchId || '');
    const { playerId } = req.body ?? {};
    const bundle = rooms.get(code);
    const match =
      bundle && hasOwn(bundle.matches, matchId)
        ? bundle.matches[matchId]
        : undefined;
    if (!bundle || !match || match.status !== 'playing') {
      res.status(404).json({ error: 'Aktif maç bulunamadı.' });
      return;
    }
    if (
      !match.drawOfferBy ||
      match.drawOfferBy === playerId ||
      (playerId !== match.whiteUid && playerId !== match.blackUid)
    ) {
      res.status(403).json({ error: 'Kabul edilecek teklif yok.' });
      return;
    }
    match.status = 'draw_agreement';
    match.winnerUid = '';
    match.drawOfferBy = '';
    match.updatedAt = Date.now();
    bundle.room.updatedAt = match.updatedAt;
    recordMatchOutcome(bundle, match);
    scheduleSave();
    broadcastRoom(code);
    res.json(match);
  });

  // Resign
  app.post('/api/rooms/:code/matches/:matchId/resign', (req: Request, res: Response) => {
    const code = String(req.params.code || '').toUpperCase();
    if (!isValidCode(code)) {
      res.status(400).json({ error: 'Geçersiz oda kodu.' });
      return;
    }
    const matchId = String(req.params.matchId || '');
    const { playerId } = req.body ?? {};
    const bundle = rooms.get(code);
    const match =
      bundle && hasOwn(bundle.matches, matchId)
        ? bundle.matches[matchId]
        : undefined;
    if (!bundle || !match || match.status !== 'playing') {
      res.status(404).json({ error: 'Aktif maç bulunamadı.' });
      return;
    }
    if (playerId !== match.whiteUid && playerId !== match.blackUid) {
      res.status(403).json({ error: 'Yetkisiz işlem.' });
      return;
    }
    match.status = 'resigned';
    match.winnerUid =
      playerId === match.whiteUid ? match.blackUid : match.whiteUid;
    match.drawOfferBy = '';
    match.updatedAt = Date.now();
    bundle.room.updatedAt = match.updatedAt;
    recordMatchOutcome(bundle, match);
    scheduleSave();
    broadcastRoom(code);
    res.json(match);
  });

  // Serve Vite in dev or built dist/ in production
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`Satranç server running on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
