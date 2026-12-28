# Security Specification — Sınıflar Arası Satranç Turnuvası

## 1. Data Invariants
1. Every tournament room ID (`roomId`) must match `^[A-Z0-9]{6}$` and equal `code`.
2. Only authenticated, email-verified users (`request.auth != null && request.auth.token.email_verified == true`) can read or write tournament collections.
3. No PII (email, phone, address) is stored in any Firestore document.
4. A player document (`/rooms/{roomId}/players/{playerId}`) can only exist if `playerId == request.auth.uid` on create and the parent room exists (`exists(...)`).
5. Only a registered member of a room can list or view its players and matches (`isRoomMember(roomId)`).
6. Room creation enforces `hostUid == request.auth.uid`, `participantCount == 1`, `status == 'open'`, and `createdAt == request.time`.
7. Match moves can only be submitted by the player whose turn it is (`whiteUid` when `turn == 'w'`, `blackUid` when `turn == 'b'`), appending strictly 1 UCI move string to `historyUci` (max 300 entries).
8. Once a match reaches a terminal status (`checkmate`, `stalemate`, `draw_*`, `resigned`), board state (`historyUci`, `turn`, `status`, `winnerUid`) is permanently locked; only each participant's own one-time score-recording flag (`whiteRecorded` / `blackRecorded`) may flip from `false` to `true` atomically with their own player doc increment.
9. `userRooms/{userId}/joined/{roomId}` is strictly isolated to `request.auth.uid == userId`.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated read on `/rooms/ABC123`.
2. Unverified email user creating `/rooms/ABC123`.
3. Room creation with spoofed `hostUid: "someone-else"`.
4. Room creation with oversized `roomId` (`"A".repeat(200)`) or invalid characters (`"room!@"`).
5. Room creation with shadow field `isAdmin: true`.
6. Room creation with client-forged `createdAt` timestamp (not `request.time`).
7. Non-member listing `/rooms/ABC123/matches`.
8. Joining room with `points: 999` or `wins: 50` on create.
9. Updating another player's `/rooms/ABC123/players/{otherUid}` document.
10. Moving out of turn in `/rooms/ABC123/matches/{matchId}` (Black submitting a move when `turn == 'w'`).
11. Mutating `historyUci` on a finished (`checkmate`) match.
12. Reading `/userRooms/{otherUid}/joined/ABC123`.
