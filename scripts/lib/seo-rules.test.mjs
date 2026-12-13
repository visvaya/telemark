import assert from "node:assert/strict";
import { test } from "node:test";
import { findSeoProblems } from "./seo-rules.mjs";

const HEAD = [
  '<html lang="pl">',
  "<head>",
  '<meta name="description" content="Ski jumping in the browser." />',
  '<meta property="og:url" content="https://game.example/" />',
  '<meta property="og:title" content="Game" />',
  '<meta property="og:description" content="Ski jumping." />',
  '<meta property="og:image" content="https://example.com/shot.png" />',
  "<title>Game</title>",
  "</head>",
].join("\n");
const ROBOTS = "User-agent: *\nAllow: /\n";
const HEADERS = "/*\n  X-Content-Type-Options: nosniff\n";
const check = (changes) => findSeoProblems({ indexHtml: HEAD, headersTxt: HEADERS, robotsTxt: ROBOTS, ...changes });

test("a page with its title, description and link preview, open to crawlers, passes", () => {
  assert.deepEqual(findSeoProblems({ indexHtml: HEAD, headersTxt: HEADERS, robotsTxt: ROBOTS }), []);
});

test("a description spread over several lines is read", () => {
  const html = HEAD.replace('<meta name="description"', '<meta\n  name="description"\n ');
  assert.deepEqual(findSeoProblems({ indexHtml: html, headersTxt: HEADERS, robotsTxt: ROBOTS }), []);
});

test("a missing or empty title, description or preview tag is reported", () => {
  const cases = [
    HEAD.replace("<title>Game</title>", "<title> </title>"),
    HEAD.replace('content="Ski jumping in the browser."', 'content=""'),
    HEAD.replace('<meta property="og:title" content="Game" />', ""),
    HEAD.replace('<meta property="og:description" content="Ski jumping." />', ""),
    HEAD.replace('<html lang="pl">', "<html>"),
  ];
  for (const html of cases)
    assert.equal(findSeoProblems({ indexHtml: html, headersTxt: HEADERS, robotsTxt: ROBOTS }).length, 1, html);
});

test("the page address and the picture must be absolute https addresses", () => {
  const relative = HEAD.replace("https://example.com/shot.png", "/shot.png");
  assert.equal(findSeoProblems({ indexHtml: relative, headersTxt: HEADERS, robotsTxt: ROBOTS }).length, 1);
  const plain = HEAD.replace("https://game.example/", "http://game.example/");
  assert.equal(findSeoProblems({ indexHtml: plain, headersTxt: HEADERS, robotsTxt: ROBOTS }).length, 1);
});

test("a page or a robots.txt that keeps search engines out is reported", () => {
  const noindex = HEAD.replace("<head>", '<head>\n<meta name="robots" content="noindex, nofollow" />');
  assert.equal(findSeoProblems({ indexHtml: noindex, headersTxt: HEADERS, robotsTxt: ROBOTS }).length, 1);
  assert.equal(
    findSeoProblems({ indexHtml: HEAD, headersTxt: HEADERS, robotsTxt: "User-agent: *\nDisallow: /\n" }).length,
    1,
  );
  assert.deepEqual(
    findSeoProblems({ indexHtml: HEAD, headersTxt: HEADERS, robotsTxt: "User-agent: *\nDisallow: /private/\n" }),
    [],
  );
  assert.equal(findSeoProblems({ indexHtml: HEAD, headersTxt: HEADERS, robotsTxt: null }).length, 1);
});

test("a robots meta tag in any spelling, or for one crawler, is read", () => {
  for (const tag of [
    "<meta name='robots' content='noindex'>",
    '<META NAME="robots" CONTENT="noindex">',
    "<meta name=robots content=noindex>",
    '<meta name="googlebot" content="noindex">',
  ]) {
    assert.equal(check({ indexHtml: HEAD.replace("<head>", `<head>\n${tag}`) }).length, 1, tag);
  }
  // A directive is compared whole, and a commented-out tag is not read.
  assert.deepEqual(
    check({ indexHtml: HEAD.replace("<head>", '<head><meta name="robots" content="max-image-preview:none">') }),
    [],
  );
  assert.deepEqual(
    check({ indexHtml: HEAD.replace("<head>", '<head><!-- <meta name="robots" content="noindex"> -->') }),
    [],
  );
  const hidden = HEAD.replace(/<meta name="description"[^>]*>/u, (tag) => `<!-- ${tag} -->`);
  assert.equal(check({ indexHtml: hidden }).length, 1);
});

test("an X-Robots-Tag header that keeps search engines out is reported", () => {
  assert.equal(check({ headersTxt: `${HEADERS}  X-Robots-Tag: noindex\n` }).length, 1);
  assert.equal(check({ headersTxt: `${HEADERS}  X-Robots-Tag: googlebot: none\n` }).length, 1);
  assert.deepEqual(check({ headersTxt: `${HEADERS}  X-Robots-Tag: max-snippet:50\n` }), []);
});

test("a quoted '>', attributes on the title and a bare origin are read as HTML and URLs allow", () => {
  assert.deepEqual(check({ indexHtml: HEAD.replace("Ski jumping in the browser.", "Training > competition") }), []);
  assert.deepEqual(check({ indexHtml: HEAD.replace("<title>", '<title id="t">') }), []);
  assert.deepEqual(check({ indexHtml: HEAD.replace("https://game.example/", "https://game.example") }), []);
  assert.equal(check({ indexHtml: HEAD.replace("https://game.example/", "https://?/") }).length, 1);
});

test("Disallow of everything is reported in its other spellings", () => {
  assert.equal(check({ robotsTxt: "User-agent: *\nDisallow: /*\n" }).length, 1);
  assert.equal(check({ robotsTxt: "User-agent: *\nDisallow: / # closed\n" }).length, 1);
});
