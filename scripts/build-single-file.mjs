// Packs the production build (dist/) into one self-contained HTML file, for
// hosts that accept a single page without separate assets (preview links).
// Usage: node scripts/build-single-file.mjs [out-file]  (run after `vite build`)
//
// The page is written outside dist/, which holds exactly what is deployed. It takes only the title, the
// stylesheet and the script from the build: no manifest, no icons and no marker of the regular build, so
// the single-file page never registers a service worker and fetches nothing.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { BUNDLE_META } from "./lib/bundle-choice.mjs";
import { inlineScriptTexts } from "./lib/page-scripts.mjs";

const DIST_DIR = "dist";
const out = process.argv[2] ?? join("dist-single", "telemark.html");
const html = readFileSync(join(DIST_DIR, "index.html"), "utf8");

const MIME_BY_EXT = { woff2: "font/woff2", woff: "font/woff", png: "image/png", svg: "image/svg+xml" };

function asset(path) {
  return readFileSync(join(DIST_DIR, path.replace(/^\//, "")));
}

function inlineUrls(css) {
  return css.replaceAll(/url\((\/assets\/[^)]+)\)/g, (_, path) => {
    const ext = path.split(".").pop() ?? "";
    const mime = MIME_BY_EXT[ext];
    if (mime === undefined) throw new Error(`no MIME type for ${path}`);
    return `url(data:${mime};base64,${asset(path).toString("base64")})`;
  });
}

// Only the modern bundle: the page has no room for the other, and its script, without the bundles' meta tags,
// loads none and leaves the inline module below to start.
const scriptPath = new RegExp(`<meta name="${BUNDLE_META.MODERN_ENTRY}" content="([^"]+)"`).exec(html)?.[1];
const stylePaths = [...html.matchAll(/<link rel="stylesheet" crossorigin href="([^"]+)">/g)].map((m) => m[1]);
const title = /<title>([^<]*)<\/title>/.exec(html)?.[1] ?? "Telemark";
const lang = /<html lang="([^"]+)">/.exec(html)?.[1];
const viewport = /<meta name="viewport"[^>]*>/.exec(html)?.[0];
if (lang === undefined || viewport === undefined) throw new Error("language or viewport not found in dist/index.html");
if (scriptPath === undefined) throw new Error("modern entry not found in dist/index.html");
// The note for a browser too old for the game and the classic script that shows it, as in the regular build.
const browserNote = /<p id="browser-note"[^]*?<\/p>/.exec(html)?.[0];
const [browserCheck] = inlineScriptTexts(html);
if (browserNote === undefined || browserCheck === undefined) {
  throw new Error("note for an old browser or its script not found in dist/index.html");
}

// An inline script ends at the first "</script", wherever it appears.
const js = asset(scriptPath)
  .toString("utf8")
  .replaceAll("</script", String.raw`<\/script`);
const css = stylePaths.map((p) => inlineUrls(asset(p).toString("utf8"))).join("\n");

// The doctype keeps the page out of quirks mode, and the charset makes the Polish text read right where no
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
