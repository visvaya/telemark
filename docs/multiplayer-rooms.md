# Multiplayer rooms

Rooms let up to eight players jump together for two rounds. This document describes the rules, the server that
keeps them, the messages between the game and the server, and what is stored and for how long. The pure rules live
in `src/multiplayer/`, the server in `src/server/`.

## Rules

The numbers are in `src/multiplayer/room-rules.ts`.

- A room has a code of six characters drawn from `34679ACDEFGHJKMNPQRTUVWXY`: 25 characters, so there are
  244,140,625 codes. The letters that look alike (0, O, 1, I, L, 5, S, 8, B and 2) are left out. A code typed in
  small letters, with spaces or hyphens, is read in capitals without them.
- A room holds at most eight players. The first to join hosts it; when the host leaves, the earliest connected
  player leads instead, and a returning host leads again once back. A lost host is led around by the earliest
  connected player without losing the host's place.
- A room plays two rounds on one hill, 90 seconds each. The host chooses the hill in the lobby and starts each
  round. A player who joins after a round has started waits for the next one and scores nothing in the running one.
- The server computes every jump from the player's input with the same code as the daily challenge
  (`src/sim`), in the room's hill and the round's seed. It accepts no distance, points or result from a client. A
  hill the server cannot compute is refused as `badHill`. A jump is refused when it is sent sooner than its number of
  frames allows, with the same allowance for clocks and slow devices as the daily challenge
  (`src/challenge/jump-time.ts`), before the jump is computed.
- A player lost in the lobby keeps a place for 60 seconds when the room is full and another player wants it. A player
  lost during a round holds the round for at most 15 seconds from when their silence makes them lost; the round ends
  at that time or at its 90-second deadline. A silent connection counts as lost 25 seconds after its last ping, so a
  round is held no longer than 40 seconds after that ping. Every connected participant who has not jumped holds it
  until its deadline or their loss.
- Places are shared: players equal on points share a place. Points count by the same rule as the challenge (`fis`):
  a jump with no distance or a negative sum counts 0 for that round.
- A room with no activity for 30 minutes ends, and is deleted.

## Server

| Module | Role |
| --- | --- |
| `src/multiplayer/room-rules.ts` | the limits of a room and its code |
| `src/multiplayer/room-protocol.ts` | the messages between the game and the server, and their parsing |
| `src/multiplayer/room.ts` | the room's state and its pure rules: `decide`, `viewFor`, `nextWakeMs` |
| `src/server/room-api.ts` | requests under `/api/rooms`: making a room and the WebSocket upgrade |
| `src/server/room-store.ts` | the room's state as one row of the object's SQLite |
| `src/server/room-session.ts` | what one connection may do: hello, hashing, size and message limits, phase and lobby budget |
| `src/server/room-connections.ts` | the decisions about connections that need no host |
| `src/server/worker.ts` | the Worker entry, the `MultiplayerRoom` Durable Object for each room and `RoomBudget` for a network's rows |
| `src/server/http.ts` | headers, error answers, network grouping and key hashing shared with the challenge |

### Requests

| Request | Answer |
| --- | --- |
| `POST /api/rooms` with `Authorization: Bearer <key>` | makes a room and answers `{ "code": "<code>" }` |
| `GET /api/rooms/<code>` with `Upgrade: websocket` | joins the room over a WebSocket |

`POST /api/rooms` takes the hill of the new room in an optional JSON body `{ "hillId": "<id>" }`; without one it uses
the first hill of the game. Only a hill the server can compute (`challengeHill`) is accepted, as in `settings`; an
unknown one is refused as `badHill`. It draws a code and asks that code's object to make the room. An object that
already has a living room refuses, and another code is drawn, at most five times. A code names an object even when
no room lives there; the upgrade of such a code is refused by reading only, without creating a table or a row.

The upgrade is refused when `Origin` is missing or is not the origin of the request's own URL. Errors are words from
`CHALLENGE_ERRORS` (`src/challenge/protocol.ts`) with their HTTP status, and no answer is ever cached. The security
headers are the same as those of the daily challenge.

### Limits

Limits apply to a network: an IPv4 address, or an IPv6 `/64`. They are the host's rate limiting bindings
(`deploy/wrangler.jsonc`), counted approximately and in each location of the host.

- Making a room: 2 a minute.
- Joining one: 30 a minute, including a refused attempt and a code that names no room. A network that tries codes
  all day long makes 43,200 attempts; against 100 rooms living all day, with 244,140,625 codes, the chance to hit
  one is `43200 * 100 / 244140625`, about 0.018% (1 in 5650). Rooms end after 30 minutes without activity, so
  keeping 100 of them alive all day takes many creations, which have their own limit.
- Room rows a network may spend: 5000 a day besides making rooms, kept in the `RoomBudget` object of the network's
  hashed address (`ROOM.MAX_NETWORK_ROWS_PER_DAY`; each event takes two rows). Making rooms is bounded by its own
  limit: at most 2880 rooms a day, three rows each at most (the room, its alarm and its deletion), 8640 rows. The
  budget object itself writes at most one row for every two of its 5000 rows (2500), and a close or alarm at most as
  many rows again (2500). One network therefore causes at most `8640 + 5000 + 2500 + 2500 = 18,640` rows a day,
  below 20,000; a test compares this from `deploy/wrangler.jsonc` and the constants. The host stops the whole
  account after 100,000 rows a day.
- One connection: at most 30 changes of the lobby in a minute, after which it is closed with code 4009.

### Messages

A connection sends JSON text. The first message must be `hello` within 10 seconds of connecting. A room holds at
most 16 sockets at once, twice its eight places, and at most four that have not said `hello`; further upgrades are
refused with `tooMany`.

| Message | Fields | Meaning |
| --- | --- | --- |
| `hello` | `key`, `name`, `revision`, `protocol` | joins the room; `key` is the player's key, hashed at once |
| `ready` | `ready` | the player is ready in the lobby |
| `settings` | `hillId` | the host changes the hill in the lobby |
| `start` | none | the host starts a round, or the next one |
| `phase` | `phase`, `round` | the player's phase in the round: `gate` then `flying` |
| `jump` | `round`, `inputs` | the input of the player's jump, as the daily challenge encodes it |
| `rematch` | none | the host starts over in the lobby after two rounds finished |
| `leave` | none | the player leaves the room |

The server answers with JSON text:

| Message | Fields | Meaning |
| --- | --- | --- |
| `room` | `view` | the whole room as this player sees it |
| `refused` | `reason` | why the last message did nothing; a word from `ROOM_REFUSALS` |

A view carries no key, no hash of a key and no other player's input. It shows the room's code, phase, round, hill,
leader, the running round's seed and times, the server's time, and for each player the short id, name, number among
players of the same name, host, ready and connected flags, the first round they take part in, phase, scores, total
points, place and whether this row is the asker's own.

The game sends the text `ping` every 10 seconds; the host's automatic WebSocket response answers `pong` without
waking the object. A connection whose last ping is older than 25 seconds when the alarm runs during a round counts
as lost. The alarm wakes at the room's next time from `nextWakeMs`, at the earliest hello deadline, at the earliest
loss time of a connection in a round and at the end of a lost player's 15 seconds. It is moved only when it has to
ring earlier; when it rings too early it sets itself for the next time.

A connection's `phase` in a round lives in its WebSocket attachment; a `phase` message writes no row. A message over
17,000 bytes (the size of a jump plus the JSON around it) closes the connection, and so does more than 20 messages
in 10 seconds. A second connection of the same player replaces the first, which is closed with a code of its own.
Whether a player is connected follows from the open sockets and their attachments, never from a close code a client
sends: every end of a socket clears the player in its attachment and disconnects them when no other open socket is
theirs. A closed socket's messages are ignored, and a close by the server disconnects in the same step. A player
whose `hello` was refused is never put into the attachment. After a restart of the object, players marked connected
without an open socket are disconnected at the next event or alarm.

| Close code | Meaning |
| --- | --- |
| 4001 | replaced by a newer connection of the same player |
| 4002 | no `hello` within 10 seconds, or the first message was not `hello` |
| 4003 | message over the size limit |
| 4004 | more than 20 messages in 10 seconds |
| 4005 | message that is not one of the protocol |
| 4006 | the room refused the `hello` |
| 4007 | connection counted as lost during a round |
| 4008 | the room ended |
| 4009 | more than 30 changes of the lobby in a minute |

## Data

The room's whole state is one JSON row in the room object's SQLite database. It is read once per event and written
after each change, before anything is sent; an event that changes nothing writes nothing, an event that would only
renew the activity time is renewed at most once a minute, and a write fails when the stored row differs from the one
that was read. The row holds the room's code, phase, hill, leader, round and seed, the last activity time, and for
each player: the SHA-256 hash of the player's key as their id, a short id made by the room, name, connection and
ready state, join time, the first round they take part in, and each jump's input and result. The input is kept so
that the same jump sent again gives the same answer and so that the room can check a repeated jump; it is never sent
in a view.

The player's key is hashed as soon as the `hello` arrives; the key itself is never stored and never logged. A
message handler that fails is caught and logged without the message's content; the stored state is not rolled back.
A failed `send` ends only that connection, the others still get their message, and the state stays. The player's
network address is used only for the rate limits and is not stored with the room; the connection keeps only a
hashed network tag for the row budget.

A row that cannot be read, or has another schema version, is deleted and its room is gone, so its code is free
again. There is no archive: when a room ends after 30 minutes without activity, or its state is ended, it is not
written: the object deletes all its storage (`deleteAll`) and the room is gone. If that deletion fails, the next
event or alarm tries again.

## Checking it

The unit tests run the rules, the SQLite store, the connection session and the API in Node (`pnpm test`). The host's
own runtime is exercised by `node scripts/check-room-server.mjs`, after `pnpm build` and the installation in
`deploy/`. It makes a room, joins three clients, plays two rounds with `pilotJump` comparing every score with the
game's own, drops one client in round 1 and lets it come back, lets the host leave in round 2 and checks that a
foreign `Origin`, an unknown code, an unknown hill and a jump sent too soon are refused. It also checks a refused
`hello` on a second connection after which the first still works, two `hello` messages and a `settings` sent at
once, and the leader closing with code 4001 after which another starts. CI runs it beside
`scripts/check-challenge-server.mjs`.
