import assert from "node:assert/strict";
import { test } from "node:test";

import { LANGUAGE_IDS } from "../../src/text/language.ts";
import {
  DIST_BUDGETS,
  LOCAL_BUILD_RESERVE_BYTES,
  REQUIRED_PATHS,
  budgetsFor,
  findDistProblems,
  formatDistSummary,
  measureDist,
} from "./dist-rules.mjs";

const TEXT_HEAD = Uint8Array.from([0x3c, 0x21]);
const MZ_HEAD = Uint8Array.from([0x4d, 0x5a]);

function file(path, gzipBytes = 100, head = TEXT_HEAD, bytes = gzipBytes * 3) {
  return { path, bytes, gzipBytes, head };
}

const BUNDLES = [file("assets/index-DpkSeCJQ.js", 100_000), file("assets/index-DPSjZmzN.css", 8_000)];
const JAPANESE_FONT = "assets/telemark-japanese-Dq3kP_9a.woff2";
const CLEAN_LISTING = [...REQUIRED_PATHS.map((path) => file(path)), ...BUNDLES, file(JAPANESE_FONT)];
const GENEROUS = {
  JS_GZIP_BUDGET_BYTES: 1_000_000,
  COMPAT_JS_GZIP_BUDGET_BYTES: 1_000_000,
  LANGUAGE_GZIP_BUDGET_BYTES: 1_000_000,
  ROOMS_ENTRY_GZIP_BUDGET_BYTES: 1_000_000,
  SHARED_DEVICE_ENTRY_GZIP_BUDGET_BYTES: 1_000_000,
  ROOMS_CSS_GZIP_BUDGET_BYTES: 1_000_000,
  SHARED_DEVICE_CSS_GZIP_BUDGET_BYTES: 1_000_000,
  CSS_GZIP_BUDGET_BYTES: 1_000_000,
  SERVICE_WORKER_GZIP_BUDGET_BYTES: 1_000_000,
  ICONS_BUDGET_BYTES: 1_000_000,
  FIRST_VISIT_BUDGET_BYTES: 1_000_000,
};

const without = (path) => CLEAN_LISTING.filter((entry) => entry.path !== path);

test("a clean listing passes", () => {
  assert.deepEqual(findDistProblems(CLEAN_LISTING, DIST_BUDGETS), []);
});

test("an unexpected file is named", () => {
  const problems = findDistProblems([...CLEAN_LISTING, file("assets/notes.txt")], DIST_BUDGETS);
  assert.deepEqual(problems, ["not on the allow-list: assets/notes.txt"]);
});

test("a font file is unexpected, because the fonts of the first screen belong inside the stylesheet", () => {
  const problems = findDistProblems(
    [...CLEAN_LISTING, file("assets/silkscreen-latin-400-normal-CtPo2yA5.woff2")],
    DIST_BUDGETS,
  );
  assert.deepEqual(problems, ["not on the allow-list: assets/silkscreen-latin-400-normal-CtPo2yA5.woff2"]);
});

test("the single-file page does not belong in the package that is deployed", () => {
  const problems = findDistProblems([...CLEAN_LISTING, file("telemark.html")], DIST_BUDGETS);
  assert.deepEqual(problems, ["not on the allow-list: telemark.html"]);
});

test("an allowed kind of file outside its place is unexpected", () => {
  const strays = ["extra.js", "assets/plain.js", "data.json", "icons/extra.png", "icon-192.png", "licenses/notes.txt"];
  const problems = findDistProblems([...CLEAN_LISTING, ...strays.map((path) => file(path))], DIST_BUDGETS);
  assert.deepEqual(
    problems,
    strays.map((path) => `not on the allow-list: ${path}`),
  );
});

test("a file with an allowed name in another folder is unexpected", () => {
  const strays = ["assets/sw.js", "icons/manifest.webmanifest", "old/index.html", "assets/_headers"];
  const problems = findDistProblems([...CLEAN_LISTING, ...strays.map((path) => file(path))], DIST_BUDGETS);
  assert.deepEqual(
    problems,
    strays.map((path) => `not on the allow-list: ${path}`),
  );
});

test("every required file is missed by name", () => {
  for (const path of REQUIRED_PATHS) {
    assert.deepEqual(findDistProblems(without(path), GENEROUS), [`missing: ${path}`], path);
  }
});

test("a package without the Japanese font, the one font outside the stylesheet, is incomplete", () => {
  assert.deepEqual(findDistProblems(without(JAPANESE_FONT), GENEROUS), [
    "missing: the hashed Japanese font under assets/",
  ]);
});

test("a package without a script or a stylesheet bundle is incomplete", () => {
  assert.deepEqual(findDistProblems(without("assets/index-DpkSeCJQ.js"), GENEROUS), [
    "missing: a hashed .js bundle under assets/",
  ]);
  assert.deepEqual(findDistProblems(without("assets/index-DPSjZmzN.css"), GENEROUS), [
    "missing: a hashed .css bundle under assets/",
  ]);
});

test("a game file in a subdirectory is named", () => {
  const problems = findDistProblems([...CLEAN_LISTING, file("assets/deep/down/hill.rpl")], DIST_BUDGETS);
  assert.ok(problems.some((problem) => /game file extension: assets\/deep\/down\/hill\.rpl/.test(problem)));
});

test("every game file extension is refused in any letter case", () => {
  for (const name of [
    "Dsj.EXE",
    "Dsj.Dat",
    "jump.RPL",
    "jump.Trace",
    "k120.HILLTRACE",
    "dsj.exe",
    "jump.trace.gz",
    "hills.hilltrace.GZ",
  ]) {
    const problems = findDistProblems([...CLEAN_LISTING, file(`assets/${name}`)], DIST_BUDGETS);
    assert.equal(problems.includes(`game file extension: assets/${name}`), true, `${name} was not refused`);
  }
});

test("a compressed file that is not a trace is only unexpected", () => {
  const problems = findDistProblems([...CLEAN_LISTING, file("assets/index.js.gz")], DIST_BUDGETS);
  assert.deepEqual(problems, ["not on the allow-list: assets/index.js.gz"]);
});

test("an executable with an innocent name is named", () => {
  const problems = findDistProblems([...CLEAN_LISTING, file("assets/index-AAAAAAAA.js", 2, MZ_HEAD)], DIST_BUDGETS);
  assert.deepEqual(problems, ["MZ executable signature: assets/index-AAAAAAAA.js"]);
});

test("an executable under an icon's name is named", () => {
  const listing = [...without("icons/icon-192.png"), file("icons/icon-192.png", 100, MZ_HEAD)];
  assert.deepEqual(findDistProblems(listing, DIST_BUDGETS), ["MZ executable signature: icons/icon-192.png"]);
});

test("a file shorter than the signature is not an executable", () => {
  const shortFile = file("assets/index-AAAAAAAA.css", 1, Uint8Array.of(0x4d));
  const problems = findDistProblems([...CLEAN_LISTING, shortFile], DIST_BUDGETS);
  assert.deepEqual(problems, []);
});

test("JavaScript over its budget is reported with the sum", () => {
  const listing = [...CLEAN_LISTING, file("assets/chunk-BBBBBBBB.js", DIST_BUDGETS.JS_GZIP_BUDGET_BYTES)];
  const problems = findDistProblems(listing, DIST_BUDGETS);
  assert.equal(problems.length, 1);
  assert.match(problems[0], /JavaScript/);
  assert.ok(problems[0].includes(String(100_000 + DIST_BUDGETS.JS_GZIP_BUDGET_BYTES)));
  assert.ok(problems[0].includes(String(DIST_BUDGETS.JS_GZIP_BUDGET_BYTES)));
});

test("CSS over its budget is reported with the sum", () => {
  const problems = findDistProblems(CLEAN_LISTING, { ...GENEROUS, CSS_GZIP_BUDGET_BYTES: 7_999 });
  assert.deepEqual(problems, ["CSS gzip size 8000 bytes exceeds the budget of 7999 bytes"]);
});

test("the service worker has a budget of its own, outside the JavaScript sum", () => {
  const listing = [...without("sw.js"), file("sw.js", 5_000)];
  assert.equal(measureDist(listing).jsGzipBytes, 100_000);
  assert.deepEqual(findDistProblems(listing, { ...GENEROUS, SERVICE_WORKER_GZIP_BUDGET_BYTES: 4_999 }), [
    "Service worker gzip size 5000 bytes exceeds the budget of 4999 bytes",
  ]);
});

test("the icons are budgeted by their stored size", () => {
  const sizes = measureDist(CLEAN_LISTING);
  assert.equal(sizes.iconsBytes, 4 * 300);
  assert.deepEqual(findDistProblems(CLEAN_LISTING, { ...GENEROUS, ICONS_BUDGET_BYTES: 1_199 }), [
    "Icons size 1200 bytes exceeds the budget of 1199 bytes",
  ]);
});

test("a sum equal to its budget passes", () => {
  const sizes = measureDist(CLEAN_LISTING);
  const exact = {
    JS_GZIP_BUDGET_BYTES: sizes.jsGzipBytes,
    COMPAT_JS_GZIP_BUDGET_BYTES: sizes.compatJsGzipBytes,
    LANGUAGE_GZIP_BUDGET_BYTES: sizes.largestLanguageGzipBytes,
    ROOMS_ENTRY_GZIP_BUDGET_BYTES: sizes.roomsEntryGzipBytes,
    SHARED_DEVICE_ENTRY_GZIP_BUDGET_BYTES: sizes.sharedDeviceEntryGzipBytes,
    ROOMS_CSS_GZIP_BUDGET_BYTES: sizes.roomsCssGzipBytes,
    SHARED_DEVICE_CSS_GZIP_BUDGET_BYTES: sizes.sharedDeviceCssGzipBytes,
    CSS_GZIP_BUDGET_BYTES: sizes.cssGzipBytes,
    SERVICE_WORKER_GZIP_BUDGET_BYTES: sizes.serviceWorkerGzipBytes,
    ICONS_BUDGET_BYTES: sizes.iconsBytes,
    FIRST_VISIT_BUDGET_BYTES: sizes.offlineTransferBytes,
  };
  assert.deepEqual(findDistProblems(CLEAN_LISTING, exact), []);
});

test("a first visit over its budget is reported", () => {
  const { offlineTransferBytes } = measureDist(CLEAN_LISTING);
  const budgets = { ...GENEROUS, FIRST_VISIT_BUDGET_BYTES: offlineTransferBytes - 1 };
  assert.deepEqual(findDistProblems(CLEAN_LISTING, budgets), [
    `First visit transfer ${offlineTransferBytes} bytes exceeds the budget of ${offlineTransferBytes - 1} bytes`,
  ]);
});

test("a local build leaves room for what the workflow's build adds to a first visit", () => {
  assert.deepEqual(budgetsFor({ inCi: true }), DIST_BUDGETS);
  assert.deepEqual(budgetsFor({ inCi: false }), {
    ...DIST_BUDGETS,
    FIRST_VISIT_BUDGET_BYTES: DIST_BUDGETS.FIRST_VISIT_BUDGET_BYTES - LOCAL_BUILD_RESERVE_BYTES,
  });
});

test("the first visit counts every file the browser gets: text compressed, images and the font as stored", () => {
  const sizes = measureDist(CLEAN_LISTING);
  // The required text files, 100 gzip bytes each: the headers file is never served, robots.txt and security.txt are
  // not for the browser. The four icons and the Japanese font count 300 each.
  assert.equal(sizes.offlineTransferBytes, 108_000 + 6 * 100 + 5 * 300);
});

test("the compatibility bundle has its own budget and is not part of a current browser's first visit", () => {
  const compat = [file("assets/polyfills-legacy-BnzPISGh.js", 20_000), file("assets/index-legacy-otuR-C4Z.js", 50_000)];
  const listing = [...CLEAN_LISTING, ...compat];
  const sizes = measureDist(listing);
  assert.equal(sizes.jsGzipBytes, 100_000);
  assert.equal(sizes.compatJsGzipBytes, 70_000);
  assert.equal(sizes.offlineTransferBytes, measureDist(CLEAN_LISTING).offlineTransferBytes);
  assert.deepEqual(findDistProblems(listing, { ...GENEROUS, COMPAT_JS_GZIP_BUDGET_BYTES: 69_999 }), [
    "Compatibility JavaScript gzip size 70000 bytes exceeds the budget of 69999 bytes",
  ]);
});

test("each language is a chunk with a budget of its own, outside the sums of the game", () => {
  const chunks = [...LANGUAGE_IDS, "japanese-glyphs"].flatMap((name) => [
    file(`assets/${name}-C4ZotuR1.js`, 30_000),
    file(`assets/${name}-legacy-Bp_BGzPI.js`, 31_000),
  ]);
  const listing = [...CLEAN_LISTING, ...chunks];
  const sizes = measureDist(listing);
  assert.equal(sizes.jsGzipBytes, 100_000);
  assert.equal(sizes.compatJsGzipBytes, 0);
  assert.equal(sizes.largestLanguageGzipBytes, 31_000);
  const problems = findDistProblems(listing, { ...GENEROUS, LANGUAGE_GZIP_BUDGET_BYTES: 30_999 });
  assert.equal(problems.length, LANGUAGE_IDS.length + 1);
  assert.equal(
    problems[0],
    "Language chunk assets/pl-legacy-Bp_BGzPI.js gzip size 31000 bytes exceeds the budget of 30999 bytes",
  );
});

test("each room catalog is a language chunk too, with its own budget and outside the sums of the game", () => {
  const chunks = LANGUAGE_IDS.flatMap((name) => [
    file(`assets/rooms-${name}-C4ZotuR1.js`, 12_000),
    file(`assets/rooms-${name}-legacy-Bp_BGzPI.js`, 13_000),
  ]);
  const listing = [...CLEAN_LISTING, ...chunks];
  const sizes = measureDist(listing);
  assert.equal(sizes.jsGzipBytes, 100_000);
  assert.equal(sizes.compatJsGzipBytes, 0);
  assert.equal(sizes.largestLanguageGzipBytes, 13_000);
  const problems = findDistProblems(listing, { ...GENEROUS, LANGUAGE_GZIP_BUDGET_BYTES: 12_999 });
  assert.equal(problems.length, LANGUAGE_IDS.length);
  assert.equal(
    problems[0],
    "Language chunk assets/rooms-pl-legacy-Bp_BGzPI.js gzip size 13000 bytes exceeds the budget of 12999 bytes",
  );
});

test("the room and shared device entries are outside the JavaScript sums, each with a budget of its own", () => {
  const chunks = [
    file("assets/rooms-entry-AAAAAAAA.js", 20_000),
    file("assets/rooms-entry-legacy-BBBBBBBB.js", 21_000),
    file("assets/shared-device-entry-CCCCCCCC.js", 3_000),
    file("assets/shared-device-entry-legacy-DDDDDDDD.js", 3_500),
  ];
  const listing = [...CLEAN_LISTING, ...chunks];
  const sizes = measureDist(listing);
  assert.equal(sizes.jsGzipBytes, 100_000);
  assert.equal(sizes.compatJsGzipBytes, 0);
  assert.equal(sizes.roomsEntryGzipBytes, 21_000);
  assert.equal(sizes.sharedDeviceEntryGzipBytes, 3_500);
  const problems = findDistProblems(listing, {
    ...GENEROUS,
    ROOMS_ENTRY_GZIP_BUDGET_BYTES: 20_999,
    SHARED_DEVICE_ENTRY_GZIP_BUDGET_BYTES: 3_499,
  });
  assert.deepEqual(problems, [
    "Rooms entry gzip size 21000 bytes exceeds the budget of 20999 bytes",
    "Shared device entry gzip size 3500 bytes exceeds the budget of 3499 bytes",
  ]);
  const unknown = [...CLEAN_LISTING, file("assets/unknown-entry-EEEEEEEE.js", 500)];
  assert.equal(measureDist(unknown).jsGzipBytes, 100_500);
});

test("the room and shared device stylesheets are outside the CSS sum, each with a budget of its own", () => {
  const listing = [
    ...CLEAN_LISTING,
    file("assets/rooms-AAAAAAAA.css", 2_000),
    file("assets/shared-device-BBBBBBBB.css", 900),
  ];
  const sizes = measureDist(listing);
  assert.equal(sizes.cssGzipBytes, 8_000);
  assert.equal(sizes.roomsCssGzipBytes, 2_000);
  assert.equal(sizes.sharedDeviceCssGzipBytes, 900);
  const problems = findDistProblems(listing, {
    ...GENEROUS,
    ROOMS_CSS_GZIP_BUDGET_BYTES: 1_999,
    SHARED_DEVICE_CSS_GZIP_BUDGET_BYTES: 899,
  });
  assert.deepEqual(problems, [
    "Rooms CSS gzip size 2000 bytes exceeds the budget of 1999 bytes",
    "Shared device CSS gzip size 900 bytes exceeds the budget of 899 bytes",
  ]);
  const unknown = [...CLEAN_LISTING, file("assets/extra-CCCCCCCC.css", 500)];
  assert.equal(measureDist(unknown).cssGzipBytes, 8_500);
});

test("the summary gives the file count and every sum against its budget", () => {
  assert.equal(
    formatDistSummary(CLEAN_LISTING, DIST_BUDGETS),
    `16 files; JavaScript gzip 100000 of ${DIST_BUDGETS.JS_GZIP_BUDGET_BYTES} bytes; ` +
      `compatibility JavaScript gzip 0 of ${DIST_BUDGETS.COMPAT_JS_GZIP_BUDGET_BYTES} bytes; ` +
      `largest language chunk gzip 0 of ${DIST_BUDGETS.LANGUAGE_GZIP_BUDGET_BYTES} bytes; ` +
      `rooms entry gzip 0 of ${DIST_BUDGETS.ROOMS_ENTRY_GZIP_BUDGET_BYTES} bytes; ` +
      `shared device entry gzip 0 of ${DIST_BUDGETS.SHARED_DEVICE_ENTRY_GZIP_BUDGET_BYTES} bytes; ` +
      `CSS gzip 8000 of ${DIST_BUDGETS.CSS_GZIP_BUDGET_BYTES} bytes; ` +
      `rooms CSS gzip 0 of ${DIST_BUDGETS.ROOMS_CSS_GZIP_BUDGET_BYTES} bytes; ` +
      `shared device CSS gzip 0 of ${DIST_BUDGETS.SHARED_DEVICE_CSS_GZIP_BUDGET_BYTES} bytes; ` +
      `report sender gzip 0 of ${DIST_BUDGETS.REPORT_SENDER_GZIP_BUDGET_BYTES} bytes; ` +
      `service worker gzip 100 of ${DIST_BUDGETS.SERVICE_WORKER_GZIP_BUDGET_BYTES} bytes; ` +
      `icons 1200 of ${DIST_BUDGETS.ICONS_BUDGET_BYTES} bytes; first visit transfers 110100 of ${DIST_BUDGETS.FIRST_VISIT_BUDGET_BYTES} bytes`,
  );
});

test("the sender of error reports has a budget of its own and is no part of a first visit", () => {
  const sender = [file("assets/sentry-send-BBBBBBBB.js", 700), file("assets/sentry-send-legacy-CCCCCCCC.js", 900)];
  const sizes = measureDist([...CLEAN_LISTING, ...sender]);
  const base = measureDist(CLEAN_LISTING);
  assert.equal(sizes.reportSenderGzipBytes, 900);
  for (const part of ["jsGzipBytes", "compatJsGzipBytes", "offlineTransferBytes"]) {
    assert.equal(sizes[part], base[part], part);
  }
  const over = file("assets/sentry-send-BBBBBBBB.js", DIST_BUDGETS.REPORT_SENDER_GZIP_BUDGET_BYTES + 1);
  assert.match(findDistProblems([...CLEAN_LISTING, over], DIST_BUDGETS).join("\n"), /report sender/i);
});
