# Security policy

## Supported versions

Every merge into `master` that changes the game is published at <https://telemark.visvaya.workers.dev> with a
version number and a GitHub release. Only the latest published version is supported.

## Reporting a vulnerability

Report it privately through GitHub: open the repository's **Security** tab and choose **Report a vulnerability**.
Do not open a public issue for it. Include what you found, how to reproduce it and which commit you tested.

This is a spare-time project, so replies come as time allows. Fixes are merged into the default branch and
published as a new version, and the report is credited unless you ask otherwise.

## Scope

The game runs in the browser and has no accounts. Beside the static site there is one small server, for the daily
challenge (`docs/daily-challenge.md`). The game fetches its own files and, from time to time, the record of the latest
release; on the published address it also loads Cloudflare's visit counter unless the player turns it off (README,
"Privacy"). It talks to nothing else.
Files of the original game picked by the player are read and stored locally (IndexedDB) and are never uploaded.

In scope:

- parsing of player-supplied files (`Dsj.exe`, `Dsj.dat`, `.rpl`) in `src/original` and `src/sim`;
- the server of the daily challenge in `src/server` and `src/challenge`: results that the input does not give, attempts
  beyond the limit, and access to another player's data;
- the reverse-engineering tools in `tools/`, when run on untrusted files;
- the build, the CI workflows and the dependencies;
- the published site itself: its response headers and content security policy, the service worker and the
  offline cache (`deploy/`, `public/_headers`, `scripts/`).

Out of scope: the original game itself and anything that requires the player to modify their own local saves.
