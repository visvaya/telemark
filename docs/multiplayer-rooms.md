# Multiplayer rooms

Rooms let up to sixteen players jump together, two rounds on a hill: on one hill, or on several one after another
with a cup classification. Computer jumpers can take the places nobody took. This document describes the rules,
the server that keeps them, the list of open and closed rooms, the messages between the game and the server, and what is stored and
for how long. The pure rules live in `src/multiplayer/`, the server in `src/server/`.

## Rules

The numbers are in `src/multiplayer/room-rules.ts`.

- A room has a code of six characters drawn from `34679ACDEFGHJKMNPQRTUVWXY`: 25 characters, so there are
  244,140,625 codes. The letters that look alike (0, O, 1, I, L, 5, S, 8, B and 2) are left out. A code typed in
  small letters, with spaces or hyphens, is read in capitals without them. A room has a random 32-character id made
  of 16 random bytes as hex; its Durable Object is named after this id, not after its code.
- A room is `"hidden"` (the default: not listed, joined by its code or link), `"closed"` (listed, joined only by its
  code) or `"open"` (listed, joined by its list id, or by its code). The leader may change its access at any time and
  may ask for a new code at any time; players in the room stay. The two share a limit: five together in ten
  minutes, kept in the room's state; over it the room answers `tooOften` and stays as it is. Making a room hidden
  removes its row from the list before the leader is told. The old code stops admitting anybody new at once, also
  for a new player who connected with it and has not said `hello` yet; a player who is in the room can still come
  back by it, because the room refuses every other newcomer with that code as `notFound`. The old code is not given
  out again for a day (sooner only when the limits on retired codes below are reached).
- A room has eight places unless its maker chooses otherwise, from two to `ROOM.MAX_PLAYERS` (16). It holds at most
  as many players as it has places. The leader may change the places in the lobby with `places`, never below the
  number of players then in the room; the list follows the change as it follows every listed field. The code and the
  list id are different: the list id is only the random id of the room and tells nothing about the code. A closed
  room's code is a secret: it is in no answer, error or log that somebody outside the room can get. Its row in the
  list only tells that it is there; joining a closed room by its list id is refused, as it is for a hidden room.
- The room's name is optional when it is made, given once for a room of any kind. It goes through the same cleaning,
  length limit (16 characters) and `isNameAllowed` as a player's name; a refused name gives `badName` and makes no
  room. An empty one is null, and the game then names the room after its leader. The list row follows the leader: the
  name of who leads now, and the room's name when it has none, change when the leader leaves or is lost, and when
  the leader's name changes. Two rooms may have one name.
- The list shows listed rooms that have someone connected and are not full. It is ordered waiting first, then the
  rooms with more players, then the newer, and gives at most 50. It gives the list id, access, the room's name or
  null, the leader's name, current hill (`hillId`), how many competitions the room jumps (`hillCount`: its hills,
  twice over in a double cup), number of players, places and state (`waiting` or `playing`). No other player's
  name, player id or hash is in it. A row nobody has joined counts toward the 500 rows only for its first 2 minutes.
- What a player sees of a room is listed under "Messages" below. The leader also sees the names of the banned
  players, with the short id of each ban, and may lift a ban.
- A room has one leader. "Next" is the connected player who has been in the room longest.
  - The leader leaves: the next one leads at once and for good. Whoever left comes back as an ordinary player.
  - The leader's connection is lost: nothing changes for 30 s (the view says until when), then the next one leads.
    The former leader gets the lead back only when they return within 5 minutes of the loss; later it stays where it
    is. When the stand-in is lost as well, the same rule finds the next one.
  - The leader is there but does nothing. Between the rounds, also between two hills, the next round starts by itself
    after 60 s (the view says when). The next hill is an exception: after a hill on which no player in the room made a
    jump, whatever the computer jumpers did, the break waits for the leader's start, no time is shown and the room ends
    by its idle limit as in the lobby. In that break, when the leader is connected but has done nothing for 5 minutes
    and at least one other player is connected, the lead passes for good to the next one, ready or not. The 5 minutes
    count from the end of the hill, and start anew when the first player comes to a leader who was alone there. A break
    with a running time never passes the lead. In the lobby and after the end: when at least one other player is
    connected and all the others have been ready for 60 s, the lead passes for good to the next one. `ready` therefore
    also works after the end. The next one is the connected player who stands after the leader in the order the players
    came in, going round to the first, so every player gets a turn. Any act of the leader starts the 60 s, or the
    5 minutes, again. A lead that passes for idleness is no activity: a room where nobody does anything still ends.
    When the leader opens the choice of hills and while they tick hills, which are sent only once chosen, the game sends
    the room's current choice again, at most once in 20 s, and that counts as an act.
  - Nobody is connected: the lead stays; whoever returns first leads when the leader's 30 s are over. When the last
    player leaves by themselves, the room ends at once.
  - A new leader takes over everything, bans and the code included, and their own silence is lifted. A stand-in who
    hands the lead over keeps the claims of the others and gives none to the one who hands over, so a lost leader
    may still take the lead back within five minutes.
- A room jumps two rounds on each of its hills, 90 seconds each. The leader chooses the hills in the lobby, any
  number of those the server knows and at least one, and whether the series is doubled; the leader starts each round,
  except for the automatic next round above. The hills are jumped in the order of the game's list, and a double series
  goes through them twice, as the cup of the individual competition does (`cupSchedule`). The number of the round
  counts on through the whole series: the first hill has rounds 1 and 2, the second rounds 3 and 4. A player who joins
  after a round has started waits for the next one and scores nothing in the running one.
- A room with several hills keeps a cup classification. As the second round of a hill ends, every player who made a
  jump there gets a place on it, equal totals sharing one, and cup points for that place by the table of the cup; a
  player who was away or made no jump gets neither. A place once given does not change, also when players leave.
  Players are ordered by cup points, then by the number of wins, of second places and so on, and players equal on all
  of that share a place, at the end too. After a hill that is not the last, the room is between rounds: the next start
  opens the next hill, on which everybody in the room takes part from its first round. After the last hill the series
  is finished, and `rematch` starts over with empty results.
- The leader may put computer jumpers in the free places, in the lobby: at one of the levels of the individual
  competition or at random ones. The maker of a room may choose them as it is made; without that a new room has none.
  A `rematch` keeps the setting. As a hill opens, each free
  place goes to a computer jumper of the game's list who is not in the field yet, so people and computer jumpers are
  never more than the places. Their talents stay for the series; their form is drawn anew for each hill. They stand
  in the tables and in the cup classification with the players and can win. A computer jumper never leads, is never
  ready or connected, cannot be removed, banned, silenced or reported, writes no chat, keeps no room alive (the last
  player leaving ends it) and does not count in the list of rooms.
- The server computes a computer jumper's jump as the individual competition does, with its default landing and the
  room's points rule, from a seed it draws for that jump alone and neither stores nor sends. While a player holds the
  round up, the first jumps 10 seconds after the start and the next ones every 2 seconds; once no player does, the
  rest follow at once. One call of the room computes at most one jump, as a jump costs processor time. The round ends
  when players and computer jumpers are done. The 90-second deadline also ends it for computer jumpers who have not
  jumped, which the times above are far from reaching.
- Somebody who comes in during the series takes the place of the computer jumper who is last in the cup, then on the
  running hill; that one leaves the tables, and places already given do not change. After the end nobody gives way.
  The place of a player who leaves stays free until the next hill opens.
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
- One key makes one room at a time, of any kind. Making another is refused (`inRoom`) only while the key itself
  is still a player of the earlier room and another player is connected there; if the key alone is connected there,
  the earlier room ends (the owner's own connections there are closed as `ended`). When the maker has left it
  (`leave`, removal, ban), the room goes on without them, the claim has no owner, and they may make another. A room
  nobody has joined still ends when the key makes another while nobody else is there.
- Places are shared: players equal on points share a place. Points count by the same rule as the challenge (`fis`):
  a jump with no distance or a negative sum counts 0 for that round.
- Chat lines are sent in every phase, also by a player waiting for the next round. A `chat` message carries `text`:
  after cleaning it has at most `ROOM.CHAT_MAX_CHARS` (120) characters, counted as Unicode code points so a surrogate
  pair is never cut; control characters, default ignorable characters (except U+FE0F after an emoji and U+200D
  between emoji) and U+2800 are removed, white space is made single spaces, and the line is trimmed after cutting.
  Every script a player may write in stays. Nothing left is refused as `badText`. The word filter of names
  (`src/challenge/name-check.ts`) replaces a forbidden word with asterisks, and addresses of web pages and e-mail
  are replaced as well, with labels in any script, IPv4 addresses and ports included; the line is still sent. The
  server sends every line to all players in the room with the sender's short id, the name the room keeps then, a
  `number` that grows by one and the server's time `nowMs`; only players in the room receive it, never a connection
  without `hello` or one that was replaced, removed or banned. One player may send at most `ROOM.CHAT_RATE_LIMIT`
  (5) lines in `ROOM.CHAT_RATE_WINDOW_MS` (10 s); the next is refused as `chatTooFast` and the connection stays
  open. Nothing of the chat goes into the database or a log: a line writes no row, sets no alarm that writes one and
  does not make the room settle with the list, unless the turn that carries it also finds work of the clock (a new
  leader) or renews a room low on rows. The last `ROOM.CHAT_HISTORY` (30) lines live in the object's memory
  only; only a player who was in the room before this `hello` gets them, never somebody new, above all when a
  hidden room is made open. The object loses its memory after about 10 s without an event, so the kept lines usually
  fill only a short gap; the game keeps its own lines on the page. A ban drops the banned player's lines from the
  kept ones. A line counts as activity for the idle end while the sender's connection stays open (see "Server"
  below).
- The leader may turn the chat off and on with `chatOn` (`on`, on by default; `chatOn` is in the state and every
  view). When it is off, a line is refused as `chatOff` and the kept lines in memory are dropped. The leader may
  silence a player by short id (`silence`) and undo it (`unsilence`); the player's lines are refused as `silenced`
  and the silence holds when the player's connection is lost and they come back. The view shows `silenced` on each
  player. The leader may hand the room to another connected player (`handOver`, by short id); a disconnected or
  absent player is refused as `notInRoom`, the leader cannot hand over to themselves (`notSelf`), the list
  follows the leader's name, and the claims of others stay while the one who hands over gets none. `chatOn`,
  `silence`, `unsilence`, `handOver` and `places` are changes of the lobby and
  acts of the leader, like the other leader tools.
- Somebody coming, leaving, being removed, being banned and somebody leading now go as system events, never as
  text: `{ "type": "event", "kind": "joined" | "left" | "removed" | "banned" | "host", "id": "<short id>",
  "name": "<cleaned name>" }`. The game words them in the player's language. A notice carries the cleaned name the
  room keeps and no chat or other text. A player whose connection is lost and comes back causes no event: the view
  shows who is connected.
- A room with no activity for 30 minutes ends, and is deleted.

## Server

| Module | Role |
| --- | --- |
| `src/multiplayer/room-rules.ts` | the limits of a room, its codes, ids and places |
| `src/multiplayer/room-meter.ts` | the pure rules of the meter: a write's cost, the top-up and the hard stop |
| `src/multiplayer/room-protocol.ts` | the messages between the game and the server, and their parsing |
| `src/multiplayer/room.ts` | the room's state and its pure rules: `decide`, `viewFor`, `nextWakeMs` |
| `src/multiplayer/room-leader.ts` | who leads, the leadership clocks, succession and reclaim |
| `src/multiplayer/room-tools.ts` | the leader's chat switch, silence, hand over and places |
| `src/multiplayer/room-chat.ts` | cleaning chat text, the shared forbidden-word filter and addresses, chat decisions |
| `src/multiplayer/room-notices.ts` | the system events of a change: who came, left, was removed, was banned or leads |
| `src/multiplayer/room-round.ts` | who takes part in a round, and its start and end |
| `src/multiplayer/room-computers.ts` | the computer jumpers of a room: who takes the free places, who gives way and when each jumps |
| `src/multiplayer/room-schedule.ts` | the hills a room jumps and how its rounds divide among them |
| `src/multiplayer/room-standings.ts` | places on a finished hill and the cup classification |
| `src/multiplayer/room-observe.ts` | what others may see of a room: who leads, and the view of each player |
| `src/multiplayer/room-shape.ts` | whether a stored value has the shape of a room of this version |
| `src/multiplayer/room-list.ts` | the list's rows, claims, order and pure rules |
| `src/server/room-api.ts` | requests under `/api/rooms`: making, listing, lookup and the WebSocket upgrade |
| `src/server/room-list-types.ts` | the list object as the API and rooms reach it: `settle`, the code claims and the list reads |
| `src/server/room-list-object.ts` | the `RoomList` Durable Object: one meta row with the code claims and listed rows, changed by `settle` only |
| `src/server/room-list-store.ts` | the list's one SQLite meta row, which is also the ready row the list is read from |
| `src/server/room-list-storage.ts` | the only writer of the list object; rooms pay for its writes |
| `src/server/room-list-actions.ts` | what the room asks the list to settle, and the one path of `access` and `newCode` |
| `src/server/room-store.ts` | the room's state as one row of the object's SQLite |
| `src/server/room-storage.ts` | the only writer of the room object: its row, its alarm and its deletion |
| `src/server/room-session.ts` | what one connection may do: hello, hashing, size and message limits, phase and lobby budget |
| `src/server/room-connections.ts` | the decisions about connections that need no host, including which events change the lobby |
| `src/server/room-chat.ts` | the chat's memory only: kept lines, per-player rate and growing number |
| `src/server/room-turn.ts` | one event's turn over a room's state and connections, as plain values |
| `src/server/room-turn-host.ts` | sending view, chat and event messages, closing and alarming for one turn |
| `src/server/allowance-store.ts` | the rules of the one allowance object: grants, day key, HMAC and day end |
| `src/server/worker-entry.ts` | the entry of a request: the daily challenge, then rooms |
| `src/server/worker-objects.ts` | the methods of the challenge's day and of the allowance over their storage |
| `src/server/worker-env.ts` | the bindings the Worker gets from the host |
| `src/server/failure-detail.ts` | what a failure may put in the log |
| `src/server/worker.ts` | the Worker entry, the `MultiplayerRoom` Durable Object for each room and `RoomAllowance` for all rows |
| `src/server/http.ts` | headers, error answers, network grouping, bounded bodies and key hashing shared with the challenge |

### Requests

| Request | Answer |
| --- | --- |
| `POST /api/rooms` with `Authorization: Bearer <key>` | makes a room and answers `{ "code": "<code>", "id": "<list id>" }` |
| `GET /api/rooms` | answers `{ "rooms": [...] }`: the listed rooms |
| `GET /api/rooms/<code>` with `Upgrade: websocket` | joins a hidden or closed room, or an open room, by its code |
| `GET /api/rooms/<list id>` with `Upgrade: websocket` | joins an open room from the list; refused for hidden and closed rooms |

`POST /api/rooms` takes an optional JSON body: `{ "hillId": "<id>", "access": "hidden" | "closed" | "open", "name": "<name>", "places": <2..16>, "computerLevel": <0..5> | null }`; without fields it uses the first hill of the game, `hidden`, no name, 8 places and no computer jumpers. `computerLevel` takes the values of the level in `computers` (5 is a random level); anything else is `badRequest` and makes no room. Only a hill the server can compute (`challengeHill`) is accepted, as in `settings`; an unknown one is refused as `badHill`. Anything but the three access words is refused as `badRequest`. The body is read through the bounded reader shared with the challenge, at most about 1 kB here, and refused as `tooLarge` (413) when it is longer, also when it arrives in pieces without a length.

The list object is changed by one operation only: `settle(want, nowMs)`. `want` says everything the list should know of one room: its id, its code candidates in order of preference, its owner or null, its listed row or null; or that the room is gone. In one synchronous commit it makes the list say exactly that: one active claim of the room with the code in force (the room's own retired claim of it becomes active again, and its other active claim is retired), the owner, and the row replaced or absent; for a room that is gone, no active claim and no row. It is idempotent: when the list already says it, it writes nothing. The answer tells the code in force, or why not: `taken` when no candidate is free, `listFull` when a new row would pass 500 rows, or `ownerBusy` when a key's earlier room still lives (only for a room the list does not know yet). A refusal writes nothing. The calls of one room come one at a time, so the last one holds, whatever its revision. A row that would be dropped at once, because nobody has joined its room in time, counts as no row. The time of a row is the one the room stored (`listedReportedAtMs`), so a renewal is a difference and a repeat writes no row. The room's state is the truth; the list follows it and nothing else repairs the list.

A room object keeps in memory only what it last settled successfully, unknown after a start. After every turn except one of only chat, and on the first event or alarm after a start, when that differs from what the stored state wants, it calls `settle` with the state read just before the call, one call at a time. So each wake from hibernation costs one call to the list object, for a hidden room too; it writes nothing when the list is right, but counts among the account's requests of the day. A failure leaves it unknown, so the next event or alarm tries again, through a new stub each time; there are no pending flags, retries or report marks. When a write to the list is caused by a change of the room, the one meta row it will write is charged to the room's meter in the same room write that stores the change, unless the room has no rows for it while keeping its deletion reserve: then the report waits, its stored last reported revision shows it is not yet sent, and it is paid on a later writing turn with rows. A room whose row was never reported this way does not settle that row. Rows are settled through `ctx.waitUntil`, outside the turn, so a report does not hold back the next message; a failed settlement is logged and leaves the list to the next event or alarm.

The API draws a random id and candidate codes and calls `create` on the room object. The room first stores itself with its idle alarm, then settles; so a claim never exists without a room whose alarm releases it. If a later candidate was chosen, the state is stored with it before the answer. A refused or failed claim ends and deletes the room, and the API answers as now (`listFull`, `inRoom`, `failed`). Before a code is drawn the API takes a grant of `ROOM.MAKE_ROOM_ROWS` (12) rows for the network from the allowance; it covers making the room (4), the list's claim of its code and first row (3), a later candidate's row (1), and its later deletion including the list's removal (4). Nobody can join before the claim, since only the maker's answer tells the id or the code; a join by a guessed id is refused, and the request runs under `ctx.waitUntil` in the entry. An object that already holds a room refuses.

A key's earlier room is asked through `endIfEmpty`: the room decides and settles what follows, even when it holds no state any more. When the maker is not there and others are, the room clears the owner of its claim; when only the maker or nobody is connected, it ends; the API itself never writes to the list.

A join looks the code or list id up in the list object, then hands the WebSocket upgrade to the room object. A code names its room, also a retired code of a living room, so that a player of the room can return after the leader changed the code; a list id names no open room, or a code names no living room: `notFound`. The room object checks that a list id names an open room in `fetch` before accepting and again after every await, and keeps in the connection's session the code or list id it came by: a newcomer's `hello` on that connection is refused as `notFound` once the room is no longer open or its code has changed, and a newcomer by an older code is refused as `notFound` too, while a player already in the room gets one view with the code of today and a close as `renew`, so the game joins again by that code. An old code thus never writes a row, and the join that pays is always one by the code of today. A retired code admits nobody new at `hello`; a removed or banned player stays out. A request for a retired code, before its connection has said `hello`, takes no top-up and writes no row in `fetch`; at most `ROOM.MAX_OLD_CODE_SOCKETS` (2) such connections wait at once, beside the room's `places` connections without `hello`, so they never keep out those who know the code of today. They set no alarm, because an alarm costs the room rows: the next request to join closes every connection past its hello deadline as `noHello`, and so does an alarm that rings anyway. The network's join limit bounds how often a network can open one. Its holder learns only that the room still lives. A request that reaches a room object with no living room settles it gone in the list, so a dead row goes at the first try to join. A join by the room's current code takes a top-up only in `fetch`, before the socket is accepted, from the network that joins. When the room has at least `ROOM.LOW_ROWS` (170) left of today's grant, a join takes nothing; otherwise, or when its grant is of an earlier day, it takes `ROOM.TOP_UP_ROWS` (300). State, meter and sockets are read again after every `await` in `fetch` (the network hash and the grant), and the checks (ended, open by list id, sockets) are made on what was read last, so two joins at once cannot lose a top-up or overwrite another's change. A join that is refused as `dayFull` leaves a room where others are playing as it was. `GET /api/rooms` has the network's own limit of requests (`LIST_LIMIT` in `deploy/wrangler.jsonc`). A leader's `access` and `newCode` messages together are limited to 5 in 10 minutes, kept in the room's state and checked before the list is asked; over it the room answers `tooOften` and stays. They have one path: the first synchronous stage checks the connection's message and lobby budget, commits the whole cost of the list work, including a possible reversal, to the room's meter, settles the proposed state, and then runs the turn on fresh state. The proposal's `newCode` candidates are five random codes and the old code as fall-back. When the turn did not take the proposal, or the answer was lost, the room settles its stored state again at once by the same rule; there is no undo of its own. Without rows for it, the change is refused as `failed` and the list is not asked.

The upgrade is refused when `Origin` is missing or is not the origin of the request's own URL. Errors are words from `CHALLENGE_ERRORS` (`src/challenge/protocol.ts`) with their HTTP status, and no answer is ever cached. The security headers are the same as those of the daily challenge.

The end of a room has one order: store `ended` in the room's row, broadcast and close all sockets, settle `gone` in the list, delete the room's storage, then return the unspent rows of today's grant. From the first step on, no event writes a row except the counted retry of the alarm; a message on a closing socket does nothing. A failure of the list or of the deletion is tried again by the alarm as before, never by a message. The stored `ended` row is paid from the deletion reserve, not added to the meter's spent rows; with the list removal and the storage deletion it accounts for `ROOM.DELETE_ROWS` (4), and the return of unspent rows counts from the state read at the deletion.

The list object reads its list from its memory or its one meta row, never by scanning a row per room. A listed room renews its row on a writing turn coming `ROOM.LIST_REPORT_AFTER_MS` (20 minutes) or more after its last report; a living room has an event at least every `ROOM.IDLE_ROOM_MS` (30 minutes), so 20 + 30 < 60 and a listed row is renewed in time. A row not reported for `ROOM.LIST_EXPIRE_MS` (60 minutes) is dropped when the list is read, so a lost removal cannot leave a dead room there for good. The last reported revision and time are in the room's stored state, so a room that hibernates still renews its row after waking. The list object has no meter and no allowance of its own: whoever causes a write of the list pays for it from the room's own meter, when its change is stored, and a room without rows for a report does not report, keeping enough for its removal.

### Limits

Limit bindings of the host apply to a network: an IPv4 address, or an IPv6 `/64` (`deploy/wrangler.jsonc`), counted approximately and in each location of the host.

- Making a room: 2 a minute.
- Joining one: 30 a minute, including a refused attempt and a code that names no room. A network that tries codes all day long makes 43,200 attempts; against 100 rooms living all day, with 244,140,625 codes, the chance to hit one is `43200 * 100 / 244140625`, about 1.8% (1 in 57). Rooms end after 30 minutes without activity, so keeping 100 of them alive all day takes many creations, which have their own limit.
- Asking for the list: 30 a minute.
- Changing the lobby from one connection: 30 changes in a minute, counting `ready`, `settings`, `start`, `rematch`, `access`, `newCode`, `remove`, `ban`, `unban`, `chatOn`, `silence`, `unsilence`, `handOver`, `places` and `computers`; the next change closes the connection with `renew`.
- Chat from one player: `ROOM.CHAT_RATE_LIMIT` (5) lines in `ROOM.CHAT_RATE_WINDOW_MS` (10 s); the next is refused as
  `chatTooFast` without closing the connection. It is kept in the room object's memory only, so a restart forgets
  it; the connection's own 20 messages in 10 s limit still bounds what one connection can send meanwhile. A chat
  line goes to at most 16 players, the room's places. At the limits a room causes at most 16 × 5 × 6 = 480 chat
  lines a minute, each to at most 16 players, so at most 7,680 chat messages a minute. Counting every client
  message, 16 players × 20 messages per 10 s × 6 = 1,920 messages a minute can each cause at most one view and one
  event or chat line to each of the 16 players (61,440), plus one answer to the sender and at most 30 kept lines to
  a returning player: fewer than 65,000 messages a minute, and the lobby change limit cuts state changes to 30 a minute
  per connection.
- `access` and `newCode` together: 5 in 10 minutes for the room, kept in its state; the next is refused as `tooOften` without closing.
- Rows of all rooms and the list: one object, `RoomAllowance`, reached by the fixed name `ROOM_ALLOWANCE_NAME` in `src/server/allowance-store.ts`. For the current UTC day it grants rows to each network: at most `ROOM.MAX_NETWORK_ROWS_PER_DAY` (10,000) for one network and at most `ROOM.MAX_ROWS_PER_DAY` (32,000) for all networks together. The day's total is kept in the day's row and checked first; a refusal by the total reads that row and no other. A grant reads the same rows whatever the number of networks; a test compares 1 with 5,000. The rows the allowance itself writes for a grant are part of the total, so the total covers them. Outside it are: the deletion of the day's rows once it is over, one for each network, at most about 2,700 because every grant takes at least 12 of the 32,000; the alarm of a room that has no rows left and still cannot be deleted, about four a day; and the deletion of a room whose row cannot be read, with its alarms when that fails. They fit in the host's daily limit of 100,000 together with a day in which strangers use up the limits of both: the rooms' 32,000 and the deletion of their day's rows, and the daily challenge's 7,000 attempts of at most 7 rows each and 2 more on the next day when an attempt goes without a jump, summed by a test. A grant that would pass either limit writes nothing and is refused as `dayFull` (503), told apart from `tooMany` (429). A failure of the allowance object is answered as `failed` (500); nobody gets in for free. A grant that carries an earlier day than the stored day counts in the stored day and never wipes a newer one. A room that ends gives the unspent rows of today's grant back to the day's total after it has deleted everything, in one call that writes one row; below `ROOM.RETURN_MIN_ROWS` (20) it is not worth it. The return does not change any network's own count, the total never goes below what was really written, and a return for an earlier day is ignored.
- For the allowance an IPv6 address counts under its first 48 bits; the rate limits stay on `/64`. A grant writes its day row and the network's row and has no secondary index. The allowance stores each network only as an HMAC-SHA-256 of it under a random key the object makes for the day and keeps beside the rows. When the day is over, key and rows are deleted by an alarm set once a day just after the UTC day's end, and also by the first grant of a new day if the alarm has not run; no address or hash outlives its day. A deletion that keeps failing is tried again after 1 minute, then twice as late each time, at most once in 6 hours; the failure is thrown so the host retries it. Hashing is asynchronous and done before the day's counts are read; from that read to the write there is no await, so two grants at once cannot both pass on the last free rows.
- Meter of a room: the room's single stored row keeps the rows granted, the rows spent and the UTC day of the grant. State and meter are written together as one row. Every write of the room's object goes through `src/server/room-storage.ts`, which adds to the meter: writing the row and `setAlarm`, while deletion uses the reserve kept back. The meter survives hibernation. An event that only sets an alarm writes the row too, and both count. The list object has no meter: every write of the list goes through `src/server/room-list-storage.ts` and writes its one meta row. The room's meter counts the list's claim of its code and first row (`ROOM.LIST_CLAIM_ROWS`, 3: its table and meta row), each report or renewal (`ROOM.LIST_REPORT_ROWS`, 1), each change of code or owner (`ROOM.LIST_CODE_ROWS`, 1) and the making hidden or listing of the room (`ROOM.LIST_ACCESS_ROWS`, 1); one settlement writes one meta row, so a change that alters claim and row together is counted once. An `access` or `newCode` change pays its list work and a possible reversal (two rows) before the list is asked; the turn after it charges none of that again. A row past its time costs no write of its own: it goes with the next change of the list. Uncounted by the meter are the rows paid from the deletion reserve: storing `ended`, the one meta row of the settlement `gone` and the storage deletion; also an alarm set when a room has no rows left to count a failed deletion, and the release and deletion of a room whose row cannot be read. They are recorded here as the uncounted writes.
- Bounds measured by tests with 16 players: a 16-player contest and rematch writes 92 rows in a room (22 to make it and join the players, 34 more for the two rounds and 36 for the rematch), and a round at its worst with 16 players wrote 36 rows in the measured case; `ROOM.ROUND_WORST_ROWS` is 120, `ROOM.LOW_ROWS` 170 and `ROOM.TOP_UP_ROWS` 300. A listed room with 8 players and one rematch from making to ending wrote 54 room rows, 16 list rows and 10 allowance rows (80 in all), and the day's allowance total grew by the same 80; it took 9 client HTTP requests (one make and eight joins). When each room is made, joined, played by eight and ended, with the unspent rows returned, 400 such rooms fit in the 32,000 rows of a day (a test holds at least 400). A test also keeps the allowance, list and rooms under 16,000 rows on one UTC day when nobody jumps, and property tests sum the real writes of the room, the list and the allowance and hold them under the day's 32,000, with a room writing no more rows than it was granted across random histories with changes of access and code, bans, restarts and a leader's socket replaced while a list call is held; after every step the list rows and the room's rows are at most what its meter has spent plus its deletion reserve, setting any of the report, code, access or claim charges to 0 breaks it, and after list calls that fail before the write or lose their answer after it, once the faults stop and one more event or alarm comes, the list says exactly what the room's state says, with nothing left of ended rooms and their alarms.
- A series on all 23 built-in hills (46 rounds) in a listed room, with every hill scored, runs to its end for 2, 8 and
  16 players, also across midnight. It writes 831, 1,116 and 1,495 room rows and takes 1,212, 1,512 and 1,812 granted
  rows; with the list and the allowance the day's total grows by 1,227, 1,529 and 1,831. So 26, 20 and 17 such series
  fit the 32,000 rows of a day, and 8, 6 and 5 fit the 10,000 of one network when that network takes every grant. A
  test runs these series and holds that at least one fits; the counts are those of its run. The longest series, those
  hills doubled (92 rounds, about three and a half hours), runs to its end for 2 and 16 players. Measured within one
  day, it writes 1,652 and 2,966 room rows and takes 2,112 and 3,312 granted rows; the day's total grows by 1,745 and
  3,089, unused granted rows given back. So 18 and 10 such series fit the 32,000 rows of a day, and 4 and 3 the 10,000
  of one network.
- A computer jump is a turn of its own on the room's alarm, so it costs rows. A series of two players and 14 computer
  jumpers on 1, 5 and 23 hills writes 88, 410 and 1,853 room rows and takes 312, 612 and 2,112 granted rows; on all 23
  hills that is more than a series of 16 players, and 4 such series fit the 10,000 rows of one network. A round at its
  worst with 8 players wrote 29 rows, and 41 with 8 computer jumpers beside them. Tests run these series and rounds,
  and hold a round under `ROOM.ROUND_WORST_ROWS`.
- The most they may write is what was granted, and after midnight the rounds that are still played on the grants of the day before. A deletion keeps back `ROOM.DELETE_ROWS` (4) rows: one to store the ended room, two to delete the room and one for the list's `gone` settlement (which also retires its code and removes its listed row in the one meta row). A settlement or deletion that fails leaves the room's alarm and is tried again like a deletion that failed; only after the `gone` settlement does the room delete itself, and rows returned to the day are counted from the state read at the deletion. The ended row, the `gone` meta row and the storage deletion are paid from this reserve and not added to the meter's spent rows; an alarm that cannot be counted waits six hours.
- What stays possible: a few networks together can spend the day's 32,000 room rows on rooms of their own, so no new room or connection is granted until the next UTC day, but the rest of the host's limit stays for the daily challenge, and the two together stay under it. The number of requests a day is a limit of the whole account that these rules do not protect.

### Messages

A connection sends JSON text. The first message must be `hello` within 10 seconds of connecting. A room holds at most `ROOM.MAX_SOCKETS` (32) open sockets at once, twice its most players and without the few that wait by an old code, and at most its places of them that have not said `hello`; eight connections at once into a new default room are all accepted and a ninth without `hello` is refused with `tooMany`. Sockets that are closing are counted apart, with a larger limit of `ROOM.MAX_CLOSING_SOCKETS` (64), so clients that never answer a close cannot lock the room or grow without end.

| Message | Fields | Meaning |
| --- | --- | --- |
| `hello` | `key`, `name`, `revision`, `protocol` | joins the room; `key` is the player's key, hashed at once |
| `ready` | `ready` | the player is ready in the lobby or after the end |
| `settings` | `hillIds`, `doubleCup` | the leader chooses the hills, and whether the series is doubled, in the lobby |
| `start` | none | the leader starts a round, or the next one |
| `phase` | `phase`, `round` | the player's phase in the round: `gate` then `flying` |
| `jump` | `round`, `inputs` | the input of the player's jump, as the daily challenge encodes it |
| `rematch` | none | the leader starts over in the lobby after the last round |
| `leave` | none | the player leaves the room |
| `access` | `access` | the leader changes the room to `hidden`, `closed` or `open` |
| `newCode` | none | the leader asks for a new code; the old one stops admitting anybody new at once |
| `remove` | `id` | the leader removes the player with this short id |
| `ban` | `id`, optional `network` | the leader bans the player; `network: false` keeps their network out of it |
| `unban` | `id` | the leader lifts the ban with this short id |
| `chat` | `text` | a chat line; cleaned and filtered as above, in every phase |
| `chatOn` | `on` | the leader turns chat on or off |
| `silence` | `id` | the leader silences the player with this short id |
| `unsilence` | `id` | the leader lifts the silence |
| `handOver` | `id` | the leader gives the lead to this connected player |
| `places` | `places` | the leader changes the room's places in the lobby, from 2 to 16 and not below the players in it |
| `computers` | `level` | the leader puts computer jumpers of this level in the free places (0 to 4, or 5 for random), or none (`null`), in the lobby |

The server answers with JSON text:

| Message | Fields | Meaning |
| --- | --- | --- |
| `room` | `view` | the whole room as this player sees it |
| `refused` | `reason` | why the last message did nothing; a word from `ROOM_REFUSALS` |
| `chat` | `id`, `name`, `number`, `nowMs`, `text` | a chat line: sender's short id and cleaned name, line's number, server's time and filtered text |
| `event` | `kind`, `id`, `name` | a system line: `joined`, `left`, `removed`, `banned` or `host`, with the short id and cleaned name |

A view carries no key, no hash of a key and no other player's input. It shows the room's code, access, name, places,
whether chat is on (`chatOn`), list id when listed, phase, round, the chosen hills (`hillIds`, `doubleCup`), the
hill of the current or just finished round (`hillId`; in the lobby the first one), leader, when the leader's loss ends
and the next automatic round starts, the banned names for the leader, the running round's seed and times, the server's
time, and for each player the short id, name, number among players of the same name, host, ready, connected and
silenced flags, the first round they take part in, phase, the scores, total points and place of that hill, the cup
points (`cupPoints`), the cup place (`cupPlace`, null until the player has a place on a finished hill), the cup points
of the last finished hill (`lastCupPoints`) and whether this row is the asker's own. It also carries the level of
the computer jumpers (`computerLevel`) and for each computer jumper of the series (`computers`, empty in the lobby)
the number of the person in `ROOM_RIVALS`, from which the game takes name and flag, and the same scores, total
points, place and cup values as a player's. The jumps of earlier hills are
not sent. A `jump` or `phase` message of a round on an earlier hill is refused as `wrongRound`; a repeated `jump`
whose answer was lost is accepted again without a change while its hill is the current one. The room also refuses `tooOften` after five `access` and `newCode` messages in ten minutes, and `notFound` to a
newcomer's `hello` on a list-id connection once the room is no longer open, or on a connection by an older code. A chat line is refused with `badText`
when cleaning leaves nothing, `chatOff` when chat is off, `silenced` from a silenced player and `chatTooFast` after
five lines in ten seconds; `places` is refused with `badPlaces` for a number outside 2..16 or below the players in
the room, and `handOver` to a disconnected player with `notInRoom`.

The game sends the text `ping` every 10 seconds; the host's automatic WebSocket response answers `pong` without
waking the object. A connection whose last ping is older than 25 seconds when the room checks during a round counts
as lost. In a round lost connections are looked for at most once in `ROOM.LOSS_CHECK_MS` (12 seconds), whatever the
pings do; the round's deadline, a `hello` deadline and a held player's time still ring on time, and a silent loss
never holds a round longer than 40 seconds after the last ping. The alarm wakes at the room's next time from
`nextWakeMs`, at the earliest hello deadline, at the next loss check, at the leader's takeover or pass, at the
automatic next round, at the next computer jumper's jump and at the end of a lost player's 15 seconds. There is no renewal alarm; it is moved only when
it has to ring earlier, and when it rings too early it sets itself for the next time. A round the alarm would start
passes the same checks as `start` (`coversRound`, and the day of the grant); when they do not pass no round starts,
the leader's connection is closed with `renew` as for `start`, and the next round starts by itself again 60 seconds
after somebody leads.

When little is left, under `ROOM.LOW_ROWS` or because the grant is of an earlier day, and no round is played, the
connection whose message was just handled is closed with 4010 (`renew`) after the message was handled and
answered; it joins again and tops the room up. When an alarm ends a round of a room with computer jumpers, one
player's connection is renewed in the same way, since no message ended it. So it is when the last awaited player ends
a round by leaving, since their own connection is closed by then. A round starts only when what is left
covers a whole round at its worst (`ROOM.ROUND_WORST_ROWS` plus `ROOM.DELETE_ROWS`); otherwise the leader gets 4010
first and the round does not start. A grant of an earlier day covers only finishing the round being played and the deletion; outside a round
only the end of a connection and a `leave` are written from it, a join tops up first, and an alarm that rings may end what is due. When what is
left would not cover the next write and the deletion, the hard stop ends the room: players get the usual end and
the data go. Players who play fairly never meet it; a test of an 16-player contest and rematch shows so. A deletion
that keeps failing is tried again after 1 minute, then twice as late each time, at most once in 6 hours. A room with no rows
left to count that in waits the 6 hours at once; the meter counts neither this alarm nor
the deletion of a row that cannot be read.

A connection's `phase` in a round lives in its WebSocket attachment; a `phase` message writes no row. A message
over 17,000 bytes (the size of a jump plus the JSON around it) closes the connection, and so does more than 20
messages in 10 seconds. Chat is the exception among messages that change nothing stored: it writes no row, sets no
alarm that writes one and causes no call to the list, unless its turn also finds work of the clock or renews a room
low on rows. Its lines, their numbers and each player's rate live
only in the room object's memory (`src/server/room-chat.ts`); a player who was in the room before this `hello` gets
the last 30 lines kept there, in any phase, never a newcomer, and loses nothing but that history when the object
restarts. The object loses its memory after about 10 s without an event, so the kept lines usually fill only a short
gap; the game keeps its own lines on the page. After a restart the numbers begin at 1 again, so a line is known by
its number and time together. The time of the last chat line of a connection is kept in that connection's
attachment (`chatAtMs`, null before the first line), not in the room's row; the alarm and the idle check read the
latest over the connections whose end was not handled yet, one closed with `renew` included, so a room stays alive
after the object lost its memory. When the alarm rings it compares its time with that latest chat time, wakes again at that time
plus `ROOM.IDLE_ROOM_MS` instead of ending, and without one falls back to the stored `lastActivityMs`. The end of
the sender's connection stores that time with the disconnect it writes anyway, at most a minute too old, and a
connection that replaces another takes the time over. Chat off drops the kept lines and a ban drops the banned player's lines. A second connection of the same player replaces the first, which is closed with a code of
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
all other calls out of the room object. The row holds the random id, code, access, name, places, whether chat is on
and the silenced player hashes (at most `ROOM.MAX_SILENCED`, 256, oldest forgotten), and creation time,
phase, chosen hills and whether the series is doubled, the level of the computer jumpers, leader, when the leader's loss or takeover counts from, the former leaders' five-minute claims, the
last leader act and the next automatic round, the round and seed, the last activity time, the next alarm and loss
check, failed deletion attempts, the last listed revision, the revision and time last reported, the owner while
the maker is still a player, the times of the latest `access` and `newCode` messages in their window, a random
network key, and for each player: the SHA-256 hash of the player's key as their id, a short id made by the room, name, connection and ready
state (and when they became ready), join time, birth in the room for their network, the first round they take part
in, the keyed hash of the network they came from, the place on each finished hill (null where they made no jump),
and the input and result of each jump on the hill being jumped, none of an earlier hill. For each computer jumper it
holds the number of the person, the talents and form, the results on that hill and the places on finished hills. The input is kept so that the
same jump sent again gives the same answer and so that the room can check a repeated jump; it is never sent in a
view. The banned entries keep the short id, name, player hash, keyed network hash (or null) and time; the seen hashes
keep the keys that were in the room so a network ban does not shut them out, both bounded.

The list object has one meta row, which is also the ready row the list is read from; it holds the code claims and
the listed rooms. There is no separate `listed_room` table. A listed room row holds the list id, access, name,
leader's name, current hill, number of competitions, players connected and present, places, state, creation and
update times and revision; a row stored without the number of competitions reads as one. A code
claim holds the code, the room's id, the hash of the key that made the room while it is active and null once the
maker has left or the code retires, and a retirement time while it is out of use. At most 10 retired claims of one room and 5,000 retired claims together are
kept, the oldest dropped first; with the most listed rooms too, the meta row stays about 953 kB, far under the
2 MB limit. Claims, owners and rows are changed together synchronously in that one row by `settle`; a retired code
stays out of use until its day passes or it is dropped as the oldest over those limits, and while its room lives it
still names that room for a player coming back by it. Reading the list writes
nothing: rows and claims past their time are only passed over, and go with the next change of the list. A row that
cannot be read is replaced by the next write, not a failure of every settle.

The player's key is hashed as soon as the `hello` arrives; the key itself is never stored and never logged. A
message handler that fails is caught and logged without the message's content; the stored state is not rolled
back. No chat text, line, number, rate or history is stored in the row or in a log: the chat lives only in the
object's memory, and only the time of a connection's last line is in its attachment; a logged failure carries only
the error's name and stack places. A failed `send` ends only that connection, the others still get their message, and the state stays. The
player's network address is used only for the rate limits, the allowance grant and a keyed HMAC for a room's network
ban: it is never stored with the room, never put in a socket tag and never logged; the room keeps only the keyed
hash under its own random key, which goes with the room. The allowance keeps each network only as an HMAC under its
day's key.

A row that cannot be read, or has another schema version, is deleted and its room is gone; joining its code no
longer finds a living room, and its listed row and claim are settled gone at that first try to join or by the room's
alarm, or dropped when its time runs out. There is no archive: when a room ends after 30 minutes without activity,
on the hard stop, because its last player left, or because its state is ended, a promise in memory marks it as
ending, the ended state is stored before the first await, and a second end awaits the same promise; when the
deletion fails that promise is cleared. Every socket is closed, its list row and code claim are settled gone, the
object deletes all its storage and the room is gone. If the settlement or the deletion fails, the failure is
recorded in the meter and a retry alarm is set to try again after 1 minute, then twice as late each time, at most
once in 6 hours; if the room has no rows left to record it, the alarm waits 6 hours uncounted; the alarm handler
rethrows the error so the host retries it too. Only after the deletion are the unspent rows of today's grant
returned, from the state read at the deletion. A listed row whose room vanished without a report is dropped by the
list when its time runs out; one nobody joined after 2 minutes.

## Checking it

The unit tests run the rules, the SQLite store, the connection session, the allowance, the list object and the API
in Node (`pnpm test`). They include seeded property tests of random histories (joins, messages, pings, losses,
access and code changes, places, hand over, chat lines, bans, clock jumps over midnight, restarts, failing
deletions and a leader's socket replaced while a list call is held) that sum the real writes of rooms, list and
allowance under the day's 32,000 and check at
every step that no room writes more rows than it was granted and none more than its meter spent plus its deletion
reserve, long runs of pings and rounds across a day, and a day
at the allowance's limit around midnight. The fake host counts rows read and written and rings alarms as time goes
on. The host's own runtime is exercised by `node scripts/check-room-server.mjs`, after `pnpm build` and the
installation in `deploy/`. It makes a room of each kind, finds the open and closed ones in the list and not the
hidden one, checks that no answer holds the code of the closed one, joins the open one from the list and the closed
one with its code, removes a player who then returns, bans one who then cannot, sends chat lines and leader tools (chat off and on,
silence, hand over, places) and sees their system events, sees the row disappear when the room
ends, and then plays two rounds with `pilotJump` comparing every score with the game's own, drops one client in
round 1 and lets it come back, lets the leader leave in round 2 and checks that a foreign `Origin`, an unknown code,
an unknown hill and a jump sent too soon are refused. It also checks a refused `hello` on a second connection after
which the first still works, two `hello` messages and a `settings` sent at once, a client joining with a forged
`x-telemark-network`, eight connections opened at once into a new room, a `leave` sent just before a close after
which the others see the player gone, and a leader leaving after which another starts. CI runs it beside
`scripts/check-challenge-server.mjs`.
