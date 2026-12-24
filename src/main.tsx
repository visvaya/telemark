import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./ui/fonts.css";
import { diagnosticsRequested } from "./game/diagnostics";
import { nudgeViewport } from "./pwa/viewport-nudge";
import { detectLanguage } from "./text/language";
import { App } from "./ui/app";
import "./ui/app.css";
import { showFirstLanguage } from "./ui/language-loading";
import { webFontsReady } from "./ui/web-fonts";

const root = document.querySelector("#root");
if (!root) {
  throw new Error("Missing #root element");
}
// Read once: the diagnostics are a property of the page load, not a setting.
const diagnostics = diagnosticsRequested(globalThis.location.search);
// A browser too old for the game has a note in place of it (the script in index.html) and the game stays away,
// rather than run until the first missing feature.
const browserSupported = document.documentElement.dataset["unsupportedBrowser"] === undefined;
// Only the game installed on an iPhone or iPad says it runs on its own (`navigator.standalone`); only there does a
// page it opened leave it laid out for an old width.
const viewportTag = document.querySelector('meta[name="viewport"]');
const pageViewport = viewportTag?.getAttribute("content") ?? "";
if (Reflect.get(navigator, "standalone") === true && viewportTag !== null && pageViewport !== "") {
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") nudgeViewport(viewportTag, pageViewport, requestAnimationFrame);
  });
}
// The first screen is drawn once its texts are there and its fonts can be, so nothing is laid out in the fallback
// font and moved later. It speaks the browser's language; one saved in the settings replaces it (src/ui/app.tsx).
if (browserSupported) {
  const wanted = detectLanguage(navigator.languages);
  // Where the files of that language cannot be fetched: English, then Polish. With none of them the note of
  // index.html stays, which offers to load the page again.
  void Promise.all([
    showFirstLanguage([wanted, "en", "pl"]),
    webFontsReady(document.fonts, undefined, undefined, wanted),
  ]).then(([shown]) => {
    if (!shown) return;
    createRoot(root).render(
      <StrictMode>
        <App diagnostics={diagnostics} />
      </StrictMode>,
    );
  });
}
