// First, ahead of React and the game's modules: src/start-reports.ts says which errors of the start it reaches.
import { started } from "./start-reports";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./ui/fonts.css";
import { diagnosticsRequested } from "./game/diagnostics";
import { nudgeViewport } from "./pwa/viewport-nudge";
import { detectBackend, loadSave } from "./storage/save-store";
import { detectLanguage } from "./text/language";
import { UI_LANGUAGE } from "./text/ui-text";
import { App } from "./ui/app";
import "./ui/app.css";
import "./ui/styles/base.css";
import "./ui/styles/screen-frame.css";
import "./ui/styles/parts.css";
import "./ui/styles/contest.css";
import "./ui/styles/podium.css";
import "./ui/styles/fields.css";
import "./ui/styles/outfit.css";
import "./ui/styles/how-to.css";
import "./ui/styles/jump-screen.css";
import "./ui/styles/jump-touch.css";
import "./ui/styles/jump-replay.css";
import "./ui/styles/pause-menu.css";
import "./ui/styles/menu.css";
import "./ui/styles/update-dialog.css";
import "./ui/styles/more.css";
import "./ui/styles/info.css";
import "./ui/styles/training.css";
import "./ui/styles/settings.css";
import "./ui/styles/setup.css";
import "./ui/styles/competition-edit.css";
import "./ui/styles/challenge.css";
import "./ui/styles/challenge-result.css";
import "./ui/styles/challenge-calendar.css";
import "./ui/styles/replays.css";
import { showFirstLanguage, startChoices } from "./ui/language-loading";
import { startPrivacy } from "./ui/start-privacy";
import { EXTRA_SIGNS, showSignFaces } from "./ui/language-signs";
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
// font and moved later. It speaks the language saved in the settings, or else the browser's, with the signs in the
// font saved there.
async function start(container: Element): Promise<void> {
  const { privacy, showQuestions } = startPrivacy(started);
  const saved = loadSave(detectBackend()).then((save) => save.settings);
  const { language: wanted, signFont } = await startChoices(saved, navigator.languages);
  // Where the files of that language cannot be fetched: the browser's, then English, then Polish. With none of them
  // the note of index.html stays, which offers to load the page again.
  const [shown] = await Promise.all([
    showFirstLanguage([wanted, detectLanguage(navigator.languages), "en", "pl"]),
    // The device's own faces need no file of the game's.
    webFontsReady(document.fonts, undefined, undefined, signFont === "pixel" ? EXTRA_SIGNS[wanted] : undefined),
  ]);
  if (!shown) return;
  showQuestions();
  // Another language than the wanted one is shown where its files are missing: its signs may need a font of their own.
  if (signFont === "pixel" && UI_LANGUAGE !== wanted)
    await webFontsReady(document.fonts, undefined, undefined, EXTRA_SIGNS[UI_LANGUAGE]);
  showSignFaces(UI_LANGUAGE, signFont, document.documentElement.style);
  createRoot(container).render(
    <StrictMode>
      <App diagnostics={diagnostics} privacy={privacy} />
    </StrictMode>,
  );
}
if (browserSupported) void start(root);
