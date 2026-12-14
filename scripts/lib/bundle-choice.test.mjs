import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import {
  BUNDLE_META,
  BUNDLE_TARGETS,
  COMPAT_FLOOR_BUILT_INS,
  MODERN_BUILT_INS,
  isCompatBundleFile,
  pageWithBundleChoice,
  withoutLegacyGuard,
} from "./bundle-choice.mjs";
import { inlineScriptTexts } from "./page-scripts.mjs";

// The page as @vitejs/plugin-legacy 8.2.4 leaves it after `vite build`, shortened to the tags that matter.
const DETECT =
  `<script type="module">import'data:text/javascript,if(!import.meta.resolve)throw Error("import.meta.resolve ` +
  `not supported")';import.meta.url;import("_").catch(()=>1);(async function*(){})().next();` +
  `window.__vite_is_modern_browser=true</script>`;
const FALLBACK =
  `<script type="module">!function(){if(window.__vite_is_modern_browser)return;var e=document.getElementById(` +
  `"vite-legacy-polyfill"),n=document.createElement("script");n.src=e.src,n.onload=function(){System.import(` +
  `document.getElementById('vite-legacy-entry').getAttribute('data-src'))},document.body.appendChild(n)}();</script>`;
const BUILT_PAGE = [
  "<!doctype html>",
  "<html><head>",
  "    <title>T</title>",
  '    <script type="module" crossorigin src="/assets/index-Ddc5lCAy.js"></script>',
  '    <link rel="stylesheet" crossorigin href="/assets/index-dkrxA476.css">',
  `    ${DETECT}`,
  `    ${FALLBACK}`,
  "  </head>",
  "  <body>",
  "    <script>choose()</script>",
  "    <script nomodule>!function(){var e=document;e.head.appendChild(t)}();</script>",
  '    <script nomodule crossorigin id="vite-legacy-polyfill" src="/assets/polyfills-legacy-BnzPISGh.js"></script>',
  '    <script nomodule crossorigin id="vite-legacy-entry" data-src="/assets/index-legacy-BUcVQKay.js">' +
    "System.import(document.getElementById('vite-legacy-entry').getAttribute('data-src'))</script>",
  "  </body>",
  "</html>",
].join("\n");

test("the built page keeps its own script and stylesheet and names the bundles in meta tags", () => {
  const page = pageWithBundleChoice(BUILT_PAGE);
  assert.match(page, /<meta name="telemark-modern-entry" content="\/assets\/index-Ddc5lCAy\.js" \/>/);
  assert.match(page, /<meta name="telemark-compat-polyfills" content="\/assets\/polyfills-legacy-BnzPISGh\.js" \/>/);
  assert.match(page, /<meta name="telemark-compat-entry" content="\/assets\/index-legacy-BUcVQKay\.js" \/>/);
  assert.ok(page.includes('<link rel="stylesheet" crossorigin href="/assets/index-dkrxA476.css">'));
  assert.ok(page.includes("<script>choose()</script>"));
  assert.ok(page.indexOf("telemark-compat-entry") < page.indexOf("</head>"));
  for (const trace of ["<script type=", "nomodule", "vite-legacy", "System.import", "data:"]) {
    assert.equal(page.includes(trace), false, trace);
  }
});

test("a page the plugin did not write that way stops the build", () => {
  const withoutEntry = BUILT_PAGE.replace(/<script type="module" crossorigin src=[^\n]*\n/, "");
  assert.throws(() => pageWithBundleChoice(withoutEntry), /the modern entry not found/);
  const withoutPolyfills = BUILT_PAGE.replace(/<script nomodule crossorigin id="vite-legacy-polyfill"[^\n]*\n/, "");
  assert.throws(() => pageWithBundleChoice(withoutPolyfills), /polyfills not found/);
  const withoutDetection = BUILT_PAGE.replace(DETECT, "");
  assert.throws(() => pageWithBundleChoice(withoutDetection), /expected the plugin's 3 inline scripts, found 2/);
  const withExtra = BUILT_PAGE.replace("</body>", '<script type="module" src="/x.js"></script></body>');
  assert.throws(() => pageWithBundleChoice(withExtra), /"type="module"" is left/);
});

test("the page's script tries the built-ins the service worker tries, and no other", () => {
  const [script] = inlineScriptTexts(readFileSync(new URL("../../index.html", import.meta.url), "utf8"));
  const tried = [...(script ?? "").matchAll(/typeof ([\w.]+) === "function"/g)].map((match) => match[1]);
  // The oldest supported browser is tried first, then the modern bundle; Iterator itself is tried before its
  // prototype is read.
  assert.deepEqual(
    tried.filter((path) => path !== "Iterator"),
    [...COMPAT_FLOOR_BUILT_INS, ...MODERN_BUILT_INS],
  );
});

test("the meta names are the ones the page's script reads", () => {
  const source = readFileSync(new URL("../../index.html", import.meta.url), "utf8");
  for (const name of Object.values(BUNDLE_META)) assert.ok(source.includes(`"${name}"`), name);
});

const GUARD =
  `import'data:text/javascript,"assets/index-Ddc5lCAy.js";if(!import.meta.resolve)throw Error("import.meta.` +
  "resolve not supported\")';export function __vite_legacy_guard(){import.meta.url,import(`_`).catch(()=>1)," +
  "(async function*(){})().next()}";

test("the modern entry loses the plugin's guard and keeps the rest exactly", () => {
  assert.equal(withoutLegacyGuard(`${GUARD}var e=1;`), "var e=1;");
  assert.equal(withoutLegacyGuard(`${GUARD};var e=1;`), "var e=1;");
});

test("an entry without the guard where the plugin puts it, or with a second one, stops the build", () => {
  assert.throws(() => withoutLegacyGuard("var e=1;"), /does not start with the plugin's guard/);
  assert.throws(() => withoutLegacyGuard(`var e=1;${GUARD}`), /does not start/);
  assert.throws(() => withoutLegacyGuard(`${GUARD}${GUARD}`), /a second guard/);
});

test("only the hashed files with -legacy belong to the compatibility bundle", () => {
  assert.equal(isCompatBundleFile("assets/index-legacy-BUcVQKay.js"), true);
  assert.equal(isCompatBundleFile("assets/polyfills-legacy-BnzPISGh.js"), true);
  assert.equal(isCompatBundleFile("assets/index-Ddc5lCAy.js"), false);
  assert.equal(isCompatBundleFile("assets/index-legacy-BUcVQKay.css"), false);
  assert.equal(isCompatBundleFile("legacy/index-legacy-BUcVQKay.js"), false);
});

/** The versions a text names after Chrome, Firefox and Safari, read with `pattern` from the text on one line. */
const namedVersions = (text, pattern) => {
  const oneLine = text.split(String.fromCharCode(10)).join(" ").replaceAll(/ +/g, " ");
  const [, chrome, firefox, safari] = pattern.exec(oneLine) ?? [];
  return { chrome, firefox, safari };
};
/** The lowest Chrome, Firefox and Safari versions of Browserslist queries such as "chrome >= 109". */
const floorOf = (targets) => {
  const version = (engine) => targets.find((query) => query.startsWith(`${engine} >= `))?.split(" >= ")[1];
  return { chrome: version("chrome"), firefox: version("firefox"), safari: version("safari") };
};

// The versions stay written out in these texts (the host serves the page as it is, GitHub shows the README as it
// is), so the test keeps them equal to BUNDLE_TARGETS, the one source.
test("the note for an old browser and the README name the versions of BUNDLE_TARGETS", () => {
  const page = readFileSync(new URL("../../index.html", import.meta.url), "utf8");
  const readme = readFileSync(new URL("../../README.md", import.meta.url), "utf8");
  const fix = "write the versions of BUNDLE_TARGETS (scripts/lib/bundle-choice.mjs)";
  const compat = floorOf(BUNDLE_TARGETS.COMPAT);
  const version = "([0-9.]+)";
  assert.deepEqual(
    namedVersions(
      page,
      new RegExp(
        `Chrome i Edge od wersji ${version}, w Firefoksie od wersji ${version} i w Safari od wersji ${version}:`,
      ),
    ),
    compat,
    `index.html, the note for an old browser: ${fix}`,
  );
  assert.deepEqual(
    namedVersions(readme, new RegExp(`Chrome and Edge ${version}, Firefox ${version} and Safari ${version} or later`)),
    compat,
    `README.md, "Supported browsers": ${fix}`,
  );
  assert.deepEqual(
    namedVersions(
      readme,
      new RegExp(
        `ECMAScript [0-9]+ is present [(]Chrome and Edge ${version}, Firefox ${version}, Safari ${version}[)]`,
      ),
    ),
    floorOf(BUNDLE_TARGETS.MODERN),
    `README.md, the modern bundle: ${fix}`,
  );
});
