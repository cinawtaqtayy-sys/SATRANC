export type RoomStatus = 'open' | 'active' | 'finished';

export type MatchStatus =
  | 'waiting'
  | 'playing'
  | 'checkmate'
  | 'stalemate'
  | 'draw_repetition'
  | 'draw_fifty'
  | 'draw_insufficient'
  | 'draw_agreement'
  | 'resigned';

export interface LocalProfile {
  playerId: string;
  displayName: string;
  className: string;
}

export interface TournamentRoom {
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

export interface RoomPlayer {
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

export interface RoomMatch {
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

export interface RoomSnapshot {
  room: TournamentRoom;
  players: RoomPlayer[];
  matches: RoomMatch[];
}

export interface UserRoomRef {
  roomId: string;
  title: string;
  hostClass: string;
  myClass: string;
  joinedAt: number;
}

export interface ClassStanding {
  className: string;
  players: number;
  wins: number;
  draws: number;
  losses: number;
  points: number;
}

export interface LeagueStanding {
  className: string;
  played: number;
  wins: number;
  draws: number;
  losses: number;
  points: number;
  players: number;
}

export interface SeasonChampion {
  termId: string;
  termLabel: string;
  championClass: string;
  points: number;
  wins: number;
  draws: number;
  losses: number;
  crownedAt: number;
}

export interface LeagueSnapshot {
  termId: string;
  termLabel: string;
  endsAt: number;
  totalMatches: number;
  standings: LeagueStanding[];
  champions: SeasonChampion[];
}

export type BracketSlotId = 'qf1' | 'qf2' | 'sf1' | 'sf2' | 'final';

export interface BracketSlot {
  id: BracketSlotId;
  round: 'qf' | 'sf' | 'final';
  label: string;
  a: string; // şube name or ''
  b: string; // şube name or ''
  winner: string; // şube name or ''
  roomCode: string; // optional live room code
}

export interface Top6Bracket {
  title: string;
  seeds: string[]; // length 6: [#1, #2, #3, #4, #5, #6]
  slots: Record<BracketSlotId, BracketSlot>;
  champion: string;
  updatedAt: number;
}

export interface Announcement {
  id: string;
  message: string;
  updatedAt: number;
}

export interface AdminStats {
  totalRooms: number;
  activeRooms: number;
  liveMatches: number;
  waitingMatches: number;
  finishedMatches: number;
  totalPlayers: number;
  connectedScreens: number;
}

export interface AdminLogEntry {
  id: string;
  action: string;
  message: string;
  timestamp: number;
}

export interface AdminOverview {
  rooms: RoomSnapshot[];
  league: LeagueSnapshot;
  bracket: Top6Bracket | null;
  announcement: Announcement | null;
  stats: AdminStats;
  logs: AdminLogEntry[];
}
