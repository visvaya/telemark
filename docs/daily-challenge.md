# Daily challenge

One hill and one set of conditions a day, the same for everybody, and a table of the best jumps. This document
describes the rules, the server that keeps them, the data it holds and the side of the game. The server is part of the
game's own release.

## Rules

The numbers are in `src/challenge/challenge-rules.ts`.

- A day runs from midnight to midnight UTC. Its hill comes from the list of the game's own hills, a different one
  each day, and its wind from a seed drawn on the server when the first attempt of the day starts.
- A player has three attempts, and the best one goes to the table. Players equal on points share a place.
- A name is only a label: two players may have the same one. The table then shows a tag with each of them, the first
  three characters of the hash of the player's key, which stays the same from day to day. Names that differ only in
  the case of their letters count as the same.
- The table shows a player under the last name given, with a jump or with a change of the name on its own. A past day
  keeps the name it had.
- An attempt counts from the first frame past the edge of the takeoff (14 ms). A jump left on the gate or on the inrun
  costs nothing. A jump that ends counts wherever it ends.
- Waiting on the gate changes nothing: the simulation stands still until the start, so nobody gets another wind by
  waiting.
- The jumps of a day can be watched only after it has ended, because in the same conditions a replay is an answer key.

## How a jump is checked

The game sends no result. It sends what the player pressed in each frame, and the server computes the jump from it
with the same code (`src/sim`), which gives the same result in every engine. What the server accepts:

- an attempt it has started itself, for the player who asks, at most 15 minutes ago;
- input that the game could have produced: nothing before the gate opens, then the start at once, and a jump that ends, with nothing
  after its score;
- a jump sent no sooner than it lasts.

A request sent again, as after a lost connection, changes nothing: the same start gives the same conditions and the
same jump the same answer. A player has one open attempt, so a start repeated after a newer one takes the newer one's
place. An attempt left before the takeoff can be used again for five minutes without asking the server; asked later, the
server starts it anew.

`CHALLENGE_REVISION` names the version of the jumps. The server takes no attempt from a game with another one, whose
result would differ from what the player saw. `challenge-revision.test.ts` fails when the jumps change and the
revision does not.

The check proves that the input gives the result. It does not prove that a person pressed the keys, or that the
player did not practise in the same conditions on their own.

## Server

| Module | Role |
| --- | --- |
| `src/challenge` | the rules, the day and its hill, the check of a jump and the messages; shared by the game and the server |
| `src/server/day-store.ts` | one day over its own database: attempts, results, replays |
| `src/server/day-table.ts` | the table of a day: each player's best jump, and the top kept ready to read |
| `src/server/challenge-api.ts` | requests and answers under `/api/challenge/` |
| `src/server/worker.ts` | the entry the host calls; each day is a Durable Object with a SQLite database |

| Request | Answer |
| --- | --- |
| `GET today`, `GET <day>` | the hill, the end of the day, the first day to look at and the table; with a key also the player's own row and attempts left |
| `GET <day>/replay/<id>` | the conditions and the input of a jump, once the day is over |
| `POST attempt` | starts an attempt and gives its conditions |
| `POST use` | the jumper has left the edge: the attempt counts |
| `POST jump` | the input of a jump; the answer is its result and the place |
| `POST name` | changes the player's name in the table of today |
| `POST forget` | deletes the player's jumps and name of the given day |

A jump or a change of the name is refused with a vulgar or hateful word in the name (`src/challenge/name-check.ts`, the
words in `blocked-words.ts`). The game asks for another name before it asks the server. The filter stops the plain cases
and nobody reads the names, so the list is short and leaves out words that are also real names.

An error is a word from `CHALLENGE_ERRORS` (`src/challenge/protocol.ts`) with its HTTP status. Answers are never
cached. A network (an IPv4 address or an IPv6 /64) may ask 60 times a minute, 4 of them to start an attempt or change a
name, a message has a size limit, and a day takes 7000 attempts. At that rate one network starts at most 5760 of them.
The host counts approximately and in each of its locations, so this is no guarantee, and two networks, such as the IPv4
and the IPv6 one of a home, can fill a day. Then nobody new can start until midnight UTC.

A day's table is kept ready in one row, so that a look at it reads a few rows however many have jumped. The host's free
plan answers a limited number of requests a day; a flood of them can stop the challenge until midnight UTC, while the
rest of the game, which is static files, still loads.

## In the game

"Wyzwanie dnia" in the main menu shows the hill of the day, the name in the table, the jump, the table of today and of
past days with their replays, what the server keeps and its removal. Buttons go to the first day, a day back or on and
to today, and a calendar to any day between. The first day is the one the challenge began on (`CHALLENGE.FIRST_DAY`)
or, later, the oldest one kept; the server names it with every table.
A past day says that it is over. The calendar with its buttons and the table fold from their headings; the calendar
stands below the table and starts folded. It also shows the days of a month before the first one, which cannot be
chosen. A button that changes the name comes up once the name typed differs from the player's in the table. The
single-file page does not offer the challenge, as it has no server.

The jump is the competition jump without a restart or another hill. While the gate waits, the simulation takes no step
and nothing is recorded; the snow and the light of the start keep moving. A jumper still on the gate 13 minutes after
the attempt was asked for stays there, as the server would refuse the jump: the game goes back to the challenge's
screen and says that no attempt is used. A finished jump also counts for the hill record on the device, under the name
it has in the table.

| Module | Role |
| --- | --- |
| `src/challenge/challenge-client.ts` | one function for each request; an answer is parsed, and none within 10 s counts as no network |
| `src/challenge/attempt.ts` | which attempt a press takes: one left before the edge is used again for 5 minutes, an id without an answer is sent again, and the time until which a jumper may leave the gate |
| `src/challenge/sending.ts` | what becomes of a finished jump and how often a used attempt is told |
| `src/storage/challenge-save.ts` | what the device keeps |
| `src/ui/challenge-run.ts`, `src/ui/use-challenge.ts`, `src/ui/challenge-screen.tsx`, `src/ui/challenge-calendar.tsx` | the run of the jump, the requests of the screen, the screen and the ways between its days |

A finished jump is kept on the device before it is sent. Without a network, after too many requests or after a failure
of the server it stays there and is sent again when the game starts, when the screen opens, before the next attempt
and when the browser is back online; any other refusal drops it and the screen says why. The service worker of the
game lets the requests under `/api/challenge/` go to the network.

The device keeps the key, made at the first start of an attempt, the name, the days for which an attempt was asked,
which are what a deletion asks the server for, and the jump that waits. They are stored under a key of their own,
`telemark.challenge`: a release without the challenge writes the whole save and would drop them.

## Data

There are no accounts. The game makes a random key on the device, and whoever holds it is the player. The database of
a day keeps, for each attempt: the SHA-256 hash of the key, a random identifier of the attempt, the time it was started,
the input of the jump, and its result. For each player's best jump, the one in the table, it also keeps the name the
player gave and the time the jump was sent. The address of the player serves
the limit of requests and is not stored with the attempts.

A day is deleted with everything in it 30 days after its end. `forget` deletes a player's data sooner; while the day
lasts, the number of attempts used stays with the hash, so that deleting does not give new ones. Once the last jump
of the day can no longer be sent, every attempt without a jump is deleted, and with it that number.

## Checking it

The unit tests run the server over SQLite in Node. `node scripts/check-challenge-server.mjs`, after `pnpm build` and
the installation in `deploy/`, runs the built server in the host's own runtime on this machine, plays one attempt and
compares the result with the game's. CI does the same for a pull request that changes the server or anything it is
built from.
