# Multiplayer rooms

Rooms let up to sixteen players jump together for two rounds. This document describes the rules, the server that
keeps them, the list of open and closed rooms, the messages between the game and the server, and what is stored and
for how long. The pure rules live in `src/multiplayer/`, the server in `src/server/`.

## Rules

The numbers are in `src/multiplayer/room-rules.ts`.

- A room has a code of six characters drawn from `34679ACDEFGHJKMNPQRTUVWXY`: 25 characters, so there are
  244,140,625 codes. The letters that look alike (0, O, 1, I, L, 5, S, 8, B and 2) are left out. A code typed in
  small letters, with spaces or hyphens, is read in capitals without them. A room has a random 32-character id made
  of 16 random bytes as hex; its Durable Object is named after this id, not after its code.
- A room is `"hidden"` (the default: not listed, joined by its code or link), `"closed"` (listed, joined only by its
  code) or `"open"` (listed, joined by its list id, or by its code). The leader may change its access at any time and
  may ask for a new code at any time; players in the room stay. Making a room hidden removes its row from the list
  before the leader is told; the old code stops working at once and is not given out again for a day.
- A room has eight places unless its maker chooses otherwise, from one to `ROOM.MAX_PLAYERS` (16). It holds at most
  as many players as it has places. The code and the list id are different: the list id is only the random id of the
  room and tells nothing about the code. A closed room's code is a secret: it is in no answer, error or log that
  somebody outside the room can get. Its row in the list only tells that it is there; joining a closed room by its
  list id is refused, as it is for a hidden room.
- The room's name is optional when it is made, given once for a room of any kind. It goes through the same cleaning,
  length limit (16 characters) and `isNameAllowed` as a player's name; a refused name gives `badName` and makes no
  room. An empty one is null, and the game then names the room after its leader. The list row follows the leader: the
  name of who leads now, and the room's name when it has none, change when the leader leaves or is lost, and when
  the leader's name changes. Two rooms may have one name.
- The list shows listed rooms that have someone connected and are not full. It is ordered waiting first, then the
  rooms with more players, then the newer, and gives at most 50. It gives the list id, access, the room's name or
  null, the leader's name, hill, number of players, places and state (`waiting` or `playing`). No other player's
  name, player id or hash is in it.
- What a player sees of a room is its code, access, name, places, list id (when listed), phase, round, hill, leader,
  the times of the leader's loss and the next automatic round, the running round's seed and times, the server's time,
  and for each player the short id, name, number among players of the same name, host, ready and connected flags, the
  first round they take part in, phase, scores, total points, place and whether this row is the asker's own. The
  leader also sees the names of the banned players, with the short id of each ban, and may lift a ban.
- A room has one leader. "Next" is the connected player who has been in the room longest.
  - The leader leaves: the next one leads at once and for good. Whoever left comes back as an ordinary player.
  - The leader's connection is lost: nothing changes for 30 s (the view says until when), then the next one leads.
    The former leader gets the lead back only when they return within 5 minutes of the loss; later it stays where it
    is. When the stand-in is lost as well, the same rule finds the next one.
  - The leader is there but does nothing. Between the rounds the next round starts by itself after 60 s (the view
    says when). In the lobby and after the end: when at least one other player is connected and all the others have
    been ready for 60 s, the lead passes for good to the next one. `ready` therefore also works after the end. Any
    act of the leader starts the 60 s again.
  - Nobody is connected: the lead stays; whoever returns first leads when the leader's 30 s are over. When the last
    player leaves by themselves, the room ends at once.
  - A new leader takes over everything, bans and the code included.
- A room plays two rounds on one hill, 90 seconds each. The leader chooses the hill in the lobby and starts each
  round, except for the automatic next round above. A player who joins after a round has started waits for the
  next one and scores nothing in the running one.
- The server computes every jump from the player's input with the same code as the daily challenge (`src/sim`), in
  the room's hill and the round's seed. It accepts no distance, points or result from a client. A hill the server
  cannot compute is refused as `badHill`. A jump is refused when it is sent sooner than its number of frames allows,
  with the same allowance for clocks and slow devices as the daily challenge (`src/challenge/jump-time.ts`), before
  the jump is computed.
- A player lost in the lobby keeps a place for 60 seconds when the room is full and another player wants it. A player
  lost during a round holds the round for at most 15 seconds from when their silence makes them lost; the round ends
  at that time or at its 90-second deadline. A silent connection counts as lost 25 seconds after its last ping, so a
  round is held no longer than 40 seconds after that ping. Every connected participant who has not jumped holds it
  until its deadline or their loss.
- The leader of a room of any kind may remove a player (`remove`, by short id) or ban them (`ban`). The connection
  gets the refusal reason `removed` or `banned` and is closed. A removed player may come back by the way they came; a
  banned key cannot return to that room while it lives. Nobody may remove or ban themselves. Both follow the rules of
  leaving during a round. A ban also covers the network (`networkOf`) the player came from: a key the room has not
  seen before cannot join from there. Those already in the room, or who were in it before, stay and may come back, as
  one network can be a home, a school or a mobile operator. The leader may ban without the network
  (`network: false`). The room keeps only a keyed hash of a network, with a random key of its own, never the address,
  and it goes with the room. The list of the banned is bounded (`ROOM.MAX_BANS`); the oldest are forgotten first. It
  holds player hashes, which no view carries. The leader sees the banned names and lifts one with `unban`.
- One key has at most one listed room at a time: making another ends an earlier one when no other player is
  connected there (the owner's own connections there are closed as `ended`), and is refused (`inRoom`) only while
  another player is connected there.
- Places are shared: players equal on points share a place. Points count by the same rule as the challenge (`fis`):
  a jump with no distance or a negative sum counts 0 for that round.
- A room with no activity for 30 minutes ends, and is deleted.

## Server

| Module | Role |
| --- | --- |
| `src/multiplayer/room-rules.ts` | the limits of a room, its codes, ids and places |
| `src/multiplayer/room-meter.ts` | the pure rules of the meter: a write's cost, the top-up and the hard stop |
| `src/multiplayer/room-protocol.ts` | the messages between the game and the server, and their parsing |
| `src/multiplayer/room.ts` | the room's state and its pure rules: `decide`, `viewFor`, `nextWakeMs` |
| `src/multiplayer/room-list.ts` | the list's rows, claims, order and pure rules |
| `src/server/room-api.ts` | requests under `/api/rooms`: making, listing, lookup and the WebSocket upgrade |
| `src/server/room-list-types.ts` | the list object as the API and rooms reach it |
| `src/server/room-list-object.ts` | the `RoomList` Durable Object: one meta row, code claims and one row per listed room |
| `src/server/room-list-store.ts` | the list's SQLite rows and the ready row the list is read from |
| `src/server/room-list-storage.ts` | the only writer of the list object; rooms pay for its writes |
| `src/server/room-store.ts` | the room's state as one row of the object's SQLite |
| `src/server/room-storage.ts` | the only writer of the room object: its row, its alarm and its deletion |
| `src/server/room-session.ts` | what one connection may do: hello, hashing, size and message limits, phase and lobby budget |
| `src/server/room-connections.ts` | the decisions about connections that need no host |
| `src/server/room-turn.ts` | one event's turn over a room's state and connections, as plain values |
| `src/server/allowance-store.ts` | the rules of the one allowance object: grants, day key, HMAC and day end |
| `src/server/worker.ts` | the Worker entry, the `MultiplayerRoom` Durable Object for each room and `RoomAllowance` for all rows |
| `src/server/http.ts` | headers, error answers, network grouping, bounded bodies and key hashing shared with the challenge |

### Requests

| Request | Answer |
| --- | --- |
| `POST /api/rooms` with `Authorization: Bearer <key>` | makes a room and answers `{ "code": "<code>", "id": "<list id>" }` |
| `GET /api/rooms` | answers `{ "rooms": [...] }`: the listed rooms |
| `GET /api/rooms/<code>` with `Upgrade: websocket` | joins a hidden or closed room, or an open room, by its code |
| `GET /api/rooms/<list id>` with `Upgrade: websocket` | joins an open room from the list; refused for hidden and closed rooms |

`POST /api/rooms` takes an optional JSON body: `{ "hillId": "<id>", "access": "hidden" | "closed" | "open", "name": "<name>", "places": <1..16> }`; without fields it uses the first hill of the game, `hidden`, no name and 8 places. Only a hill the server can compute (`challengeHill`) is accepted, as in `settings`; an unknown one is refused as `badHill`. Anything but the three access words is refused as `badRequest`. The body is read through the bounded reader shared with the challenge, at most about 1 kB here, and refused as `tooLarge` (413) when it is longer, also when it arrives in pieces without a length.

A room's code is claimed in the list object in one step before the room object is made, so two rooms never get the same code; a taken code is drawn again, at most five times. The room object is named after a random id, and the list object keeps which code belongs to which room for rooms of every kind (`room_code` claims in its meta row), retiring a replaced or released code for a day. For a listed room the same claim reserves its row in the list (or refuses as `listFull` when 500 rows are there). Hidden rooms still work when the list is full. Before a code is drawn, the API takes a grant of `ROOM.MAKE_ROOM_ROWS` (14) rows for the network from the allowance; it covers making the room, the list's claim of its code and first row, and its later deletion including the list's removal. An object that already has a living room refuses, and another code is drawn.

A join looks the code or list id up in the list object, then hands the WebSocket upgrade to the room object. A code names no room or a list id names no open room: `notFound`. A join that reaches a room object with no living room releases that id in the list, so a dead row goes at the first try to join. A join takes a top-up only in `fetch`, before the socket is accepted, from the network that joins. When the room has at least `ROOM.LOW_ROWS` (170) left of today's grant, a join takes nothing; otherwise, or when its grant is of an earlier day, it takes `ROOM.TOP_UP_ROWS` (300). State, meter and sockets are read again after every `await` in `fetch` (the network hash and the grant), and the checks (ended, open by list id, sockets) are made on what was read last, so two joins at once cannot lose a top-up or overwrite another's change. A join that is refused as `dayFull` leaves a room where others are playing as it was. Making a room takes `ROOM.MAKE_ROOM_ROWS` (14), which covers making, its list entries and deleting it. `GET /api/rooms` has the network's own limit of requests (`LIST_LIMIT` in `deploy/wrangler.jsonc`).

The upgrade is refused when `Origin` is missing or is not the origin of the request's own URL. Errors are words from `CHALLENGE_ERRORS` (`src/challenge/protocol.ts`) with their HTTP status, and no answer is ever cached. The security headers are the same as those of the daily challenge.

The list object reads its list from its memory or its one ready meta row, never by scanning the listed rows. A room reports its row after a turn that changes what the list shows, and reports again when a turn that writes anyway comes `ROOM.LIST_REPORT_AFTER_MS` (20 minutes) or more after the last report; a living room has an event at least every `ROOM.IDLE_ROOM_MS` (30 minutes), so 20 + 30 < 60 and a listed row is renewed in time. A row not reported for `ROOM.LIST_EXPIRE_MS` (60 minutes) is dropped when the list is read, so a lost removal cannot leave a dead room there for good. Reports run after the turn, outside it, one at a time per room; each reads the room's state when it is sent and compares it with the last revision reported, so an older report cannot overwrite a newer one and a report on its way cannot put a room back that became hidden or ended. A failed report is logged and sent again with the next change or alarm without disturbing the room. A room removes its row when it ends, empties or is made hidden; a hidden room leaves the list before its leader is told it is done. The list object has no meter and no allowance of its own: whoever causes a write of the list pays for it from the room's own meter, before the list is asked, and a room without rows for a report does not report, keeping enough for its removal.

### Limits

Limit bindings of the host apply to a network: an IPv4 address, or an IPv6 `/64` (`deploy/wrangler.jsonc`), counted approximately and in each location of the host.

- Making a room: 2 a minute.
- Joining one: 30 a minute, including a refused attempt and a code that names no room. A network that tries codes all day long makes 43,200 attempts; against 100 rooms living all day, with 244,140,625 codes, the chance to hit one is `43200 * 100 / 244140625`, about 0.018% (1 in 5650). Rooms end after 30 minutes without activity, so keeping 100 of them alive all day takes many creations, which have their own limit.
- Asking for the list: 30 a minute.
- Rows of all rooms and the list: one object, `RoomAllowance`, reached by the fixed name `ROOM_ALLOWANCE_NAME` in `src/server/allowance-store.ts`. For the current UTC day it grants rows to each network: at most `ROOM.MAX_NETWORK_ROWS_PER_DAY` (10,000) for one network and at most `ROOM.MAX_ROWS_PER_DAY` (50,000) for all networks together. The day's total is kept in the day's row and checked first; a refusal by the total reads that row and no other. A grant reads the same rows whatever the number of networks; a test compares 1 with 5,000. The rows the allowance itself writes for a grant are part of the total, so the total covers them. A grant that would pass either limit writes nothing and is refused as `dayFull` (503), told apart from `tooMany` (429). A failure of the allowance object is answered as `failed` (500); nobody gets in for free. A grant that carries an earlier day than the stored day counts in the stored day and never wipes a newer one. A room that ends gives the unspent rows of today's grant back to the day's total after it has deleted everything, in one call that writes one row; below `ROOM.RETURN_MIN_ROWS` (20) it is not worth it. The return does not change any network's own count, the total never goes below what was really written, and a return for an earlier day is ignored.
- For the allowance an IPv6 address counts under its first 48 bits; the rate limits stay on `/64`. A grant writes its day row and the network's row and has no secondary index. The allowance stores each network only as an HMAC-SHA-256 of it under a random key the object makes for the day and keeps beside the rows. When the day is over, key and rows are deleted by an alarm set once a day just after the UTC day's end, and also by the first grant of a new day if the alarm has not run; no address or hash outlives its day. A deletion that keeps failing is tried again after 1 minute, then twice as late each time, at most once in 6 hours; the failure is thrown so the host retries it. Hashing is asynchronous and done before the day's counts are read; from that read to the write there is no await, so two grants at once cannot both pass on the last free rows.
- Meter of a room: the room's single stored row keeps the rows granted, the rows spent and the UTC day of the grant. State and meter are written together as one row. Every write of the room's object goes through `src/server/room-storage.ts`, which adds to the meter: writing the row and `setAlarm`, while deletion uses the reserve kept back. The meter survives hibernation. An event that only sets an alarm writes the row too, and both count. The list object has no meter: every write of the list goes through `src/server/room-list-storage.ts`, and the room's meter counts the list's claim and first row (`ROOM.LIST_CLAIM_ROWS`), each report (`ROOM.LIST_REPORT_ROWS`), each change of code (`ROOM.LIST_CODE_ROWS`) and the reservation, removal and release of its row (`ROOM.LIST_ACCESS_ROWS`), in the same commit as the change that causes them. Rows the list drops as stale were paid for by their room because its deletion reserve kept the removal back.
- Bounds measured by tests with 16 players: a 16-player contest and rematch writes 92 rows in a room (22 to make it and join the players, 34 more for the two rounds and 36 for the rematch), and a round at its worst with 16 players wrote 36 rows in the measured case; `ROOM.ROUND_WORST_ROWS` is 120, `ROOM.LOW_ROWS` 170 and `ROOM.TOP_UP_ROWS` 300. A listed room with 8 players and one rematch from making to ending wrote 60 room rows, 46 list rows and 10 allowance rows (116 in all); it took 9 client HTTP requests (one make and eight joins). With all networks at the day's limit around midnight, 157 rooms made and joined fit in the 50,000 rows of a day (and about 157 16-player contests and rematches in them); a test also keeps the allowance, list and rooms under 16,000 rows on one UTC day when nobody jumps, and a property test sums the real writes of the room, the list and the allowance and holds them under the day's 50,000, with a room writing no more rows than it was granted across random histories with changes of access and code, bans and restarts.
- The most they may write is what was granted, and after midnight the rounds that are still played on the grants of the day before. A deletion keeps back `ROOM.DELETE_ROWS` (4) rows: two to delete the room and two for the list's removal.
- What stays possible: a few networks together can spend the day's 50,000 room rows on rooms of their own, so no new room or connection is granted until the next UTC day, but they cannot touch the daily challenge's rows. The number of requests a day is a limit of the whole account that these rules do not protect.

### Messages

A connection sends JSON text. The first message must be `hello` within 10 seconds of connecting. A room holds at most `ROOM.MAX_SOCKETS` (32) open sockets at once, twice its most players, and at most its places of them that have not said `hello`; eight connections at once into a new default room are all accepted and a ninth without `hello` is refused with `tooMany`. Sockets that are closing are counted apart, with a larger limit of `ROOM.MAX_CLOSING_SOCKETS` (64), so clients that never answer a close cannot lock the room or grow without end.

| Message | Fields | Meaning |
| --- | --- | --- |
| `hello` | `key`, `name`, `revision`, `protocol` | joins the room; `key` is the player's key, hashed at once |
| `ready` | `ready` | the player is ready in the lobby or after the end |
| `settings` | `hillId` | the leader changes the hill in the lobby |
| `start` | none | the leader starts a round, or the next one |
| `phase` | `phase`, `round` | the player's phase in the round: `gate` then `flying` |
| `jump` | `round`, `inputs` | the input of the player's jump, as the daily challenge encodes it |
| `rematch` | none | the leader starts over in the lobby after two rounds finished |
| `leave` | none | the player leaves the room |
| `access` | `access` | the leader changes the room to `hidden`, `closed` or `open` |
| `newCode` | none | the leader asks for a new code; the old one stops at once |
| `remove` | `id` | the leader removes the player with this short id |
| `ban` | `id`, optional `network` | the leader bans the player; `network: false` keeps their network out of it |
| `unban` | `id` | the leader lifts the ban with this short id |

The server answers with JSON text:

| Message | Fields | Meaning |
| --- | --- | --- |
| `room` | `view` | the whole room as this player sees it |
| `refused` | `reason` | why the last message did nothing; a word from `ROOM_REFUSALS` |

A view carries no key, no hash of a key and no other player's input. It shows the room's code, access, name, places,
list id when listed, phase, round, hill, leader, when the leader's loss ends and the next automatic round starts,
the banned names for the leader, the running round's seed and times, the server's time, and for each player the short
id, name, number among players of the same name, host, ready and connected flags, the first round they take part in,
phase, scores, total points, place and whether this row is the asker's own.

The game sends the text `ping` every 10 seconds; the host's automatic WebSocket response answers `pong` without
waking the object. A connection whose last ping is older than 25 seconds when the room checks during a round counts
as lost. In a round lost connections are looked for at most once in `ROOM.LOSS_CHECK_MS` (12 seconds), whatever the
pings do; the round's deadline, a `hello` deadline and a held player's time still ring on time, and a silent loss
never holds a round longer than 40 seconds after the last ping. The alarm wakes at the room's next time from
`nextWakeMs`, at the earliest hello deadline, at the next loss check, at the leader's takeover or pass, at the
automatic next round and at the end of a lost player's 15 seconds. There is no renewal alarm; it is moved only when
it has to ring earlier, and when it rings too early it sets itself for the next time.

When little is left, under `ROOM.LOW_ROWS` or because the grant is of an earlier day, and no round is played, the
connection whose message was just handled is closed with 4010 (`renew`) after the message was handled and
answered; it joins again and tops the room up. A round starts only when what is left covers a whole round at its
worst (`ROOM.ROUND_WORST_ROWS` plus `ROOM.DELETE_ROWS`); otherwise the leader gets 4010 first and the round does not
start. A grant of an earlier day covers only finishing the round being played and the deletion; outside a round
only the end of a connection and a `leave` are written from it, a join tops up first, and an alarm that rings may end what is due. When what is
left would not cover the next write and the deletion, the hard stop ends the room: players get the usual end and
the data go. Players who play fairly never meet it; a test of an 16-player contest and rematch shows so. A deletion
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
of the object, players marked connected without an open socket are disconnected at the next event or alarm. The
keyed hash of the network a connection came from is kept in that connection's attachment, never the address.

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
| 4009 | no longer used; a connection changing the lobby too often is closed with `renew` |
| 4010 | `renew`: the room is low or its grant is of an earlier day, a round does not fit, or the connection kept changing the lobby |
| 4011 | removed by the leader; the connection got the refusal reason `removed` |
| 4012 | banned by the leader; the connection got the refusal reason `banned` |

## Data

The room's whole state is one JSON row in the room object's SQLite database, with its meter: rows granted, rows
spent and the UTC day of the grant. It is read once per event and written after each change, before anything is
sent; an event that changes nothing writes nothing, an event that would only renew the activity time is renewed at
most once a minute, and a write fails when the stored row differs from the one that was read. Every write of the
row, every `setAlarm` and the deletion go through `src/server/room-storage.ts` and add to the meter; a test keeps
all other calls out of the room object. The row holds the random id, code, access, name, places and creation time,
phase, hill, leader, when the leader's loss or takeover counts from, the former leaders' five-minute claims, the
last leader act and the next automatic round, the round and seed, the last activity time, the next alarm and loss
check, failed deletion attempts, the last listed revision and report time, a random network key, and for each
player: the SHA-256 hash of the player's key as their id, a short id made by the room, name, connection and ready
state (and when they became ready), join time, birth in the room for their network, the first round they take part
in, the keyed hash of the network they came from, and each jump's input and result. The input is kept so that the
same jump sent again gives the same answer and so that the room can check a repeated jump; it is never sent in a
view. The banned entries keep the short id, name, player hash, keyed network hash (or null) and time; the seen hashes
keep the keys that were in the room so a network ban does not shut them out, both bounded.

The list object has one ready meta row, one row per listed room (`listed_room`) and its code claims in the meta
row. A listed room row holds the list id, access, name, leader's name, hill, players
connected and present, places, state, creation and report times and revision. A code claim holds the code, the
room's id, the hash of the key that made the room, and a retirement time while it is out of use. A code is claimed,
replaced and released in one synchronous transaction; a retired code stays out of use until its day passes.

The player's key is hashed as soon as the `hello` arrives; the key itself is never stored and never logged. A
message handler that fails is caught and logged without the message's content; the stored state is not rolled
back. A failed `send` ends only that connection, the others still get their message, and the state stays. The
player's network address is used only for the rate limits, the allowance grant and a keyed HMAC for a room's network
ban: it is never stored with the room, never put in a socket tag and never logged; the room keeps only the keyed
hash under its own random key, which goes with the room. The allowance keeps each network only as an HMAC under its
day's key.

A row that cannot be read, or has another schema version, is deleted and its room is gone; joining its code no
longer finds a living room, and its listed row is released at that first try to join or dropped when its report time runs out. There is no archive: when
a room ends after 30 minutes without activity, on the hard stop, because its last player left, or because its
state is ended, it is not written: the object deletes all its storage and the room is gone, and its list row and
code claim are released. If that deletion fails, the failure is recorded in the meter and a retry alarm is set to
try again after 1 minute, then twice as late each time, at most once in 6 hours; the alarm handler rethrows the
error so the host retries it too. A listed row whose room vanished without a report is dropped by the list when its
time runs out.

## Checking it

The unit tests run the rules, the SQLite store, the connection session, the allowance, the list object and the API
in Node (`pnpm test`). They include seeded property tests of random histories (joins, messages, pings, losses,
access and code changes, bans, clock jumps over midnight, restarts and failing deletions) that sum the real writes of
rooms, list and allowance under the day's 50,000 and check at every step that no room writes more rows than it was
granted, long runs of pings and rounds across a day, and a day
at the allowance's limit around midnight. The fake host counts rows read and written and rings alarms as time goes
on. The host's own runtime is exercised by `node scripts/check-room-server.mjs`, after `pnpm build` and the
installation in `deploy/`. It makes a room of each kind, finds the open and closed ones in the list and not the
hidden one, checks that no answer holds the code of the closed one, joins the open one from the list and the closed
one with its code, removes a player who then returns, bans one who then cannot, sees the row disappear when the room
ends, and then plays two rounds with `pilotJump` comparing every score with the game's own, drops one client in
round 1 and lets it come back, lets the leader leave in round 2 and checks that a foreign `Origin`, an unknown code,
an unknown hill and a jump sent too soon are refused. It also checks a refused `hello` on a second connection after
which the first still works, two `hello` messages and a `settings` sent at once, a client joining with a forged
`x-telemark-network`, eight connections opened at once into a new room, a `leave` sent just before a close after
which the others see the player gone, and a leader leaving after which another starts. CI runs it beside
`scripts/check-challenge-server.mjs`.
