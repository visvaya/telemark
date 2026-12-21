// The build makes two bundles of the game: the modern one, for browsers with every built-in of the newest
// ECMAScript year that all major engines ship, and the compatibility one (@vitejs/plugin-legacy: Babel,
// core-js polyfills, SystemJS) for older browsers. The plugin would choose by three features of its own, a
// threshold that cannot be set, and with inline scripts and a `data:` import that the page's policy refuses.
// So the page chooses instead: these functions take the plugin's tags out of the built page and the plugin's
// guard out of the modern entry, and leave the addresses of the bundles in `<meta>` tags, where the page's
// classic script (index.html) reads them and loads one bundle by testing built-ins.
import { inlineScriptTexts } from "./page-scripts.mjs";

// Browsers of the two bundles, as Browserslist queries. The modern one is for browsers with every built-in of
// ECMAScript 2025 (MODERN_BUILT_INS); the compatibility one for older browsers down to those the note in
// index.html names. The game's build and the browser test of the simulation in the compatibility build use them.
export const BUNDLE_TARGETS = {
  MODERN: ["chrome >= 136", "edge >= 136", "firefox >= 134", "safari >= 18.4", "ios_saf >= 18.4"],
  COMPAT: ["chrome >= 109", "edge >= 109", "firefox >= 113", "safari >= 16.4", "ios_saf >= 16.4"],
};

// The built-ins whose presence the page's script (index.html) requires before it loads any bundle: together they
// appear first in the versions of BUNDLE_TARGETS.COMPAT (MathMLElement sets Chrome and Edge, CompressionStream
// Firefox and Safari), which a test checks against @mdn/browser-compat-data. A browser without one gets the note
// asking to update. The Chrome floor is the last Chrome on Windows 7 and 8.1.
export const COMPAT_FLOOR_BUILT_INS = ["MathMLElement", "CompressionStream"];

// The ECMAScript year of MODERN_BUILT_INS: the quarterly level check (check-bundle-levels.mjs) derives the next year
// for the modern bundle and the language level of tsconfig.json from it.
export const MODERN_YEAR = 2025;

// The built-ins of ECMAScript 2025 whose presence sends a browser to the modern bundle, as paths from the global
// object. The page's script (index.html) tries each of them; the service worker tries the same ones in its own
// global, which belongs to the same engine, to know which bundle to keep offline.
export const MODERN_BUILT_INS = [
  "RegExp.escape",
  "Promise.try",
  "Iterator.prototype.map",
  "Set.prototype.union",
  "Math.f16round",
];

export const BUNDLE_META = {
  MODERN_ENTRY: "telemark-modern-entry",
  COMPAT_POLYFILLS: "telemark-compat-polyfills",
  COMPAT_ENTRY: "telemark-compat-entry",
};

// The plugin names every file of the compatibility bundle with "-legacy" before the content hash.
const COMPAT_FILE_PATTERN = /^assets\/[\w.-]+-legacy-[\w-]{8}\.js$/;

/**
 * Whether a file of the build, by its path relative to dist/, belongs to the compatibility bundle.
 * @param {string} path
 */
export function isCompatBundleFile(path) {
  return COMPAT_FILE_PATTERN.test(path);
}

const MODERN_ENTRY_TAG = /<script type="module" crossorigin src="([^"]+)"><\/script>\n?\s*/;
const COMPAT_POLYFILLS_TAG = /<script nomodule crossorigin id="vite-legacy-polyfill" src="([^"]+)"><\/script>\n?\s*/;
const COMPAT_ENTRY_TAG = /<script nomodule crossorigin id="vite-legacy-entry" data-src="([^"]+)">[^<]*<\/script>\n?\s*/;
// The plugin's own choice: the fix for Safari 10.1, the detection of a modern browser and the fallback to the
// compatibility bundle, all inline.
const PLUGIN_INLINE_TAGS = /<script (?:nomodule|type="module")>[^<]*<\/script>\n?\s*/g;
// Anything left of the plugin's choice after the rewrite fails the build; the page's own classic scripts, which
// load the chosen bundle, are not looked at.
const PLUGIN_TRACES = ["nomodule", 'type="module"', "vite-legacy", "__vite_is_modern_browser", "System.import"];

/**
 * @param {string} html
 * @param {RegExp} pattern
 * @param {string} what
 */
function takeTag(html, pattern, what) {
  const found = pattern.exec(html);
  if (found === null) throw new Error(`bundle choice: ${what} not found in the built page`);
  return { html: html.replace(pattern, ""), src: found[1] };
}

/**
 * The built page with the plugin's tags replaced by the `<meta>` tags the page's script reads. Throws when the
 * page is not the one the plugin writes, so a changed plugin stops the build instead of shipping a page that
 * loads nothing or both bundles.
 * @param {string} html
 */
export function pageWithBundleChoice(html) {
  const modern = takeTag(html, MODERN_ENTRY_TAG, "the modern entry");
  const polyfills = takeTag(modern.html, COMPAT_POLYFILLS_TAG, "the compatibility polyfills");
  const compat = takeTag(polyfills.html, COMPAT_ENTRY_TAG, "the compatibility entry");
  const inlineTags = compat.html.match(PLUGIN_INLINE_TAGS) ?? [];
  if (inlineTags.length !== 3) {
    throw new Error(`bundle choice: expected the plugin's 3 inline scripts, found ${inlineTags.length}`);
  }
  const rest = compat.html.replaceAll(PLUGIN_INLINE_TAGS, "");
  /** @type {string[]} */
  const ownScripts = inlineScriptTexts(rest);
  const outsideOwnScripts = ownScripts.reduce((page, text) => page.replace(text, ""), rest);
  const trace = PLUGIN_TRACES.find((text) => outsideOwnScripts.includes(text));
  if (trace !== undefined) throw new Error(`bundle choice: "${trace}" is left in the built page`);
  const metas = [
    [BUNDLE_META.MODERN_ENTRY, modern.src],
    [BUNDLE_META.COMPAT_POLYFILLS, polyfills.src],
    [BUNDLE_META.COMPAT_ENTRY, compat.src],
  ]
    .map(([name, src]) => `<meta name="${name}" content="${src}" />`)
    .join("\n    ");
  return rest.replace(/\s*<\/head>/, `\n    ${metas}\n  </head>`);
}

// The plugin starts each modern entry with an import of a `data:` module and an exported function that a
// browser without its three features cannot parse. The page chooses before the bundle loads, and the policy
// allows no `data:` script, so the guard goes.
const GUARD_START = "import'data:text/javascript,";
const GUARD_FUNCTION = "export function __vite_legacy_guard(){";
const GUARD_END = ".next()}";

/**
 * The modern entry without the plugin's guard; throws when the guard is not where the plugin puts it.
 * @param {string} code
 */
export function withoutLegacyGuard(code) {
  const functionAt = code.indexOf(GUARD_FUNCTION);
  const endAt = functionAt === -1 ? -1 : code.indexOf(GUARD_END, functionAt);
  if (!code.startsWith(GUARD_START) || endAt === -1) {
    throw new Error("bundle choice: the modern entry does not start with the plugin's guard");
  }
  const rest = code.slice(endAt + GUARD_END.length).replace(/^;/, "");
  if (rest.includes("__vite_legacy_guard") || rest.includes("data:text/javascript")) {
    throw new Error("bundle choice: a second guard is left in the modern entry");
  }
  return rest;
}
