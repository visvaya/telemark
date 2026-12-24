import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS } from "../storage/save-data";
import { LANGUAGE_IDS, LANGUAGE_NAMES } from "../text/language";
import { UI_TEXT } from "../text/ui-text";
import { SettingsScreen } from "./settings-screen";

/** The settings screen as a desktop browser first draws it. */
function screen(): string {
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  vi.stubGlobal("document", { fullscreenElement: null, fullscreenEnabled: false });
  return renderToStaticMarkup(
    createElement(SettingsScreen, {
      settings: DEFAULT_SETTINGS,
      onSettings: () => undefined,
      onBack: () => undefined,
      focusOnEntry: false,
      originalSounds: { samples: null, datChosen: false },
      onTestSound: () => undefined,
      languageFailed: false,
    }),
  );
}

describe("the choice of the language", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("comes first and offers the browser's language, then each language under its own name and marked as such", () => {
    const [list = ""] = /<select.*?<\/select>/u.exec(screen()) ?? [];
    const options = [...list.matchAll(/<option([^>]*)>([^<]*)<\/option>/gu)].map(([, attributes = "", name]) => [
      /value="([^"]*)"/u.exec(attributes)?.[1],
      /lang="([^"]*)"/u.exec(attributes)?.[1],
      name,
    ]);
    expect(options).toEqual([
      ["auto", undefined, UI_TEXT.settings.languageAuto],
      ...LANGUAGE_IDS.map((id) => [id, id, LANGUAGE_NAMES[id]]),
    ]);
  });
});
