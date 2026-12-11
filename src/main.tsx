import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./ui/fonts.css";
import { diagnosticsRequested } from "./game/diagnostics";
import { App } from "./ui/app";
import "./ui/app.css";
import { webFontsReady } from "./ui/web-fonts";

const root = document.getElementById("root");
if (!root) {
  throw new Error("Missing #root element");
}
// Read once: the diagnostics are a property of the page load, not a setting.
const diagnostics = diagnosticsRequested(window.location.search);
// A browser too old for the game has a note in place of it (the script in index.html) and the game stays away,
// rather than run until the first missing feature.
const browserSupported = !document.documentElement.hasAttribute("data-unsupported-browser");
// The first screen is drawn once its fonts can be, so nothing is laid out in the fallback font and moved later.
if (browserSupported) {
  void webFontsReady(document.fonts).then(() => {
    createRoot(root).render(
      <StrictMode>
        <App diagnostics={diagnostics} />
      </StrictMode>,
    );
  });
}
