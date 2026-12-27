import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { conflictingHeaders, headersForPath, parseHeadersFile } from "./headers-rules.mjs";
import { inlineScriptTexts } from "./page-scripts.mjs";

const SAMPLE = [
  "# comment",
  "/*",
  "  X-Content-Type-Options: nosniff",
  "",
  "/assets/*",
  "  Cache-Control: public, max-age=31536000, immutable",
  "/",
  "\tCache-Control: no-cache",
  "  Content-Security-Policy: default-src 'self'; img-src 'self' data:",
].join("\n");

const value = (headers, name) => headers.find((header) => header.name === name)?.value;

test("rules and their headers are read in file order", () => {
  assert.deepEqual(parseHeadersFile(SAMPLE), [
    { pattern: "/*", headers: [{ name: "X-Content-Type-Options", value: "nosniff" }] },
    { pattern: "/assets/*", headers: [{ name: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
    {
      pattern: "/",
      headers: [
        { name: "Cache-Control", value: "no-cache" },
        { name: "Content-Security-Policy", value: "default-src 'self'; img-src 'self' data:" },
      ],
    },
  ]);
});

test("Windows line endings read the same", () => {
  assert.deepEqual(parseHeadersFile(SAMPLE.replaceAll("\n", "\r\n")), parseHeadersFile(SAMPLE));
});

test("a path gets the headers of every rule that matches it", () => {
  const rules = parseHeadersFile(SAMPLE);
  assert.deepEqual(headersForPath(rules, "/assets/index-abc.js"), [
    { name: "X-Content-Type-Options", value: "nosniff" },
    { name: "Cache-Control", value: "public, max-age=31536000, immutable" },
  ]);
  assert.equal(value(headersForPath(rules, "/"), "Cache-Control"), "no-cache");
  assert.deepEqual(headersForPath(rules, "/sw.js"), [{ name: "X-Content-Type-Options", value: "nosniff" }]);
});

test("a rule without a star matches its path only", () => {
  const rules = parseHeadersFile("/\n  Cache-Control: no-cache\n");
  assert.deepEqual(headersForPath(rules, "/index.html"), []);
  assert.deepEqual(headersForPath(rules, "/assets/"), []);
});

test("a header set by two matching rules is joined with a comma, and reported as a conflict", () => {
  const rules = parseHeadersFile("/*\n  Cache-Control: no-cache\n/assets/*\n  cache-control: immutable\n");
  assert.deepEqual(headersForPath(rules, "/assets/a.js"), [{ name: "Cache-Control", value: "no-cache, immutable" }]);
  assert.deepEqual(conflictingHeaders(rules, "/assets/a.js"), ["cache-control"]);
  assert.deepEqual(conflictingHeaders(rules, "/sw.js"), []);
});

test("syntax outside the supported part of the format is refused with its line", () => {
  const refused = [
    ["https://example.com/*\n  X-A: b\n", /line 1: unsupported rule/],
    ["/a/:name\n  X-A: b\n", /line 1: unsupported rule/],
    ["/a/*/b\n  X-A: b\n", /line 1: unsupported rule/],
    ["/*\n  ! Content-Security-Policy\n", /line 2: removing a header is not supported/],
    ["  X-A: b\n", /line 1: a header before any rule/],
    ["/*\n  no colon here\n", /line 2: expected "Name: value"/],
    ["/*\n  Bad Name: x\n", /line 2: invalid header name/],
    ["/*\n  X-A:\n", /line 2: header "X-A" has no value/],
    ["/*\n  X-A: b\n  x-a: c\n", /line 3: header "x-a" is set twice in one rule/],
    ["/*\n  X-A: b\n/*\n  X-B: c\n", /line 3: rule "\/\*" appears twice/],
    ["/*\n", /rule "\/\*" sets no header/],
    [`/*\n  X-A: ${"a".repeat(2000)}\n`, /line 2: longer than the host allows/],
  ];
  for (const [text, message] of refused) assert.throws(() => parseHeadersFile(text), message);
});

test("more rules than the host allows are refused", () => {
  const text = Array.from({ length: 101 }, (_, index) => `/p${index}\n  X-A: b\n`).join("");
  assert.throws(() => parseHeadersFile(text), /more rules than the host allows/);
});

// The file the game ships with.
const SHIPPED = parseHeadersFile(readFileSync(new URL("../../public/_headers", import.meta.url), "utf8"));
const SHIPPED_PATHS = [
  "/",
  "/index.html",
  "/sw.js",
  "/release.json",
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/licenses/silkscreen-ofl.txt",
  "/assets/index-DpkSeCJQ.js",
  "/assets/index-DPSjZmzN.css",
  "/missing",
];

test("the shipped file sets no header twice for any path of the game", () => {
  for (const path of SHIPPED_PATHS) assert.deepEqual(conflictingHeaders(SHIPPED, path), [], path);
});

const cacheControl = (path) => value(headersForPath(SHIPPED, path), "Cache-Control");

test("the shipped file has every file revalidated, the hashed ones too", () => {
  // A hashed file is not cached for good: the host puts the header on a missing file as well.
  for (const path of [
    "/assets/index-DpkSeCJQ.js",
    "/",
    "/sw.js",
    "/release.json",
    "/manifest.webmanifest",
    "/icons/icon-192.png",
  ]) {
    assert.equal(cacheControl(path), "no-cache", path);
  }
});

test("the shipped file sends the security headers with every response", () => {
  for (const path of SHIPPED_PATHS) {
    const headers = headersForPath(SHIPPED, path);
    assert.equal(value(headers, "X-Content-Type-Options"), "nosniff", path);
    assert.equal(value(headers, "Referrer-Policy"), "strict-origin-when-cross-origin", path);
    assert.match(value(headers, "Permissions-Policy") ?? "", /camera=\(\), microphone=\(\), geolocation=\(\)/, path);
  }
});

// The text of each inline script of the page, and each as the policy names it: its SHA-256 in Base64.
const INLINE_SCRIPTS = inlineScriptTexts(readFileSync(new URL("../../index.html", import.meta.url), "utf8"));
const INLINE_SCRIPT_SOURCES = INLINE_SCRIPTS.map(
  (text) => `'sha256-${createHash("sha256").update(text, "utf8").digest("base64")}'`,
);

// The inline script tells a browser too old for the game so; written in newer syntax it would not even be read
// there (Edge 18 and Safari 11 load modules but know no catch without a binding). Lint does not see inside the
// page, so the syntax after ES5 that is easiest to slip in is refused here.
const AFTER_ES5 = ["catch {", "=>", "?.", "??", "`", "let ", "const ", "class "];

test("the page's inline script keeps to ES5, so every browser can read it", () => {
  // Comments may say anything.
  for (const script of INLINE_SCRIPTS.map((text) => text.replaceAll(/\/\/.*/g, ""))) {
    for (const syntax of AFTER_ES5) assert.equal(script.includes(syntax), false, `"${syntax}" in an inline script`);
  }
});

// What comes from or goes to another origin: the visit counter (src/pwa/visit-counter.ts), its script and the
// address it reports to, and the host of the error reports (scripts/lib/error-reports.mjs).
const VISIT_COUNTER = {
  SCRIPT: "https://static.cloudflareinsights.com/beacon.min.js",
  REPORTS: "https://cloudflareinsights.com",
};
const ERROR_REPORTS = "https://o4510619377270784.ingest.de.sentry.io";

test("the shipped policy allows from other origins only the visit counter and error reports, no evaluated script, inline only by hash", () => {
  const policy = value(headersForPath(SHIPPED, "/"), "Content-Security-Policy") ?? "";
  const directives = new Map(
    policy.split(";").map((directive) => {
      const [name, ...sources] = directive.trim().split(/\s+/);
      return [name, sources];
    }),
  );
  assert.deepEqual(directives.get("default-src"), ["'self'"]);
  // The page's own inline scripts and no other: a changed script is refused until its new hash is written here.
  assert.equal(INLINE_SCRIPT_SOURCES.length, 1, "the check for an old browser in index.html");
  assert.deepEqual(directives.get("script-src"), ["'self'", ...INLINE_SCRIPT_SOURCES, VISIT_COUNTER.SCRIPT]);
  assert.deepEqual(directives.get("connect-src"), ["'self'", VISIT_COUNTER.REPORTS, ERROR_REPORTS]);
  // The fonts are data: addresses inside the stylesheet, but the Japanese one, which is a file of the game itself.
  assert.deepEqual(directives.get("font-src"), ["'self'", "data:"]);
  assert.deepEqual(directives.get("object-src"), ["'none'"]);
  assert.deepEqual(directives.get("frame-ancestors"), ["'none'"]);
  // The two directives pinned whole above may name other origins; every other one only the page's own.
  for (const [name, sources] of directives) {
    if (name === "script-src" || name === "connect-src") continue;
    for (const source of sources) assert.match(source, /^(?:'self'|'none'|data:)$/, `${name} ${source}`);
  }
});
