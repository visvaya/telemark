// Checks what search engines and link previews read from the built game: dist/index.html, the
// headers file and dist/robots.txt.
// The rules live in scripts/lib/seo-rules.mjs.
// Usage: node scripts/check-seo.mjs  (run after `pnpm build`; it never builds by itself)
import { existsSync, readFileSync } from "node:fs";

import { findSeoProblems } from "./lib/seo-rules.mjs";
import { acceptNoArguments } from "./lib/no-arguments.mjs";

const USAGE = "Usage: node scripts/check-seo.mjs";
const INDEX = "dist/index.html";
const ROBOTS = "dist/robots.txt";
const HEADERS = "dist/_headers";

acceptNoArguments(USAGE);

if (existsSync(INDEX) !== true) {
  console.error(`check:seo: ${INDEX} does not exist; run \`pnpm build\` first.`);
  process.exit(1);
}
const problems = findSeoProblems({
  indexHtml: readFileSync(INDEX, "utf8"),
  headersTxt: existsSync(HEADERS) === true ? readFileSync(HEADERS, "utf8") : null,
  robotsTxt: existsSync(ROBOTS) === true ? readFileSync(ROBOTS, "utf8") : null,
});
for (const problem of problems) console.error(`check:seo: ${problem}`);
if (problems.length === 0) console.log("check:seo: title, description, link preview and crawler access in place");
process.exitCode = problems.length === 0 ? 0 : 1;
