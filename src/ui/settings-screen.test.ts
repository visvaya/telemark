import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS } from "../storage/save-data";
import { LANGUAGE_IDS, LANGUAGE_NAMES } from "../text/language";
import { messages as ja } from "../text/locales/ja";
import { messages as pl } from "../text/locales/pl";
import { setTexts, UI_TEXT } from "../text/ui-text";
import { consentStore } from "../storage/consent-store";
import { memoryBackend } from "../storage/save-store";
import { SettingsScreen } from "./settings-screen";

/** The settings screen as a desktop browser first draws it. */
function screen(): string {
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  vi.stubGlobal("document", { fullscreenElement: null, fullscreenEnabled: false });
  return renderToStaticMarkup(
    createElement(SettingsScreen, {
      privacy: { consent: consentStore(memoryBackend(), () => ""), reports: false, onScreen: () => undefined },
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

describe("the choice of the font of the signs", () => {
  afterEach(() => {
    setTexts("pl", pl);
    vi.unstubAllGlobals();
  });

  it("is under the list of languages in a language with signs the game's fonts lack", () => {
    setTexts("ja", ja);
    const [, second = ""] = screen().match(/<div class="settings-select">.*?<\/select>/gu) ?? [];
    expect(second).toContain(ja.settings.signFont);
    const values = [...second.matchAll(/<option value="([^"]*)"/gu)].map(([, value]) => value);
    expect(values).toEqual(["pixel", "system"]);
  });

  it("is not there in a language the game's own fonts draw", () => {
    expect(screen()).not.toContain(UI_TEXT.settings.signFont);
  });
});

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

describe("the choice of how points are counted", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("stands right below the precision of distances, to the centimetre until changed", () => {
    const shown = screen();
    const { distancePrecision, pointsRule, pointsRuleName, pointsRuleNote } = UI_TEXT.settings;
    expect(shown.indexOf(pointsRule)).toBeGreaterThan(shown.indexOf(distancePrecision));
    expect(shown).toContain(`<option value="centimetre" selected="">${pointsRuleName.centimetre}</option>`);
    expect(shown).toContain(`<option value="dsj2">${pointsRuleName.dsj2}</option>`);
    expect(shown).toContain(pointsRuleNote);
  });
});
