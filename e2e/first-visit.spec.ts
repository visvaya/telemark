import type { Browser } from "@playwright/test";
import { DIST_BUDGETS } from "../scripts/lib/dist-rules.mjs";
import { startStaticServer, type ServedRequest, type StaticServer } from "../scripts/lib/static-server.mjs";
import { DIST_DIR } from "./releases/paths";
import { expect, test } from "./support/fixtures";
import { reportMeasurement } from "./support/measurement-log";
import { expectOfflineReady, openGame, requireServiceWorkers } from "./support/pwa";

// What a browser really fetches on a first visit: how many requests and how many bytes until the first screen
// is there, and until the game is stored for playing without a network. The sizes of the files in dist/ are
// checked elsewhere (scripts/check-dist.mjs); this counts what goes over the wire, and whether anything goes
// twice.
//
// The service worker and the page are the same on every device profile of an engine, so the desktop profiles
// of the three engines cover it.
test.skip(({ traits }) => !traits.desktop, "the first visit is measured once per engine, on the desktop profiles");

/**
 * Measured 2026-10-13: in Microsoft Edge 155 on a laptop and, the same day, in the Chromium, Firefox and WebKit
 * of the browser tests on the CI runner. Chromium gave the same numbers in both places.
 *
 * - Chromium: 4 requests and 127 540 bytes until the first screen (the page, its script, its stylesheet and one
 *   icon); 15 requests and 142 275 bytes until the game is stored, four of them answered 304 without a body,
 *   because the worker asks again for what the page has just fetched and the browser's cache answers.
 * - Firefox: 5 requests (a second icon) and 128 679 bytes; then 16 requests and 142 275 bytes, five answered 304.
 * - WebKit: 4 requests (the manifest instead of an icon) and 126 565 bytes; then 15 requests and 268 840 bytes,
 *   none answered 304. Its cache does not answer the worker, so the page, the manifest, the script and the
 *   stylesheet go out whole a second time: 126 565 bytes more.
 *
 * Measured again 2026-10-15 in Microsoft Edge on the laptop, after the replays (shelf, export to files of the
 * original) had grown the script: Chromium 147 572 bytes until the first screen and 162 317 bytes until the game is
 * stored (145 096 and 159 837 before the last change of that day).
 *
 * Measured again 2026-10-16 in the browser tests on the CI runner, after the jump scene, the font of the screens
 * and tilt steering had grown the script and the stylesheet: Chromium 168 685 bytes until the first screen and
 * 185 229 bytes until the game is stored; Firefox 170 247 bytes until the first screen (its second icon).
 *
 * Measured again 2026-10-19 in the browser tests on the CI runner, after the World Cup and the competitions kept
 * between visits and in a file had grown the script: Chromium 192 695 bytes until the first screen and 209 662
 * bytes until the game is stored; Firefox 194 277 bytes until the first screen (over the limit of then, 194 000).
 *
 * The byte limits are the Chromium values of 2026-10-19 plus 15%; the count until the game is stored is the
 * Chromium value of 2026-10-13 plus 15%.
 *
 * The limit until the first screen went up to 223 000 bytes on 2026-12-23: Firefox measured 222 314 bytes once the
 * team competition was part of the game. Raised on 2026-12-23 to 224 000 bytes: Firefox measured 223 163 bytes with
 * the settings of the teams. Raised again on 2026-12-23 to 225 200 bytes: Firefox measured 225 140 bytes with the
 * editing of team names and colours, and to 225 300 bytes with the reset of a team's colours (225 242 bytes), and to 225 500 bytes with the country of a renamed team read
 * out (225 402 bytes).
 * Raised on 2026-12-23 for a kept competition of each kind: Firefox measured 225 948 bytes until the first screen and
 * Chromium 242 004 bytes until the game is stored.
 * Raised on 2026-12-23 for the stored game files and early save changes kept safe around startup, all of the growth
 * in the script: to 226 800 bytes until the first screen (Firefox measured 226 741, 226 062 before) and to 242 900
 * until the game is stored (Chromium and Firefox measured 242 796).
 * Raised on 2026-12-24 for the fonts that hold every character of a name, all of the growth in the stylesheet: to
 * 227 700 bytes until the first screen (Firefox measured 227 613) and to 243 700 until the game is stored (Chromium
 * and Firefox measured 243 663).
 * Raised on 2026-12-24 to 243 800 until the game is stored: Chromium and Firefox measured 243 721 bytes with player
 * places marked and spelling check off in the name fields.
 * Measured again on 2026-12-24 with the interface in ten languages. The first screen asks for two files more (the
 * catalog of the page's language and the plural rules it shares), and the worker then fetches the other nine
 * catalogs, so a language can be changed without a network: to 7 requests and 232 800 bytes until the first screen
 * (Firefox measured 232 784; Chromium 6 and 231 202), and to 32 requests and 399 200 bytes until the game is stored
 * (Firefox 32, Chromium and Firefox 399 109).
 * Raised on 2026-12-24 to 233 000 bytes until the first screen (Firefox measured 232 949) and to 399 600 until the
 * game is stored (Chromium measured 399 539): the first screen is drawn in the saved language, the settings say when
 * a language cannot be fetched and the jump bar fits long names.
 * Raised on 2026-12-24 to 233 400 bytes until the first screen (Firefox measured 233 399) and to 400 600 until the
 * game is stored (Chromium measured 400 571): the hills of the original are named by number outside Polish, and the
 * settings offer the font of a language's own signs.
 * Raised on 2026-12-24 to 233 500 bytes until the first screen (Firefox measured 233 404): the settings also say so
 * when the browser's language could not be fetched at the start.
 * Raised on 2026-12-24 to 400 800 until the game is stored (Chromium and Firefox measured 400 614, before the save
 * was also read on the storage event): the notes of a screen follow a change of language.
 * Raised on 2026-12-24 to 233 700 bytes until the first screen (Firefox measured 233 599): every note of a screen is
 * dropped after a change of language. The commit id in the service worker moves the figure by a few bytes.
 * Raised on 2026-12-24 to 234 100 bytes until the first screen (Firefox measured 234 042) and to 401 400 until the
 * game is stored (Chromium measured 401 335): the header of the menu has a flag that changes the language.
 * Raised on 2026-12-25 to 234 200 bytes until the first screen (Firefox measured 234 174) and to 401 500 until the
 * game is stored (Chromium measured 401 408): the bar after a jump centres the distance, keeps a disqualified jump's
 * points at its edge and leaves equal gaps around a distance a long name pushes aside.
 * Raised on 2026-12-25 to 235 000 bytes until the first screen (Firefox measured 234 970) and to 403 100 until the
 * game is stored (Chromium measured 403 023): points are counted to the centimetre, or as in DSJ2 by a setting.
 * Raised on 2026-12-26 to 244 800 bytes until the first screen (Firefox measured 244 745) and to 425 500 until the
 * game is stored (Chromium and Firefox measured 425 471) with the daily challenge: its screen, its jumps kept until
 * the server has them, and its texts in every language, of which the first screen loads one.
 * Raised that day to 245 200 bytes until the first screen (Firefox measured 245 133) and to 426 400 until the game is
 * stored (measured at 426 301): the name in the table can be changed, and a name that repeats has a tag.
 * Raised that day to 246 600 bytes until the first screen (Firefox measured 246 512) and to 428 300 until the game is
 * stored (measured at 428 188): the calendar of the challenge and its buttons between days.
 * Raised on 2026-12-27 to 246 700 bytes until the first screen (Firefox measured 246 641) and to 428 400 until the
 * game is stored (measured at 428 298, which the commit's number in a file moves by a few bytes): a visit choice that
 * cannot be read counts as a no.
 * Raised on 2026-12-27 to 246 900 bytes until the first screen (measured at 246 805)
 * and to 428 600 until the game is stored (measured at 428 466, and the build has grown by 43 bytes since):
 * a save read again when its first read fails.
 * Raised on 2026-12-27 to 247 000 bytes until the first screen (103 bytes above master's, measured one commit
 * earlier) and to 428 700 until the game is stored (428 651 by the build's own sum): the volume in the menu of the jump.
 * Raised on 2026-12-27 to 250 000 bytes until the first screen (2990 bytes more than without it, measured on an
 * earlier master) and to 432 200 until the game is stored (432 102 by the build's own sum): the glyphs of all of
 * Latin Extended-A in both fonts, and the letters names are turned into.
 * Raised on 2026-12-27 to 251 800 bytes until the first screen (measured at 251 760)
 * and to 434 200 until the game is stored (measured at 434 082):
 * the editors of jumpers and the countries of teams.
 * Raised on 2026-12-27 to 252 600 bytes until the first screen (measured at 252 476)
 * and to 436 600 until the game is stored (measured at 436 473):
 * touches on the whole screen as a setting.
 * Raised on 2026-12-27 to 252 700 bytes until the first screen (measured at 252 551):
 * the names told apart and the hands let go by Escape.
 * Raised on 2026-12-27 to 257 300 bytes until the first screen (measured at 257 182)
 * and to 456 500 until the game is stored (measured at 456 449):
 * the question about error reports and visits.
 * Raised on 2026-12-29 to 456 600 until the game is stored (measured at 456 503):
 * the requests of the daily challenge shared with the rooms.
 * Raised on 2026-12-29 to 291 000 bytes until the first screen (Firefox measured 290 809)
 * and to 498 400 until the game is stored (Chromium measured 498 143):
 * every screen drawn anew, with a pixel font that carries its own shadow, and tables with their roles named.
 * Raised on 2026-12-30 to 291 200 bytes until the first screen (Firefox measured 291 132)
 * and to 498 800 until the game is stored (Chromium measured 498 738):
 * smaller letters on the narrowest phone, soft hyphens in long labels and attempts numbered as the server does.
 * Raised again on 2026-12-30 to 291 400 bytes until the first screen (Firefox measured 291 349)
 * and to 499 000 until the game is stored (Chromium measured 498 955):
 * the attempts of the day kept in the hundredths of the server, without a refused one.
 * Raised again on 2026-12-30 to 292 000 bytes until the first screen (Firefox measured 291 830)
 * and to 499 600 until the game is stored (Chromium measured 499 430), both before about 110 bytes more of the same change:
 * the hints of a jump kept between the touch areas of a phone held sideways.
 * Raised again on 2026-12-30 to 292 200 bytes until the first screen (Firefox measured 292 128)
 * and to 499 800 until the game is stored (Chromium measured 499 730):
 * the trophy of a cup's winner.
 * Raised again on 2026-12-30 to 292 300 bytes until the first screen and to 499 900 until the game is stored, from the
 * numbers above and the bytes the bundle grew by, under a hundred: the lines of a competition result kept above the
 * buttons of a phone.
 * Measured on 2026-12-30 with the room and turns screens, whose entries, stylesheets and room catalogs the worker
 * keeps offline though the page fetches them only when those screens open: the first screen took 298 060 bytes in
 * Firefox, 296 478 in Chromium and 294 963 in WebKit (no file of those screens was fetched there); the game was
 * stored after 46 requests in Firefox and 45 in Chromium and WebKit, at 577 666 bytes in Chromium and Firefox and
 * 872 629 in WebKit with its second copy. Raised to 298 200 bytes until the first screen, 46 requests and 577 800
 * bytes until the game is stored.
 * Raised on 2026-12-31 to 578 100 bytes until the game is stored (Chromium and Firefox measured 577 928): the words for
 * screen readers in the rooms and the time to start a room jump.
 * Raised on 2026-12-31 to 578 300 bytes until the game is stored (Chromium and Firefox measured 578 127 locally): a
 * pointer capture that is lost before it is reported interrupts the jump.
 * Raised on 2026-12-31 to 578 500 bytes until the game is stored (Chromium and Firefox measured 578 323 locally): the
 * loading screen of turns read with its heading; the workflow's build comes to about 578 420.
 * Raised on 2026-12-31 to 578 600 bytes until the game is stored (Chromium and Firefox measured 578 418 locally): the
 * plate keeps the number of a long name and the loading screen of rooms is read with its heading; the workflow's build
 * comes to about 578 520.
 * Raised on 2026-12-31 to 578 700 bytes until the game is stored (578 553 measured locally): a refused removal of
 * a game of turns is remembered until it can be written; the workflow's build comes to about 578 650.
 * Measured in the workflow, whose build is about 100 bytes larger than a local one: set a new limit from its number.
 * Lowered on 2027-01-01 to 575 700 bytes until the game is stored (575 490 counted by the check of a local build):
 * the screens of taking turns are part of the individual competition.
 * Raised on 2027-01-01 to 578 500 bytes until the game is stored (578 290 counted by the check of a local build):
 * the screens of a room that jumps several hills, in the rooms entry and the room catalogs of the ten languages,
 * which the worker keeps offline; the workflow's build comes to about 578 390.
 * Raised on 2027-01-01 to 579 700 bytes until the game is stored (579 554 counted by the check of a local build):
 * computer jumpers in a room and the line on who starts a waiting hill, in the rooms entry and the room catalogs of
 * the ten languages; the workflow's build comes to about 579 650.
 * Raised on 2027-01-01 to 579 800 bytes until the game is stored (579 612 counted by the check of a local build): the
 * result screens of a room with long names, in the rooms entry and its stylesheet; the workflow's build comes to
 * about 579 710.
 * Raised on 2027-01-02 to 579 900 bytes until the game is stored (579 736 counted by the check of a local build):
 * computer jumpers while a room is made, the rematch above the results and the longer words for who leads a room, in
 * the rooms entry and the room catalogs of the ten languages, and the glyph of the number sign; the workflow's build
 * comes to about 579 840.
 */
const FIRST_VISIT_BUDGET = {
  FIRST_SCREEN_BYTES: 298_200,
  READY_REQUESTS: 46,
  // Checked after every build too (scripts/check-dist.mjs).
  READY_BYTES: DIST_BUDGETS.FIRST_VISIT_BUDGET_BYTES,
} as const;

/** Requests until the first screen, as measured in each engine; 15% of four requests is less than one request. */
const FIRST_SCREEN_REQUESTS = { chromium: 6, firefox: 7, webkit: 6 } as const;

/**
 * What the worker may get as whole files again for what the page already has, in bytes: nothing, except in the
 * WebKit of the browser tests (whether Safari does the same on a phone has not been measured). There the second
 * copy is allowed, and nothing beyond it.
 */
const BYTES_SENT_AGAIN_LIMIT = { chromium: 0, firefox: 0, webkit: FIRST_VISIT_BUDGET.FIRST_SCREEN_BYTES } as const;
/** Bytes until the game is stored: the second copy of the page's files counts in the engine that gets one. */
const READY_BYTES_LIMIT = {
  chromium: FIRST_VISIT_BUDGET.READY_BYTES,
  firefox: FIRST_VISIT_BUDGET.READY_BYTES,
  webkit: FIRST_VISIT_BUDGET.READY_BYTES + FIRST_VISIT_BUDGET.FIRST_SCREEN_BYTES,
} as const;

const HTTP_OK = 200;

interface Stage {
  requests: readonly ServedRequest[];
  count: number;
  bodyBytes: number;
}

function stageOf(requests: readonly ServedRequest[]): Stage {
  return {
    requests,
    count: requests.length,
    bodyBytes: requests.reduce((sum, request) => sum + (request.bodyBytes ?? 0), 0),
  };
}

interface RepeatedDownload {
  path: string;
  /** How many times the whole body was sent. */
  times: number;
  /** Bytes sent beyond the first copy. */
  repeatedBytes: number;
}

/** The paths whose whole body was sent more than once. */
function repeatedDownloads(requests: readonly ServedRequest[]): RepeatedDownload[] {
  const whole = requests.filter((request) => request.status === HTTP_OK && (request.bodyBytes ?? 0) > 0);
  const paths = [...new Set(whole.map((request) => request.path))];
  return paths.flatMap((path) => {
    const copies = whole.filter((request) => request.path === path);
    const repeatedBytes = copies.slice(1).reduce((sum, request) => sum + (request.bodyBytes ?? 0), 0);
    return copies.length > 1 ? [{ path, times: copies.length, repeatedBytes }] : [];
  });
}

/** How long the server has to see no new request for the page to count as having asked for all it needs. */
const QUIET_MS = 500;

/** Waits until the server has seen no request for `QUIET_MS`: what a page asks for after its screen is up is in. */
async function untilQuiet(server: StaticServer): Promise<void> {
  let seen = -1;
  await expect
    .poll(
      () => {
        const quiet = server.requests.length === seen;
        seen = server.requests.length;
        return quiet;
      },
      { intervals: [QUIET_MS] },
    )
    .toBe(true);
}

/**
 * What the page itself asks for until its first screen stands and the network is quiet. The game registers its
 * worker as soon as that screen is up, and the worker's requests would arrive among the page's own; so this is
 * taken in a profile of its own where no worker can register.
 */
async function firstScreenRequests(browser: Browser, server: StaticServer): Promise<ServedRequest[]> {
  const context = await browser.newContext({ serviceWorkers: "block" });
  try {
    const page = await context.newPage();
    await openGame(page, server.origin);
    await untilQuiet(server);
    return [...server.requests];
  } finally {
    await context.close();
  }
}

test("a first visit fetches each file once and stays within the budget of requests and bytes", async ({
  page,
  browser,
  browserName,
}, testInfo) => {
  const server = await startStaticServer({ root: DIST_DIR });
  try {
    const firstScreen = stageOf(await firstScreenRequests(browser, server));

    // A fresh profile again, now as a player has it: the page, then the worker that stores the release.
    const before = server.requests.length;
    await openGame(page, server.origin);
    await requireServiceWorkers(page);
    await expectOfflineReady(page);
    await untilQuiet(server);
    const ready = stageOf(server.requests.slice(before));
    const repeated = repeatedDownloads(ready.requests);
    const repeatedBytes = repeated.reduce((sum, download) => sum + download.repeatedBytes, 0);

    await reportMeasurement(testInfo, "first-visit", {
      engine: browserName,
      firstScreen,
      ready,
      notModified: ready.requests.filter((request) => request.status === 304).length,
      repeated,
      repeatedBytes,
    });

    expect(firstScreen.count, "requests until the first screen").toBeLessThanOrEqual(
      FIRST_SCREEN_REQUESTS[browserName],
    );
    expect(firstScreen.bodyBytes, "bytes until the first screen").toBeLessThanOrEqual(
      FIRST_VISIT_BUDGET.FIRST_SCREEN_BYTES,
    );
    expect(ready.count, "requests until the game is stored").toBeLessThanOrEqual(FIRST_VISIT_BUDGET.READY_REQUESTS);
    expect(repeatedBytes, `bytes sent a second time, by file: ${JSON.stringify(repeated)}`).toBeLessThanOrEqual(
      BYTES_SENT_AGAIN_LIMIT[browserName],
    );
    expect(ready.bodyBytes, "bytes until the game is stored").toBeLessThanOrEqual(READY_BYTES_LIMIT[browserName]);
  } finally {
    await server.close();
  }
});
