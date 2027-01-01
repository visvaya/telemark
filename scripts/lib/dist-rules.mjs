// Rules for the production build output, as pure functions over a listing of dist/.
// A listing entry is { path, bytes, gzipBytes, head }: the path relative to dist/ with forward
// slashes, the size of the file, its gzip size and its first bytes.
import { isCompatBundleFile } from "./bundle-choice.mjs";
import { isReportSenderFile } from "./error-reports.mjs";

// Budgets, about 15% above the sizes measured after `pnpm build`. Tighten them when the package shrinks;
// raise one only together with the change that explains the growth.
//
// The host serves brotli to browsers that ask for it, compressed on the fly, and it is no smaller than gzip:
// on 2026-11-16 the main bundle came as 171634 bytes of brotli and 170721 bytes of gzip. So gzip approximates
// what players download, slightly below it for that bundle (0.5% on that day); the budgets' margin covers that.
//
// JavaScript and CSS are the bundles under assets/, gzip (zlib default level), measured on 2026-10-12:
// JavaScript 102179 bytes, CSS 15170 bytes. The stylesheet carries the fonts: before that it was 8512 bytes
// and the browser fetched a font file of 8404 bytes next to it, so the two together were 16916 bytes.
// JavaScript measured again on 2026-10-14: 119242 bytes, after the replays (watching a jump again, the replays of
// the original, the shelf of kept replays with its screen and settings).
// JavaScript measured again on 2026-10-15: 131172 bytes on master, 140086 bytes with the jump scene drawn as the
// original draws it (its layers in perspective, palette, background, inrun, fences, marks and trees), while the
// outfit preview and the icon still use the earlier drawing; the budget keeps the margin it had (4.4%). Measured
// again the same day at 140468 bytes, with the preview and the icon on the new scene and the earlier drawing gone.
// CSS measured again on 2026-10-16: 22425 bytes, with the screens' font (the jump picture's letters, 4788 bytes
// of woff2, 4763 bytes of the stylesheet's gzip as base64) and the rules that set the screens in it; the same
// stylesheet without that font is 17271 bytes. The budget keeps a margin of about 15%. Raised on 2026-12-21 to
// 26000 bytes at 25918 bytes with the headings that fold the groups of the replays screen.
// JavaScript measured again on 2026-10-16: 145996 bytes on master (0.15.0), after the night light on the hill, the
// moon and the props kept in place, and the check and install of a new release; the budget keeps a margin of
// about 4%, as before.
// JavaScript measured again on 2026-10-17: 156959 bytes with the single competition (its setup, board and results,
// the computer jumpers' pilot, which the game did not load before, and the competition's state); the budget keeps a
// margin of about 4%.
// JavaScript measured again on 2026-10-19: 165034 bytes with the World Cup (its standings and podium) and a
// competition kept between visits and in a file (its strict reader); the budget keeps a margin of about 4%.
// JavaScript measured again on 2026-11-03: 171651 bytes (0.25.16), the margin used up by the changes since
// 2026-10-19 and the last bytes by the probe of the jump that the browser tests read; the budget keeps a margin
// of about 4%.
// JavaScript measured again on 2026-12-15: 179365 bytes (0.28.0) with the original's sounds as an option (their
// reader, director and player, about 3000 bytes). Loading them on demand would not lower this measure: every modern
// bundle counts here and is kept offline. Measured again on 2026-12-16 at 179540 bytes, with the fixes of how their
// channel stops and follows the audio context, at 179901 bytes on top of the distances to the centimetre
// (0.29.0), and at 180067 bytes with the second touch of a telemark kept across a seek and a stop that reaches
// every queued sound, and on 2026-12-17 at 180141 bytes with the jump screen's sound started at once on a page
// touched before (so the first sounds at the gate are heard), at 180209 bytes with the crash contact sound,
// at 180648 bytes with the menu sounds, and on 2026-12-18 at 180705 bytes with the loops' wait kept across a seek
// and at 181343 bytes with the improvements of the original's sounds as an option, at 181765 bytes with the new
// sounds of the own set, the menus' included, at 181855 bytes with the volume of that set, at 181922 bytes with
// the tone of a disqualified jump's end and a first blow of a fall that a phone can play, at 182024 bytes with a
// finished competition jump kept at once, at 182486 bytes with the checks of what is kept and read, at 182508
// bytes with a landed jump counted when the player leaves, at 182769 bytes with the draw of a watched rival jump
// kept and the older replays a clean-up removes told, at 182907 bytes with a stuck audio context replaced, and on
// 2026-12-19 at 183407 bytes with the cleaned loops of the original's sounds and the own set's new inrun, flight and
// record, and at 183525 bytes with the lists of hills that never cut a name, the short word of a record and the
// list for the precision of distances, and on 2026-12-21 at 183915 bytes with the note in the menu when stored game
// files cannot be read, at 184271 bytes with the folding groups of the replays screen, and at 185309 bytes with the browser's
// back gesture across the screens, kept inside the jump and the current cup, and on 2026-12-22 at 186515 bytes with
// the jump that waits after the mouse or the focus is taken from it; the budget is that rounded up to the next 100
// bytes. Measured again on 2026-12-22 at 187054 bytes with the fis rule giving 0 points for a disqualified jump and
// the reason said in the jump view; the budget is that rounded up to the next 100 bytes.
// JS_GZIP_BUDGET_BYTES is the modern bundle, the one current browsers load. The compatibility bundle, which
// only older browsers load (scripts/lib/bundle-choice.mjs), has its own budget, set the same way from its first
// measurement on 2026-12-13 (0.26.18 with it): 195959 bytes gzip, the polyfills and the entry; the margin of
// about 4% is that of the modern bundle, since both carry the same game. It was measured again on 2026-12-16 at
// 204225 bytes with the original's sounds as an option (0.29.0), and at 204360 bytes with the same fixes as the
// modern bundle, at 204434 bytes on 2026-12-17 with the same start of the jump screen's sound, at 204577 bytes with
// the crash contact sound, at 205065 bytes with the menu sounds, and at
// 205109 bytes on 2026-12-18 with the loops' wait kept across a seek and at 205785 bytes with
// the improvements of the original's sounds as an option, at 206222 bytes with the new sounds of the own set, and at
// 206317 bytes with the volume of that set, at 206516 bytes with a finished competition jump kept at once, at
// 206986 bytes with the checks of what is kept and read, at 207014 bytes with a landed jump counted when the
// player leaves, at 207305 bytes with the kept rival draw and the told removals, at 207467 bytes with a stuck
// audio context replaced, and at 208045 bytes with the cleaned loops and the own set's new sounds, at 208148 bytes
// with the same lists of hills as the modern bundle, at 208451 bytes on 2026-12-21 with the same note in the menu,
// at 208813 bytes with the folding groups, at 209871 bytes with the back gesture, at 210235 bytes with the notes on replays
// that were not saved (185699 bytes for the modern bundle), at 210502 bytes with a broken Dsj.dat left out (185923),
// at 211005 bytes with the waiting jump (186515), and raised with them to the next 100 bytes. Measured again on
// 2026-12-22 at 211519 bytes (187054 for the modern bundle) with the fis rule and the reason in the jump view, and
// raised with it to the next 100 bytes; measured again the same day at 211541 bytes (187033 for the modern bundle)
// with the jumper's name kept in the bar beside the reason, both still under the same budgets. Measured on
// 2026-12-23 at 211726 bytes (187250 for the modern bundle) with the team competition in the competition reducer,
// and raised with it to the next 100 bytes. Measured again the same day at 214345 bytes (189934 for the modern
// bundle, 26104 of CSS) with the team competition on the screens and in the save, and all three raised with it to
// the next 100 bytes. Measured on 2026-12-23 at 215052 bytes (190718 for the modern bundle) with the settings of
// the teams in the setup, and both raised with them to the next 500 bytes. Measured on 2026-12-23 at 215713 bytes
// (191260 for the modern bundle) with the team cup, and both raised with it to the next 1000 bytes. Measured on
// 2026-12-23 again at 217077 bytes (192610 for the modern bundle, 26281 of CSS) with the editing of team names and
// colours in the setup and the team competition; all three raised to just above the measurement. Measured on
// 2026-12-23 at 218425 bytes (193962 for the modern bundle) with the chosen game files joined to the stored ones and
// the early changes of the save kept, and both raised with it to the next 100 bytes. Measured the same day at 218507
// bytes (194032 for the modern bundle) with the replay import checked against the current list as well, and both raised
// with it to the next 100 bytes. Measured the same day at 218661 bytes (194201 for the modern bundle) with the early
// changes made again to the newest save and the chosen files told as stored, and both raised with it to the next 100
// bytes. CSS measured with the fallback font holding every character of a name that Silkscreen lacks: 27164
// bytes, and its budget raised to just above it.
// Measured on 2026-12-24 at 218758 bytes with player places marked and spelling check off in the name fields, and
// the compatibility budget raised to the next 100 bytes.
// Measured on 2026-12-24 with the interface in ten languages. Each catalog, and the glyphs of the Japanese picture,
// is a chunk of its own with a budget per chunk, outside the two sums of the game: a player downloads one language,
// not ten, at first. The game came to 182175 bytes (206303 for the compatibility bundle) and the largest catalog to
// 14812 bytes (French, compatibility bundle; 14750 modern), and all three budgets are set to the next 100 bytes
// above: the two of the game came down. CSS grew to 27270 bytes with the Japanese font's declaration and the rules
// of particular languages, and its budget with it.
// Measured on 2026-12-24 at 182634 bytes (206769 for the compatibility bundle) with the first screen drawn in the
// saved language, the note about a language that cannot be fetched and long names fitted into the jump bar, and
// both budgets of the game raised to the next 100 bytes.
// Measured on 2026-12-24 at 182994 bytes (207126 for the compatibility bundle) with the hills of the original
// named by number outside Polish and the choice of the font of a language's own signs, and both raised to the
// next 100 bytes.
// Measured on 2026-12-24 at 183032 bytes with the font of a fallback language awaited and the notes of a screen
// following a change of language; the JavaScript budget raised to the next 100 bytes.
// Measured on 2026-12-24 at 183194 bytes (207284 for the compatibility bundle) with every note of a screen dropped
// after a change of language and the storage event read; both budgets raised to the next 100 bytes.
// Measured on 2026-12-24 at 183524 bytes (207564 for the compatibility bundle), 27397 bytes of CSS and 14918 bytes
// for the largest language chunk (compatibility Slovak), with the flag in the header of the menu that changes the
// language, the flag of the United Kingdom and its name in every language; each budget raised to the next 100 bytes.
// CSS measured again that day at 27415 bytes, with the flag in a frame; its budget raised to the next 100 bytes.
// Measured on 2026-12-25 at 183637 bytes (207685 for the compatibility bundle) with the bar after a jump laying out
// the distance, the points of a disqualified jump and the gaps around a pushed distance; both raised to the next 100.
// Measured on 2026-12-25 at 184312 bytes (208419 for the compatibility bundle) with points counted to the centimetre,
// DSJ2's counting as a setting and the rule kept with replays and competitions; both raised to the next 100.
// Measured on 2026-12-26 at 192711 bytes (216822 for the compatibility bundle), 27542 bytes of CSS and 16604 bytes
// for the largest language chunk (compatibility French) with the daily challenge: its screen, its jumps kept until
// the server has them, the check of names and its texts in every language; each budget raised to the next 100.
// Measured on 2026-12-26 at 193047 bytes (217202 for the compatibility bundle) with the change of a name in the table
// of the challenge and the tag of a name that repeats; both raised to the next 100.
// Measured that day at 194031 bytes (218231 for the compatibility bundle), 27842 bytes of CSS and 16715 bytes for the
// largest language chunk with the calendar of the challenge and its buttons between days; each budget raised to the
// next 100.
// Measured that day at 218305 bytes for the compatibility bundle with the days of the calendar that cannot be chosen;
// its budget raised to the next 100.
// Measured on 2026-12-27 at 194171 bytes with a visit choice read apart from the save, so that one out of reach counts
// as a no; the budget raised to the next 100.
// Measured that day at 194337 bytes (218532 for the compatibility bundle) with the first read of the save tried again
// and a save of a later version left as it is; both raised to the next 100.
// Measured on 2026-12-27 at 194506 bytes of JavaScript, 218672 bytes of the compatibility bundle with the volume in
// the menu of the jump; each of these budgets raised to the next 100.
// Measured on 2026-12-27 at 195888 bytes of JavaScript, 220147 bytes of the compatibility bundle, 29448 bytes of CSS
// with more letters in names: the glyphs of all of Latin Extended-A and the letters names are turned into; each of
// these budgets raised to the next 100, the first to 196000, as its 12 bytes left are less than a commit number moves.
// Measured on 2026-12-27 at 197507 bytes of JavaScript, 221866 bytes of the compatibility bundle, 29566 bytes of CSS
// with the editors of jumpers and the countries of teams; each of these budgets raised to a full 100 at least 30
// above it, as the number of a commit moves the size by a few bytes.
// Measured on 2026-12-27 at 198103 bytes of JavaScript, 222483 bytes of the compatibility bundle, 16975 bytes of the
// largest language chunk with touches on the whole screen as a setting; each of these budgets raised to a full 100 at
// least 40 above it.
// The chunk that sends error reports (the Sentry library, fetched only after a yes) has a budget of its own,
// set on 2026-12-27.
// Measured on 2026-12-27 at 200891 bytes of JavaScript, 226069 bytes of the compatibility bundle, 29720 bytes of CSS,
// 18454 bytes of the largest language chunk with the question about error reports and visits; each of these budgets
// raised to a full 100 at least 40 above it.
// Measured on 2026-12-29 at 223370 bytes of JavaScript, 248553 bytes of the compatibility bundle, 39976 bytes of CSS,
// 19441 bytes of the largest language chunk with the new look of every screen: the frame with its backdrop, the
// folding sections, the pages of hills, the editors on screens of their own and the tables with their roles named
// for screen readers; each of these budgets raised to a full 100 at least 40 above it. CSS measured again the same
// day at 40173 bytes with the rules that fit long words on a phone 320 pixels wide and on an upright tablet, and its
// budget raised in the same way.
// Measured on 2026-12-30 at 248702 bytes of the compatibility bundle with the day's attempts kept as the server keeps
// them and a refused jump taken out of them, and at 40306 bytes of CSS with the buttons under a team at the edge of the
// screen; both budgets raised in the same way.
// Measured on 2026-12-30 at 223951 bytes of JavaScript, 249190 bytes of the compatibility bundle and 40399 bytes of CSS
// with the hints of a jump kept between the touch areas of a phone held sideways and its note on a plate beside the name
// of the hill; each of these budgets raised in the same way.
// Measured on 2026-12-30 at 249333 bytes of the compatibility bundle with the trophy of a cup's winner; its budget raised
// in the same way.
// Measured on 2026-12-30 at 224168 bytes of JavaScript and 249424 bytes of the compatibility bundle with the lines of a
// competition result kept above the buttons of a phone; both budgets raised in the same way.
// Measured on 2026-12-30 at 252202 bytes of the compatibility bundle with the code of the game unchanged: its
// polyfills grew with core-js 3.52.0, updated together with Vite 8.4.5; its budget raised in the same way. The
// JavaScript of the same build came to 223002 bytes; its budget lowered to match.
// Measured on 2026-12-30 with the room and turns screens loaded on demand: their entry chunks (modern and
// compatibility) and their stylesheets are fetched when their screens open, though the worker keeps them offline,
// so they are outside the JavaScript and CSS sums and each has a budget of its own: the room entry measured 23232,
// the turns entry 3121, the room stylesheet 2781 and the turns stylesheet 1074 bytes, and each budget is a full 100
// at least 40 above. With the rooms and turns features the rest of the game measured 229387 bytes of JavaScript,
// 254671 of the compatibility bundle, 40480 bytes of CSS (under its budget), 7959 bytes for the service worker
// with the room and turns files it keeps offline and 20183 bytes for the largest language chunk (French
// compatibility, with the texts of those screens); the exceeded budgets were raised in the same way.
// Measured on 2026-12-31 at 257980 bytes of the compatibility bundle, 40538 bytes of CSS, 2905 bytes for the room
// stylesheet and 1280 for the turns stylesheet, built with Vite 8.4.5 and with the screens of rooms and turns fitted
// into low and narrow windows; each of these budgets raised in the same way.
// The JavaScript of the same build came to 228630 bytes; its budget lowered to match.
// Measured again on 2026-12-31: rooms entry 23121 and largest language chunk 20140 bytes; both budgets lowered to match.
// Measured on 2026-12-31 at 23796 bytes of the rooms entry with the words for screen readers and the time to start a
// jump; its budget raised in the same way.
// Measured on 2026-12-31 at 228720 bytes of JavaScript with a pointer capture that is lost before it is reported
// interrupting the jump, and at 3161 bytes of the turns entry, 2963 of the room stylesheet and 7965 of the service
// worker, each less than 40 bytes under its budget; the four budgets raised in the same way.
// Measured on 2026-12-31 at 23987 bytes of the rooms entry with the chat's memory of its own lines and the chat
// switches and the list count told to a screen reader; its budget raised in the same way.
// Measured on 2026-12-31 at 258062 bytes of the compatibility bundle with the loading screen of turns read with its
// heading, less than 40 bytes under its budget; raised in the same way.
// Measured on 2026-12-31 at 228887 bytes of JavaScript and 258228 bytes of the compatibility bundle with a refused
// removal of a game of turns remembered until it can be written; both budgets raised in the same way.
// Measured on 2027-01-01 at 228602 bytes of JavaScript, 257953 of the compatibility bundle, 2128 of the shared device
// entry and 876 of its stylesheet, the screens of taking turns being part of the individual competition; these four
// budgets lowered to match.
// Measured on 2027-01-01 at 25618 bytes of the rooms entry with the screens of a room that jumps several hills: the
// choice of hills, each hill's table with the classification and the end of the series; its budget raised in the
// same way.
// Measured on 2027-01-01 at 26268 bytes of the rooms entry with computer jumpers in a room: their rows in the tables
// and in the wait, and the leader's choice of their level; its budget raised in the same way.
export const DIST_BUDGETS = {
  JS_GZIP_BUDGET_BYTES: 228_800,
  COMPAT_JS_GZIP_BUDGET_BYTES: 258_200,
  LANGUAGE_GZIP_BUDGET_BYTES: 20_200,
  ROOMS_ENTRY_GZIP_BUDGET_BYTES: 26_350,
  SHARED_DEVICE_ENTRY_GZIP_BUDGET_BYTES: 2_300,
  ROOMS_CSS_GZIP_BUDGET_BYTES: 3_100,
  SHARED_DEVICE_CSS_GZIP_BUDGET_BYTES: 1_000,
  REPORT_SENDER_GZIP_BUDGET_BYTES: 21_000,
  CSS_GZIP_BUDGET_BYTES: 40_600,
  // Measured on 2026-10-13: the service worker 3890 bytes gzip (3160 before it kept the release before for the
  // pages that still need it), the four icons 9682 bytes. Measured again on 2026-12-11: the service worker 4500
  // bytes gzip, the old budget used up by the features since (retry, reinstall, release check, origin check);
  // the budget keeps a margin of about 6%. Measured again on 2026-12-14: 4895 bytes gzip, once the worker lists
  // the compatibility bundle and the built-ins that decide whether it keeps that bundle; same margin. Measured on
  // 2026-12-24: 6462 bytes, the list of what it keeps offline naming the chunk of every language in both bundles. Measured on
  // 2026-12-26: 6515 bytes, the worker leaving the addresses of the daily challenge to the network.
  SERVICE_WORKER_GZIP_BUDGET_BYTES: 8_100,
  // The icons are PNG, which gzip does not shrink, so their budget is in stored bytes. Measured again on
  // 2026-10-15: 11363 bytes, drawn from the jump scene as the original draws it (a fence and a snowy tree in the
  // picture compress less than the earlier plain backdrop); the budget keeps a margin of about 13%.
  ICONS_BUDGET_BYTES: 12_800,
  // What a first visit transfers until the game is stored for playing without a network. The browser test of the
  // first visit (e2e/first-visit.spec.ts) holds the bytes it counts on the wire to this same limit; how the limit
  // came about is written there.
  FIRST_VISIT_BUDGET_BYTES: 579_800,
};

// The workflow's build is about 100 bytes larger than a local one, most of it the address for error reports, which
// a local build leaves out. A local build has to leave that much free, or the limit would fail only in the workflow.
export const LOCAL_BUILD_RESERVE_BYTES = 100;

/**
 * The budgets a build is held to: the workflow's own build may use the whole first visit budget.
 * @param {{ inCi: boolean }} build
 */
export const budgetsFor = ({ inCi }) =>
  inCi
    ? DIST_BUDGETS
    : {
        ...DIST_BUDGETS,
        FIRST_VISIT_BUDGET_BYTES: DIST_BUDGETS.FIRST_VISIT_BUDGET_BYTES - LOCAL_BUILD_RESERVE_BYTES,
      };

// What the build produces, by exact name: the page, what makes it installable and usable without a network,
// the host's headers file, the rules for crawlers, the security contact and the licences of the fonts. Every one
// of these must be there.
export const REQUIRED_PATHS = [
  "index.html",
  "_headers",
  "sw.js",
  "release.json",
  "manifest.webmanifest",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/icon-maskable-512.png",
  "icons/apple-touch-icon.png",
  "robots.txt",
  ".well-known/security.txt",
  "licenses/silkscreen-ofl.txt",
  "licenses/fusion-pixel-ofl.txt",
];

// Bundles with a content hash in their name; at least one of each kind must be there.
const BUNDLE_PATTERN = /^assets\/[\w.-]+-[\w-]{8}\.(?:js|css)$/;
const REQUIRED_BUNDLE_EXTENSIONS = [".js", ".css"];

// The fonts are inside the stylesheet, so a font file is unexpected, but for the Japanese one: a file of its own,
// which only a page showing Japanese fetches.
const JAPANESE_FONT_PATTERN = /^assets\/telemark-japanese-[\w-]{8}\.woff2$/;

// Files of the original game and data derived from it are never shipped. Traces may be gzip-compressed.
const GAME_FILE_PATTERN = /\.(?:exe|dat|rpl|(?:trace|hilltrace)(?:\.gz)?)$/i;

// "MZ", the first two bytes of a DOS or Windows executable.
const MZ_SIGNATURE = [0x4d, 0x5a];

// The host never serves `_headers`, only crawlers read `robots.txt` and only security researchers
// `security.txt`: none of them is a file the browser gets.
const NOT_DOWNLOADED_PATHS = new Set(["_headers", "robots.txt", ".well-known/security.txt"]);

function isBundle(path) {
  return BUNDLE_PATTERN.test(path);
}

function isAllowedPath(path) {
  return REQUIRED_PATHS.includes(path) || isBundle(path) || JAPANESE_FONT_PATTERN.test(path);
}

function startsWithMzSignature(head) {
  return MZ_SIGNATURE.every((byte, index) => head[index] === byte);
}

const isModernBundle = (file) => isBundle(file.path) && !isCompatBundleFile(file.path);

// The catalog of a language, the room texts of a language, and the glyphs the Japanese picture draws with:
// chunks of their own, of which a page loads only those of the language it shows (the service worker keeps them
// all).
const LANGUAGE_CHUNK_PATTERN =
  /^assets\/(?:(?:rooms-)?(?:pl|en|de|nb|sl|fi|fr|ja|cs|sk)|japanese-glyphs)(?:-legacy)?-[\w-]{8}\.js$/;

const isLanguageChunk = (file) => LANGUAGE_CHUNK_PATTERN.test(file.path);
const isReportSender = (file) => isReportSenderFile(file.path);

// The screens of rooms and of players sharing a device are fetched only when they open: their entry chunks, modern and compatibility, and
// their stylesheets have budgets of their own, outside the JavaScript and CSS sums of the game.
const ROOMS_ENTRY_PATTERN = /^assets\/rooms-entry(?:-legacy)?-[\w-]{8}\.js$/;
const SHARED_DEVICE_ENTRY_PATTERN = /^assets\/shared-device-entry(?:-legacy)?-[\w-]{8}\.js$/;
const ROOMS_CSS_PATTERN = /^assets\/rooms-[\w-]{8}\.css$/;
const SHARED_DEVICE_CSS_PATTERN = /^assets\/shared-device-[\w-]{8}\.css$/;

const isRoomsEntry = (file) => ROOMS_ENTRY_PATTERN.test(file.path);
const isSharedDeviceEntry = (file) => SHARED_DEVICE_ENTRY_PATTERN.test(file.path);
const isRoomsCss = (file) => ROOMS_CSS_PATTERN.test(file.path);
const isSharedDeviceCss = (file) => SHARED_DEVICE_CSS_PATTERN.test(file.path);
const isOnDemandChunk = (file) => isRoomsEntry(file) || isSharedDeviceEntry(file);
const isOnDemandStylesheet = (file) => isRoomsCss(file) || isSharedDeviceCss(file);

// The JavaScript of the game itself: the chunks above have budgets of their own.
const isGameChunk = (file) => !isLanguageChunk(file) && !isReportSender(file) && !isOnDemandChunk(file);

function sum(files, sizeOf) {
  return files.reduce((total, file) => total + sizeOf(file), 0);
}

const gzipOf = (file) => file.gzipBytes;
const bytesOf = (file) => file.bytes;

// The sizes the budgets are about, in bytes.
export function measureDist(files) {
  const bundles = files.filter(isModernBundle);
  // A first visit of a current browser: the compatibility bundle is neither loaded nor kept offline.
  const downloaded = files.filter(
    (file) => !NOT_DOWNLOADED_PATHS.has(file.path) && !isCompatBundleFile(file.path) && !isReportSender(file),
  );
  return {
    jsGzipBytes: sum(
      bundles.filter((file) => file.path.endsWith(".js") === true && isGameChunk(file)),
      gzipOf,
    ),
    compatJsGzipBytes: sum(
      files.filter((file) => isCompatBundleFile(file.path) && isGameChunk(file)),
      gzipOf,
    ),
    largestLanguageGzipBytes: Math.max(0, ...files.filter(isLanguageChunk).map(gzipOf)),
    // Loaded only after consent; the larger of the two bundles' chunks.
    reportSenderGzipBytes: Math.max(0, ...files.filter(isReportSender).map(gzipOf)),
    // Fetched only when a room or shared device screen opens; the larger of the two bundles' chunks.
    roomsEntryGzipBytes: Math.max(0, ...files.filter(isRoomsEntry).map(gzipOf)),
    sharedDeviceEntryGzipBytes: Math.max(0, ...files.filter(isSharedDeviceEntry).map(gzipOf)),
    roomsCssGzipBytes: Math.max(0, ...files.filter(isRoomsCss).map(gzipOf)),
    sharedDeviceCssGzipBytes: Math.max(0, ...files.filter(isSharedDeviceCss).map(gzipOf)),
    cssGzipBytes: sum(
      bundles.filter((file) => file.path.endsWith(".css") === true && !isOnDemandStylesheet(file)),
      gzipOf,
    ),
    serviceWorkerGzipBytes: sum(
      files.filter((file) => file.path === "sw.js"),
      gzipOf,
    ),
    iconsBytes: sum(
      files.filter((file) => file.path.startsWith("icons/")),
      bytesOf,
    ),
    // What a first visit transfers before the game works without a network: everything, compressed where
    // the host compresses. PNG and WOFF2 files are already compressed and are sent as stored.
    offlineTransferBytes: sum(downloaded, (file) => (/\.(?:png|woff2)$/.test(file.path) ? file.bytes : file.gzipBytes)),
  };
}

function findBudgetProblems(files, budgets) {
  const sizes = measureDist(files);
  const sums = [
    { label: "JavaScript gzip size", bytes: sizes.jsGzipBytes, budgetBytes: budgets.JS_GZIP_BUDGET_BYTES },
    {
      label: "Compatibility JavaScript gzip size",
      bytes: sizes.compatJsGzipBytes,
      budgetBytes: budgets.COMPAT_JS_GZIP_BUDGET_BYTES,
    },
    {
      label: "Rooms entry gzip size",
      bytes: sizes.roomsEntryGzipBytes,
      budgetBytes: budgets.ROOMS_ENTRY_GZIP_BUDGET_BYTES,
    },
    {
      label: "Shared device entry gzip size",
      bytes: sizes.sharedDeviceEntryGzipBytes,
      budgetBytes: budgets.SHARED_DEVICE_ENTRY_GZIP_BUDGET_BYTES,
    },
    { label: "CSS gzip size", bytes: sizes.cssGzipBytes, budgetBytes: budgets.CSS_GZIP_BUDGET_BYTES },
    {
      label: "Rooms CSS gzip size",
      bytes: sizes.roomsCssGzipBytes,
      budgetBytes: budgets.ROOMS_CSS_GZIP_BUDGET_BYTES,
    },
    {
      label: "Shared device CSS gzip size",
      bytes: sizes.sharedDeviceCssGzipBytes,
      budgetBytes: budgets.SHARED_DEVICE_CSS_GZIP_BUDGET_BYTES,
    },
    {
      label: "Report sender gzip size",
      bytes: sizes.reportSenderGzipBytes,
      budgetBytes: budgets.REPORT_SENDER_GZIP_BUDGET_BYTES,
    },
    {
      label: "Service worker gzip size",
      bytes: sizes.serviceWorkerGzipBytes,
      budgetBytes: budgets.SERVICE_WORKER_GZIP_BUDGET_BYTES,
    },
    { label: "Icons size", bytes: sizes.iconsBytes, budgetBytes: budgets.ICONS_BUDGET_BYTES },
    {
      label: "First visit transfer",
      bytes: sizes.offlineTransferBytes,
      budgetBytes: budgets.FIRST_VISIT_BUDGET_BYTES,
    },
    ...files.filter(isLanguageChunk).map((file) => ({
      label: `Language chunk ${file.path} gzip size`,
      bytes: file.gzipBytes,
      budgetBytes: budgets.LANGUAGE_GZIP_BUDGET_BYTES,
    })),
  ];
  return sums
    .filter((entry) => entry.bytes > entry.budgetBytes)
    .map((entry) => `${entry.label} ${entry.bytes} bytes exceeds the budget of ${entry.budgetBytes} bytes`);
}

function findMissing(files) {
  const present = new Set(files.map((file) => file.path));
  const missingPaths = REQUIRED_PATHS.filter((path) => !present.has(path));
  const missingBundles = REQUIRED_BUNDLE_EXTENSIONS.filter(
    (extension) => files.some((file) => isBundle(file.path) && file.path.endsWith(extension) === true) !== true,
  );
  const hasJapaneseFont = files.some((file) => JAPANESE_FONT_PATTERN.test(file.path)) === true;
  return [
    ...missingPaths.map((path) => `missing: ${path}`),
    ...missingBundles.map((extension) => `missing: a hashed ${extension} bundle under assets/`),
    ...(hasJapaneseFont ? [] : ["missing: the hashed Japanese font under assets/"]),
  ];
}

// Returns one message per problem; an empty list means the build output is acceptable.
export function findDistProblems(files, budgets) {
  const gameFiles = files.filter((file) => GAME_FILE_PATTERN.test(file.path));
  const executables = files.filter((file) => startsWithMzSignature(file.head));
  const unexpected = files.filter((file) => !isAllowedPath(file.path) && !GAME_FILE_PATTERN.test(file.path));
  return [
    ...gameFiles.map((file) => `game file extension: ${file.path}`),
    ...executables.map((file) => `MZ executable signature: ${file.path}`),
    ...unexpected.map((file) => `not on the allow-list: ${file.path}`),
    ...findMissing(files),
    ...findBudgetProblems(files, budgets),
  ];
}

export function formatDistSummary(files, budgets) {
  const sizes = measureDist(files);
  return (
    `${files.length} files; JavaScript gzip ${sizes.jsGzipBytes} of ${budgets.JS_GZIP_BUDGET_BYTES} bytes; ` +
    `compatibility JavaScript gzip ${sizes.compatJsGzipBytes} of ${budgets.COMPAT_JS_GZIP_BUDGET_BYTES} bytes; ` +
    `largest language chunk gzip ${sizes.largestLanguageGzipBytes} of ${budgets.LANGUAGE_GZIP_BUDGET_BYTES} bytes; ` +
    `rooms entry gzip ${sizes.roomsEntryGzipBytes} of ${budgets.ROOMS_ENTRY_GZIP_BUDGET_BYTES} bytes; ` +
    `shared device entry gzip ${sizes.sharedDeviceEntryGzipBytes} of ${budgets.SHARED_DEVICE_ENTRY_GZIP_BUDGET_BYTES} bytes; ` +
    `CSS gzip ${sizes.cssGzipBytes} of ${budgets.CSS_GZIP_BUDGET_BYTES} bytes; ` +
    `rooms CSS gzip ${sizes.roomsCssGzipBytes} of ${budgets.ROOMS_CSS_GZIP_BUDGET_BYTES} bytes; ` +
    `shared device CSS gzip ${sizes.sharedDeviceCssGzipBytes} of ${budgets.SHARED_DEVICE_CSS_GZIP_BUDGET_BYTES} bytes; ` +
    `report sender gzip ${sizes.reportSenderGzipBytes} of ${budgets.REPORT_SENDER_GZIP_BUDGET_BYTES} bytes; ` +
    `service worker gzip ${sizes.serviceWorkerGzipBytes} of ${budgets.SERVICE_WORKER_GZIP_BUDGET_BYTES} bytes; ` +
    `icons ${sizes.iconsBytes} of ${budgets.ICONS_BUDGET_BYTES} bytes; ` +
    `first visit transfers ${sizes.offlineTransferBytes} of ${budgets.FIRST_VISIT_BUDGET_BYTES} bytes`
  );
}
