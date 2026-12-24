// Packs the game into one self-contained HTML file, for hosts that accept a single page without separate
// assets (preview links).
// Usage: node scripts/build-single-file.mjs [out-file]  (run after `vite build`)
//
// The page is written outside dist/, which holds exactly what is deployed. The script and the stylesheet come from
// a build of their own (vite.config.ts, mode "single-file"): the served game fetches its languages as chunks,
// which a single page has nowhere to fetch from. The title, the viewport, the note for an old browser and the
// classic script come from dist/index.html. No manifest, no icons and no marker of the regular build, so the
// single-file page never registers a service worker and fetches nothing.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { inlineScriptTexts } from "./lib/page-scripts.mjs";

// Loaded at run time, for the reason given in lib/load-typescript.mjs.
const { build } = createRequire(import.meta.url)("vite");

const out = process.argv[2] ?? join("dist-single", "telemark.html");
const html = readFileSync(join("dist", "index.html"), "utf8");

const title = /<title>([^<]*)<\/title>/.exec(html)?.[1] ?? "Telemark";
const lang = /<html lang="([^"]+)">/.exec(html)?.[1];
const viewport = /<meta name="viewport"[^>]*>/.exec(html)?.[0];
if (lang === undefined || viewport === undefined) throw new Error("language or viewport not found in dist/index.html");
// The note for a browser too old for the game and the classic script that shows it, as in the regular build.
const browserNote = /<p id="browser-note"[^]*?<\/p>/.exec(html)?.[0];
const [browserCheck] = inlineScriptTexts(html);
if (browserNote === undefined || browserCheck === undefined) {
  throw new Error("note for an old browser or its script not found in dist/index.html");
}

const { output } = await build({ mode: "single-file", logLevel: "warn", build: { write: false } });
const chunks = output.filter((part) => part.type === "chunk");
const styles = output.filter((part) => part.type === "asset" && part.fileName.endsWith(".css"));
// Anything else the build wrote would be a file for the page to fetch.
const others = output.filter((part) => part.type === "asset" && !/\.(?:css|html)$/.test(part.fileName));
if (chunks.length !== 1 || styles.length !== 1 || others.length > 0) {
  throw new Error(`not one script and one stylesheet: ${output.map((part) => part.fileName).join(", ")}`);
}
// An inline script ends at the first "</script", wherever it appears.
const js = chunks[0].code.replaceAll("</script", String.raw`<\/script`);
const css = String(styles[0].source);

// The doctype keeps the page out of quirks mode, and the charset makes the letters of the languages read right where no
// header names the encoding, such as a page opened from disk. Language and viewport as in the regular build.
const page = [
  `<!doctype html>`,
  `<html lang="${lang}">`,
  `<meta charset="utf-8">`,
  viewport,
  `<title>${title}</title>`,
  // An empty icon, so the browser does not ask the host for one.
  `<link rel="icon" href="data:,">`,
  `<style>\n${css}\n</style>`,
  browserNote,
  `<div id="root"></div>`,
  `<script>${browserCheck}</script>`,
  `<script type="module">\n${js}\n</script>`,
  "",
].join("\n");
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, page);
console.log(`${out}: ${Math.round(page.length / 1024)} KiB`);
