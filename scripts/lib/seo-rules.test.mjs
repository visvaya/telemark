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

test("a page with its title, description and link preview, open to crawlers, passes", () => {
  assert.deepEqual(findSeoProblems({ indexHtml: HEAD, robotsTxt: ROBOTS }), []);
});

test("a description spread over several lines is read", () => {
  const html = HEAD.replace('<meta name="description"', '<meta\n  name="description"\n ');
  assert.deepEqual(findSeoProblems({ indexHtml: html, robotsTxt: ROBOTS }), []);
});

test("a missing or empty title, description or preview tag is reported", () => {
  const cases = [
    HEAD.replace("<title>Game</title>", "<title> </title>"),
    HEAD.replace('content="Ski jumping in the browser."', 'content=""'),
    HEAD.replace('<meta property="og:title" content="Game" />', ""),
    HEAD.replace('<meta property="og:description" content="Ski jumping." />', ""),
    HEAD.replace('<html lang="pl">', "<html>"),
  ];
  for (const html of cases) assert.equal(findSeoProblems({ indexHtml: html, robotsTxt: ROBOTS }).length, 1, html);
});

test("the page address and the picture must be absolute https addresses", () => {
  const relative = HEAD.replace("https://example.com/shot.png", "/shot.png");
  assert.equal(findSeoProblems({ indexHtml: relative, robotsTxt: ROBOTS }).length, 1);
  const plain = HEAD.replace("https://game.example/", "http://game.example/");
  assert.equal(findSeoProblems({ indexHtml: plain, robotsTxt: ROBOTS }).length, 1);
});

test("a page or a robots.txt that keeps search engines out is reported", () => {
  const noindex = HEAD.replace("<head>", '<head>\n<meta name="robots" content="noindex, nofollow" />');
  assert.equal(findSeoProblems({ indexHtml: noindex, robotsTxt: ROBOTS }).length, 1);
  assert.equal(findSeoProblems({ indexHtml: HEAD, robotsTxt: "User-agent: *\nDisallow: /\n" }).length, 1);
  assert.deepEqual(findSeoProblems({ indexHtml: HEAD, robotsTxt: "User-agent: *\nDisallow: /private/\n" }), []);
  assert.equal(findSeoProblems({ indexHtml: HEAD, robotsTxt: null }).length, 1);
});
