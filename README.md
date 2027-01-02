# Telemark

A ski jumping game for the browser. Its jump physics is a faithful port of Deluxe Ski Jump 2 (v2.10P, DOS, 2001),
reconstructed from an analysis of the original executable and checked against the original game frame by frame.
Graphics, interface and sound are new, made in the style of the original.

![A jumper in flight over the built-in practice hill at dusk, in snowfall](docs/readme-screenshot.png)

Telemark is a working title.

## Status

As of 2027-01-01: in active development. All screens have a new look in the spirit of the original. The daily
challenge is the first online part of the game, and players can also jump together in multiplayer rooms.

- The interface is in Polish, English, German, Norwegian, Slovene, Finnish, French, Japanese, Czech and Slovak,
  after the browser's language or as chosen in Settings or with the globe and language code at the top of the main
  menu. No native speaker has read the translations yet; corrections are welcome.

- Playable: training mode on 23 built-in hills (K50 to K300) and on the 37 original hills, a replay of the last jump
  (pause, half and quarter speed), the original's `.rpl` replays from your own copy of the game, and competitions
  of two rounds against up to eight computer jumpers with the original's levels and steering (or, as an option, the
  same jumpers landing later and falling less often): one hill, or a World Cup over several hills (also the
  original's double cup) with cup points, standings and a podium. Every player and computer
  jumper can be given a name, a country with its flag or none, and colours of their own.
- Playable too: team competitions, one to four teams of four jumpers, each jumper a player (up to sixteen) or a
  computer jumper with a level of its own; at first the player's team with computer jumpers against three computer
  teams. The second round runs in the order of the standings (FIS) or as in the original. One hill, or a team cup
  over several hills (also the double cup) with the original's cup points (200, 160, 120, 100), standings and a
  podium. Each of the four teams can be named, given a country with its flag or none (the original has no
  countries), its jumpers given names of their own and its kit colours chosen from the twelve colours of each of the
  five parts, with a preview of the jumper.
- A competition is kept on the device between visits and can be saved to a file and read on another device; a started
  competition keeps the names, countries and chosen colours it started with; a player's team without colours of
  its own wears the player's outfit.
- Playable at <https://telemark.visvaya.workers.dev> since 2026-10-13. The page can be installed and works
  offline after the first visit; every change on the default branch is published there once its checks pass
  (`docs/deployment.md`). Checked by hand on one iPhone and in one desktop browser; not yet on Android.
- Playable online: the daily challenge, one built-in hill and one wind a day for everyone, with three attempts and
  a table.
- Playable by up to eight people on one device: in the individual competition of two or more players the device is
  handed over before each jump, and a competition on one hill ends with its result and a rematch.
- Playable together in multiplayer rooms: eight places by default, up to sixteen players, two rounds on one hill or
  on each of several hills with a cup classification, computer jumpers in the free places if the leader wants them,
  open, closed or hidden rooms, and a chat with the leader's tools.
- Every published change of the game gets a version number, shown in the game and listed under the
  repository's releases.

## Features

- Jump physics, wind, landing and judges' notes identical to DSJ2 v2.10P (deterministic on every device).
- Points are counted from the distance to the centimetre, with two decimals. This departs from DSJ2 on purpose,
  which first rounds the distance down to half a metre; DSJ2's way is a choice in Settings.
- 23 built-in hills, from K50 to ski flying hills of K300; the 37 hills of the original become available when you
  load `Dsj.exe` from your own copy of the game, on the "More" screen or on the training screen. The file is read in
  the browser and kept only there; nothing from the original is distributed.
- Screens in the pixel look of the original: yellow rows on a dark backing, one frame, and the same functions on a
  phone and a computer. "More" holds the files of DSJ2, the app, the game, its original, privacy and the source code;
  the files of DSJ2 can also be loaded on the training screen.
- Mouse, keyboard and touch controls; on phones tilt steering by default, with the finger as the fallback and the
  choice, on two areas or, as an option, on the whole screen; haptics where supported.
- Pixel graphics with a responsive width, time of day (day, dusk, night) and weather (snow, fog).
- Synthesised sound (Web Audio, no recordings) with a volume of its own; in the settings, the original's sounds for the jumps and the
  menus instead, read from the `Dsj.dat` of your own copy of the game, at a volume of their own on the 0 to 100 scale
  of the original's sound setup (the volume the original saved is not read), with a switch between the original's exact
  sounds and improved ones (ticks with the flashes of the start light, louder falls, a quieter end of the scoring, cleaner noise of the skis and the air).
- A replay of the last jump, with pause, slow motion and a slider under the picture to any moment; the original's `.rpl` replays play the same way, on
  the hills of your `Dsj.exe`. The replay of each hill record is kept on its own, other jumps by hand or as the
  last few, with an optional clean-up by age and by size; replays go to a file and come back from one, to move them
  to another device (one file, or a ZIP archive with a file for each), and are stored compactly (presses as runs,
  mouse motion only where the jump reacts to it); replays read from files have a group of their own. A replay shows the time of day and the
  weather its jump had. The export of a jump to a `.rpl` file of the original game is written but not offered
  for now: some jumps are still refused although the format could hold them.
- A ghost of the hill record: the record's jump runs beside each training jump, leaving the gate with you.
- A daily challenge: one hill and one wind a day for everyone, three attempts a day, the best jump goes to the table.
  An attempt counts once the jumper has left the edge. The server recomputes each jump from the player's input
  instead of trusting a reported result. No account is needed. A calendar leads to the past days, whose tables
  and jumps stay for 30 days (`docs/daily-challenge.md`).
- Hill records, outfit and team colours and settings saved locally.
- Installable on a phone's home screen; after the first visit it starts and plays without a network.

## Supported browsers

Chrome and Edge 109, Firefox 113 and Safari 16.4 or later, on a computer or a phone. An older browser gets a note
asking to update it instead of the game (a classic script in `index.html`). The same script loads one of two
builds: the modern one where every built-in of ECMAScript 2025 is present (Chrome and Edge 136, Firefox 134,
Safari 18.4), a compatibility build with polyfills in the older browsers above
(`scripts/lib/bundle-choice.mjs`). The service worker keeps for offline play the build the browser loads.

## Plans

As of 2026-12-30. These are plans, not promises, and their order can change.

- **Records:** hill records that count only in competitions, with a table of local records that can be cleared.
- **Competition options beyond the original:** optional points for wind and for the starting gate next to the
  original's scoring, and a choice of the starting gate.
- **Training tools:** setting the wind's direction and strength, and another attempt in the same
  conditions.
- **Hills inspired by real ones**, held to the same rules as the generated hills.
- **Sound:** refined synthesised sounds.
- **More online play across devices:** rivals' ghosts during a jump, online seasons, private leagues and teams, on
  phones, tablets and computers, in any supported browser. The jump physics gives the same result on every device, so the server can recompute each jump
  instead of trusting a reported result.
- **Later:** a list of changes inside the game, and a backup of all the player's data in one file.

## Development

Requirements: Node 26.15.0 or newer, pnpm 12.

```sh
pnpm install
pnpm dev            # development server
pnpm typecheck
pnpm lint
pnpm lint:comment-language  # code comments are English (a Polish word list, scripts/comment-language.json)
pnpm lint:markdown  # Markdown lint of the documentation (markdownlint-cli2)
pnpm format         # rewrite the sources in the project's format (oxfmt)
pnpm check:unused   # unused files, exports and dependencies (knip)
pnpm check:duplicates  # duplicated code (jscpd); src/sim is exempt, the port repeats where the original does
pnpm check:characters  # no em dash or emoji in the tracked files
pnpm gate:canaries  # each check above must fail on one planted violation (clean tree; Python ones need uv)
pnpm test
pnpm test:coverage  # the tests with the coverage floor for src/sim, as in CI
pnpm test:browser:edge  # the built game in Microsoft Edge on desktop and phone profiles (Playwright)
pnpm test:browser   # the same in Chromium, Firefox and WebKit, as in CI; needs Playwright's browsers
pnpm test:scripts   # tests of the build, release and deployment scripts
pnpm build          # production build in dist/, with the service worker and the release record
pnpm check:dist     # dist/ holds exactly the build's files, within the size budgets
pnpm check:lighthouse  # Lighthouse on the build: accessibility, best practices, SEO, layout shift (needs Chrome)
node scripts/check-doc-links.mjs  # relative links and backticked repository paths in the Markdown files exist
node scripts/serve-dist.mjs  # the build at http://127.0.0.1:4317, served the way the host serves it
pnpm build:single   # the build packed into one HTML file, in dist-single/
```

Tests that compare the port with the original game need its files and recorded traces; without them they are
skipped. See `docs/testing.md`.

## Repository layout

| Path | Contents |
| --- | --- |
| `src/sim` | the port of the original physics and jump logic |
| `src/original` | readers for the player's original files |
| `src/game`, `src/render`, `src/audio`, `src/ui` | game session, pixel renderer, sound, React screens |
| `src/storage` | local saves |
| `src/pwa` | service worker registration, offline state, the picture the icons are made of |
| `public` | web manifest, icons, the host's headers file |
| `tools/re` | reverse-engineering tools (disassembler, headless DOS emulator, trace capture) |
| `tools/font` | generators of the screens' font (from the jump picture's own glyphs), of the letters that the Silkscreen font lacks and of the Japanese font |
| `scripts` | the release step and service worker, checks of the build and of a deployment, the test server, the single-file build |
| `deploy` | the pinned deployment tool and its configuration |
| `docs` | specifications and guides, see below |

## Documentation

The notes in `docs` are in English.

| File | Question it answers |
| --- | --- |
| `docs/physics-spec.md` | How does the original move the jumper on the inrun, in flight and on landing? |
| `docs/hill-format.md` | Where does the original keep its hills and how are they read? |
| `docs/hills.md` | How are the game's own hills described, which rules must they pass, and how are they generated? |
| `docs/original-sound.md` | How does the original play sound: driver, samples, loops, menu, setup, and the Android version? |
| `docs/jump-scene.md` | How does the original draw the jump scene, and where does the port differ? |
| `docs/jumper-figure.md` | How is the jumper drawn from a pose? |
| `docs/replay-format.md` | How are the original `.rpl` replays encoded? |
| `docs/daily-challenge.md` | What are the rules of the daily challenge, how does its server check a jump, and what does it store? |
| `docs/multiplayer-rooms.md` | What are the rules of a multiplayer room, which messages does its server speak, and what does it keep and for how long? |
| `docs/testing.md` | Which tests exist, what do they need and how are they run? |
| `docs/deployment.md` | What is in a release, how does the game work offline and update, how is it deployed and rolled back? |

## Contributing

Contributions are welcome; how to report a bug, propose a change and open a pull request is described in
[CONTRIBUTING.md](CONTRIBUTING.md). `master` changes only through pull requests merged by squash, and the pull
request title (Conventional Commits) becomes the commit. CI runs the checks listed under "Development", plus
`pnpm format:check`, a dependency audit, a secret scan, an audit of its own workflows (actionlint, zizmor) and a
check for em dashes and emoji; on `master` the same run can then publish the package it has just tested
(`docs/deployment.md`). `git blame` skips the commit that formatted the whole tree after
`git config blame.ignoreRevsFile .git-blame-ignore-revs` (GitHub does so by itself). Security reports: see
`SECURITY.md`.

## Credits

Telemark follows Deluxe Ski Jump 2 (v2.10P for DOS, 2001), made by Jussi Koskela (Mediamond), with photographs
by Kalevi Koskela; the Polish translation of v2.10P is by Piotr "V-car" Wikarek. Its jump physics is ported from
that game. Without Deluxe Ski Jump this game would not exist: thank you.

Telemark is made by Maciej Budzyński.

## Privacy

Settings, records, replays and the player's own files of the original game stay in the browser and are never sent
anywhere. The game says the same, in the player's language, on the "Privacy" screen, opened from "More".

Controller of the data below: Maciej Budzyński, <visvaya@disroot.org>.

### Consent

Error reports and visit counting run only for a person on the published address, and only after a separate yes to each
(legal basis: consent, Article 6(1)(a) of the GDPR). The first visit asks both in a narrow frame in the main menu; no
answer is preselected, and an unanswered question means no. An error before an answer brings the question up, also when
the game's screens failed. Either answer can be given or taken back in the settings. It is kept only in the browser,
with its date and the version of the text; a yes to an earlier version of the text is asked again. A refusal to count
visits made in an earlier release stays, and wins over a yes; its default, counting, is not a consent. While the save,
which may hold such a refusal, cannot be read, visits are not counted. A player under 16
has a parent or guardian decide. A copy served anywhere else, the single-file page, and a browser that reports itself as
automated (`navigator.webdriver`) or as a crawler never ask, count or report.

### Error reports

Sent to [Sentry](https://sentry.io), when the build has an address for them (the `SENTRY_DSN` variable). Before a yes,
nothing of Sentry's library is fetched and nothing is sent; the game only keeps the first errors of the page in memory.
The library is fetched when there is an error to send. It is not kept for offline use, so a page still running an older
release from the offline cache may not be able to fetch it, and then sends nothing.

A report holds the error with the places in the game's own files where it happened, the version of the game, the user
agent of the browser (which names the browser and system), the screen that was open and the time. Quoted parts of a
message and addresses in it are removed, except the name of a property in the browser's own "Cannot read properties of
undefined (reading 'name')", or of null, and its "Cannot set" form. It holds no saves, settings, names, replays, files,
query string of the page, cookies, breadcrumbs, session replay or tracing. The same error is sent once per page load,
and at most five errors. Offline, a report is dropped. The game sends no IP address and tells Sentry not to infer one;
as any server, Sentry sees the address a request comes from.

- Recipient, processing for the controller: Functional Software, Inc. (Sentry), 45 Fremont Street, San Francisco, USA.
- Storage: Sentry's EU region (Frankfurt, Germany), for
  [30 days](https://docs.sentry.io/security-legal-pii/security/data-retention-periods/).
- Transfers: Sentry and its subprocessors may process the data in the USA, relying on the EU-US Data Privacy Framework
  and, where it does not apply, on the standard contractual clauses
  ([data processing agreement](https://sentry.io/legal/dpa/),
  [subprocessors](https://sentry.io/legal/subprocessors/)).

### Visit counting

[Cloudflare Web Analytics](https://www.cloudflare.com/web-analytics/): a script from Cloudflare reads in the browser
the page address and the referring page, both without the query string, load timings, and the browser and operating
system with their versions (from `navigator.userAgent` and, where the browser offers it, the operating system version
hint), and sends them to Cloudflare with each page load; Cloudflare derives the country from the request's IP address.
The script sets no cookies and stores nothing on the device (checked 2026-12-12 in Edge: no cookies, no `localStorage`
or `sessionStorage` entries), and Cloudflare states that it
[does not track individual visitors across sites](https://developers.cloudflare.com/web-analytics/data-metrics/data-origin-and-collection/).
It is loaded from the next load of the game after a yes, and no longer from the next load after the yes is taken back.

- Recipient, processing for the controller: Cloudflare, Inc., USA.
- Retention: full data for 7 days, then a sample for up to
  [six months](https://developers.cloudflare.com/web-analytics/faq/).
- Transfers outside the European Economic Area: under the Data Privacy Framework or the standard contractual clauses
  ([data processing addendum](https://www.cloudflare.com/cloudflare-customer-dpa/)).

### Rights

A player may ask the controller for access to their data, their correction or deletion, a limit on their processing or
a portable copy, and may take back a consent at any time; what was sent before stays lawful. A report names nobody, so
a request about one needs the approximate time of the error and what it was. Complaints go to the President of the
Personal Data Protection Office, Prezes Urzędu Ochrony Danych Osobowych, ul. Stanisława Moniuszki 1A, 00-014 Warszawa,
Poland (<https://uodo.gov.pl>). No decision about a player is made automatically, and there is no profiling.

### Daily challenge

The daily challenge has a server, and only it stores anything about a player. For each attempt it keeps the jump (what
the player pressed and its result), when the attempt started and a hash of a random key made on the device; with the
player's best jump of the day also the name typed for the table and when the jump was sent. The table shows the name
and the result to everyone; once the day is over, the jump can be watched too. When two players have the same name, it
also shows the first three characters of each one's hash. There is no account, e-mail or password. A day is deleted 30
days after its end, and "Usuń moje wyniki" on the challenge's screen deletes the player's results sooner. The network
address only limits how often a player may ask and is not stored with the attempts. While a day lasts, the number of
attempts used stays with the hash, also after a deletion; once it is over, a hash with no jump is deleted. A player who
does not start an attempt leaves nothing on the server.

## Legal

This is an independent project, not affiliated with the authors or publishers of Deluxe Ski Jump.
Deluxe Ski Jump is a name of its respective owner and is used here only to describe compatibility. The repository
contains no files from the original game; the game reads them from the player's own copy, locally.

The pixel font is Silkscreen with added letters and signs, under the SIL Open Font License 1.1 (`src/ui/fonts/OFL.txt`;
the built game carries the same text as `licenses/silkscreen-ofl.txt`). Japanese kana and kanji come from a subset of
[Fusion Pixel Font](https://github.com/TakWolf/fusion-pixel-font), built by `tools/font/make_japanese_font.py`, under
the SIL Open Font License 1.1 and the licences of its source fonts (`src/ui/fonts/fusion-pixel-OFL.txt`, in the built
game `licenses/fusion-pixel-ofl.txt`). The screens' headings and choices use the
jump picture's own font, generated from `src/render/pixel-font.ts` by `tools/font/make_screen_font.py` and licensed
with the rest of the game.

## License

Copyright (C) 2026 Maciej Budzyński.

This program is free software: you can redistribute it and/or modify it under the terms of the GNU General Public
License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any
later version. It is distributed without any warranty. See `LICENSE` for the full text.

The license covers this project's own code and documentation. It does not cover the original game, and the fonts from
others keep their own licenses (see Legal).
