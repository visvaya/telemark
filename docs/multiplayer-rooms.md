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
| `src/multiplayer/room-meter.ts` | the pure rules of the meter: a write's cost, the top-up and the hard stop |
| `src/multiplayer/room-protocol.ts` | the messages between the game and the server, and their parsing |
| `src/multiplayer/room.ts` | the room's state and its pure rules: `decide`, `viewFor`, `nextWakeMs` |
| `src/server/room-api.ts` | requests under `/api/rooms`: making a room and the WebSocket upgrade |
| `src/server/room-store.ts` | the room's state as one row of the object's SQLite |
| `src/server/room-storage.ts` | the only writer of the room object: its row, its alarm and its deletion |
| `src/server/room-session.ts` | what one connection may do: hello, hashing, size and message limits, phase and lobby budget |
| `src/server/room-connections.ts` | the decisions about connections that need no host |
| `src/server/room-turn.ts` | one event's turn over a room's state and connections, as plain values |
| `src/server/allowance-store.ts` | the rules of the one allowance object: grants, day key, HMAC and day end |
| `src/server/worker.ts` | the Worker entry, the `MultiplayerRoom` Durable Object for each room and `RoomAllowance` for all rooms' rows |
| `src/server/http.ts` | headers, error answers, network grouping, bounded bodies and key hashing shared with the challenge |

### Requests

| Request | Answer |
| --- | --- |
| `POST /api/rooms` with `Authorization: Bearer <key>` | makes a room and answers `{ "code": "<code>" }` |
| `GET /api/rooms/<code>` with `Upgrade: websocket` | joins the room over a WebSocket |

`POST /api/rooms` takes the hill of the new room in an optional JSON body `{ "hillId": "<id>" }`; without one it uses
the first hill of the game. Only a hill the server can compute (`challengeHill`) is accepted, as in `settings`; an
unknown one is refused as `badHill`. The body is read through the bounded reader shared with the challenge, at most
about 1 kB here, and refused as `tooLarge` (413) when it is longer, also when it arrives in pieces without a length.
Before a code is drawn, the API takes a grant of `ROOM.MAKE_ROOM_ROWS` (12) rows for the network from the allowance.
It draws a code and asks that code's object to make the room. An object that already has a living room refuses, and
another code is drawn, at most five times. A code names an object even when no room lives there; the upgrade of such
a code is refused by reading only, without creating a table or a row.

A join takes a top-up only in `fetch`, before the socket is accepted, from the network that joins. When the room has
at least `ROOM.LOW_ROWS` (90) left of today's grant, a join takes nothing; otherwise, or when its grant is of an
earlier day, it takes `ROOM.TOP_UP_ROWS` (150). After the grant's `await`, state, meter and sockets are read again,
so two joins at once cannot lose a top-up. A join that is refused as `dayFull` leaves a room where others are
playing as it was. Making a room takes `ROOM.MAKE_ROOM_ROWS` (12), which covers making and deleting it.

The upgrade is refused when `Origin` is missing or is not the origin of the request's own URL. Errors are words from
`CHALLENGE_ERRORS` (`src/challenge/protocol.ts`) with their HTTP status, and no answer is ever cached. The security
headers are the same as those of the daily challenge.

### Limits

Limit bindings of the host apply to a network: an IPv4 address, or an IPv6 `/64` (`deploy/wrangler.jsonc`), counted
approximately and in each location of the host.

- Making a room: 2 a minute.
- Joining one: 30 a minute, including a refused attempt and a code that names no room. A network that tries codes
  all day long makes 43,200 attempts; against 100 rooms living all day, with 244,140,625 codes, the chance to hit
  one is `43200 * 100 / 244140625`, about 1.8% (1 in 57). Rooms end after 30 minutes without activity, so
  keeping 100 of them alive all day takes many creations, which have their own limit.
- Rows of all rooms: one object, `RoomAllowance`, reached by the fixed name `ROOM_ALLOWANCE_NAME` in
  `src/server/allowance-store.ts`. For the current UTC day it grants rows to each network: at most
  `ROOM.MAX_NETWORK_ROWS_PER_DAY` (10,000) for one network and at most `ROOM.MAX_ROWS_PER_DAY` (50,000) for all
  networks together. The day's total is kept in the day's row and checked first; a refusal by the total reads that
  row and no other. A grant reads the same rows whatever the number of networks; a test compares 1 with 5,000.
  The rows the allowance itself writes for a grant are part of the total, so the total covers them. Outside it are:
  the deletion of the day's rows once it is over, one for each network, at most about 3,600 because every grant takes
  at least 14 of the 50,000; the alarm of a room that has no rows left and still cannot be deleted, about four a day;
  and the deletion of a room whose row cannot be read, with its alarms when that fails. They fit in the host's daily
  limit of 100,000 beside a usual day of the daily challenge, which shares it, but not beside one in which strangers
  use up the limits of both. A grant that would pass either limit writes nothing and is refused as `dayFull` (503),
  told apart from `tooMany` (429). A failure of the allowance object is answered as `failed` (500); nobody gets in for free. A grant that carries an
  earlier day than the stored day counts in the stored day and never wipes a newer one.
- For the allowance an IPv6 address counts under its first 48 bits; the rate limits stay on `/64`. A grant writes
  its day row and the network's row and has no secondary index. The allowance stores each network only as an
  HMAC-SHA-256 of it under a random key the object makes for the day and keeps beside the rows. When the day is
  over, key and rows are deleted by an alarm set once a day just after the UTC day's end, and also by the first
  grant of a new day if the alarm has not run; no address or hash outlives its day. A deletion that keeps failing
  is tried again after 1 minute, then twice as late each time, at most once in 6 hours; the failure is thrown so
  the host retries it. Hashing is asynchronous and done before the day's counts are read; from that read to the
  write there is no await, so two grants at once cannot both pass on the last free rows.
- Meter of a room: the room's single stored row keeps the rows granted, the rows spent and the UTC day of the grant.
  State and meter are written together as one row. Every write of the room's object goes through
  `src/server/room-storage.ts`, which adds to the meter: writing the row, `setAlarm`, and deletion. The meter
  survives hibernation. An event that only sets an alarm writes the row too, and both count.
- Bounds measured by tests: an 8-player contest and a rematch write fewer rows than `ROOM.LOW_ROWS`; a silent join
  writes 2 rows, and making a room writes 4 (its table counts as 2) and deleting it 2, within `ROOM.MAKE_ROOM_ROWS`; a
  round at its worst writes no more than `ROOM.ROUND_WORST_ROWS` (80) rows, also when strangers close and open sockets all through it; a deletion keeps back
  `ROOM.DELETE_ROWS` (2) rows. With all networks at the day's limit around midnight, 301 rooms
  fit in a day; in a test where nobody jumps, the allowance and the rooms write under 14,000 rows in one UTC day.
  The most they may write is what was granted, and after midnight the rounds that are still played on the grants of
  the day before.
- What stays possible: a few networks together can spend the day's 50,000 room rows on rooms of their own, so no
  new room or connection is granted until the next UTC day, but the half of the host's limit that rooms never get stays for the daily challenge. The
  number of requests a day is a limit of the whole account that these rules do not protect.

### Messages

A connection sends JSON text. The first message must be `hello` within 10 seconds of connecting. A room holds at
most `ROOM.MAX_SOCKETS` (16) open sockets at once, twice its eight places, and at most `ROOM.MAX_PLAYERS` (8) of
them that have not said `hello`; eight connections at once into a new room are all accepted and a ninth without
`hello` is refused with `tooMany`. Sockets that are closing are counted apart, with a larger limit of
`ROOM.MAX_CLOSING_SOCKETS` (64), so clients that never answer a close cannot lock the room or grow without end.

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
waking the object. A connection whose last ping is older than 25 seconds when the room checks during a round counts
as lost. In a round lost connections are looked for at most once in `ROOM.LOSS_CHECK_MS` (12 seconds), whatever the
pings do; the round's deadline, a `hello` deadline and a held player's time still ring on time, and a silent loss
never holds a round longer than 40 seconds after the last ping. The alarm wakes at the room's next time from
`nextWakeMs`, at the earliest hello deadline, at the next loss check and at the end of a lost player's 15 seconds.
It is moved only when it has to ring earlier; when it rings too early it sets itself for the next time.

When little is left, under `ROOM.LOW_ROWS` or because the grant is of an earlier day, and no round is played, the
connection whose message was just handled is closed with 4010 (`renew`) after the message was handled and
answered; it joins again and tops the room up. A round starts only when what is left covers a whole round at its
worst (`ROOM.ROUND_WORST_ROWS` plus `ROOM.DELETE_ROWS`); otherwise the leader gets 4010 first and the round does not
start. A grant of an earlier day covers only finishing the round being played and the deletion; outside a round
only the end of a connection and a `leave` are written from it, a join tops up first, and an alarm that rings may end what is due. When what is
left would not cover the next write and the deletion, the hard stop ends the room: players get the usual end and
the data go. Players who play fairly never meet it; a test of an 8-player contest and rematch shows so. A deletion
that keeps failing is tried again after 1 minute, then twice as late each time, at most once in 6 hours. A room with no rows
left to count that in waits the 6 hours at once; the meter counts neither this alarm nor
the deletion of a row that cannot be read.

A connection's `phase` in a round lives in its WebSocket attachment; a `phase` message writes no row. A message
over 17,000 bytes (the size of a jump plus the JSON around it) closes the connection, and so does more than 20
messages in 10 seconds. A second connection of the same player replaces the first, which is closed with a code of
its own. `webSocketMessage` awaits nothing but reading and hashing what arrived, and only `hello` needs the
asynchronous hash; a queue kept per socket in memory makes sure a `leave`, `ready` or `jump` that arrived before a
close is handled before it. Whether a player is connected follows from the open sockets and their attachments,
never from a close code a client sends: every end of a socket clears the player in its attachment and disconnects
them when no other open socket is theirs. A closed socket's messages are ignored, and a close by the server
disconnects in the same step. A player whose `hello` was refused is never put into the attachment. After a restart
of the object, players marked connected without an open socket are disconnected at the next event or alarm.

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
| 4010 | `renew`: the room is low or its grant is of an earlier day, or a round does not fit; reconnect to top up |

## Data

The room's whole state is one JSON row in the room object's SQLite database, with its meter: rows granted, rows
spent and the UTC day of the grant. It is read once per event and written after each change, before anything is
sent; an event that changes nothing writes nothing, an event that would only renew the activity time is renewed at
most once a minute, and a write fails when the stored row differs from the one that was read. Every write of the
row, every `setAlarm` and the deletion go through `src/server/room-storage.ts` and add to the meter; a test keeps
all other calls out of the room object. The row holds the room's code, phase, hill, leader, round and seed, the
last activity time, the next alarm and loss check, failed deletion attempts, and for each player: the SHA-256 hash
of the player's key as their id, a short id made by the room, name, connection and ready state, join time, the
first round they take part in, and each jump's input and result. The input is kept so that the same jump sent again
gives the same answer and so that the room can check a repeated jump; it is never sent in a view.

The player's key is hashed as soon as the `hello` arrives; the key itself is never stored and never logged. A
message handler that fails is caught and logged without the message's content; the stored state is not rolled
back. A failed `send` ends only that connection, the others still get their message, and the state stays. The
player's network address is used only for the rate limits and the allowance grant: it is not stored with the room,
not put in a socket tag and not logged; the room passes it to the allowance, which keeps only the HMAC under its
day's key.

A row that cannot be read, or has another schema version, is deleted and its room is gone, so its code is free
again. There is no archive: when a room ends after 30 minutes without activity, on the hard stop, or because its
state is ended, it is not written: the object deletes all its storage and the room is gone. If that deletion fails,
the failure is recorded in the meter and a retry alarm is set to try again after 1 minute, then twice as late each
time, at most once in 6 hours; the alarm handler rethrows the error so the host retries it too.

## Checking it

The unit tests run the rules, the SQLite store, the connection session, the allowance and the API in Node
(`pnpm test`). They include a seeded property test of random histories (joins, messages, pings, losses, clock jumps
over midnight, restarts and failing deletions) that checks at every step that no room wrote more rows than it was
granted, long runs of pings and rounds across a day, and a day at the allowance's limit around midnight. The fake
host counts rows read and written and rings alarms as time goes on. The host's own runtime is exercised by
`node scripts/check-room-server.mjs`, after `pnpm build` and the installation in `deploy/`. It makes a room, joins
three clients, plays two rounds with `pilotJump` comparing every score with the game's own, drops one client in
round 1 and lets it come back, lets the host leave in round 2 and checks that a foreign `Origin`, an unknown code,
an unknown hill and a jump sent too soon are refused. It also checks a refused `hello` on a second connection after
which the first still works, two `hello` messages and a `settings` sent at once, a client joining with a forged
`x-telemark-network`, eight connections opened at once into a new room, a `leave` sent just before a close after
which the others see the player gone, and the leader closing with code 4001 after which another starts. CI runs it
beside `scripts/check-challenge-server.mjs`.
