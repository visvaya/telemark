import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS, type Settings } from "../storage/save-data";
import { LANGUAGE_IDS, LANGUAGE_NAMES } from "../text/language";
import { messages as ja } from "../text/locales/ja";
import { messages as pl } from "../text/locales/pl";
import { setTexts, UI_TEXT } from "../text/ui-text";
import { consentStore } from "../storage/consent-store";
import { memoryBackend } from "../storage/save-store";
import type { SettingsSection } from "./settings-folds";
import { SettingsScreen } from "./settings-screen";

/** The settings screen as a browser first draws it, with no section folded. */
function screen(
  settings: Partial<Settings> = {},
  folded: readonly SettingsSection[] = [],
  touch = false,
  fullscreenEnabled = false,
): string {
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: touch && query.includes("pointer: coarse") }));
  vi.stubGlobal("document", { fullscreenElement: null, fullscreenEnabled });
  return renderToStaticMarkup(
    createElement(SettingsScreen, {
      privacy: { consent: consentStore(memoryBackend(), () => ""), reports: false, onScreen: () => undefined },
      settings: { ...DEFAULT_SETTINGS, ...settings },
      onSettings: () => undefined,
      onBack: () => undefined,
      focusOnEntry: false,
      originalSounds: { samples: null, datChosen: false },
      onTestSound: () => undefined,
      languageFailed: false,
      folded: new Set(folded),
      onFold: () => undefined,
    }),
  );
}

/** The part of the screen that shows one section, from its folding heading to the next one. */
function section(shown: string, part: SettingsSection): string {
  const marker = `settings-part-${part}`;
  const start = shown.indexOf(marker);
  if (start === -1) return "";
  const next = shown.indexOf('class="settings-part ', start + marker.length);
  return shown.slice(start, next === -1 ? undefined : next);
}

const selects = (html: string): string[] => [...html.matchAll(/<select.*?<\/select>/gu)].map((match) => match[0]);

/** The select whose accessible name is `name`, with the text of its chosen option. */
function pageChoice(shown: string, name: string): { name: string; selected: string } | null {
  const at = shown.indexOf(`aria-label="${name}"`);
  if (at === -1) return null;
  const open = shown.lastIndexOf("<select", at);
  const close = shown.indexOf("</select>", at);
  if (open === -1 || close === -1) return null;
  const tag = shown.slice(open, close + 9);
  const selected = /<option[^>]*selected=""[^>]*>([^<]*)<\/option>/u.exec(tag)?.[1] ?? "";
  return { name, selected };
}

describe("the choice of the font of the signs", () => {
  afterEach(() => {
    setTexts("pl", pl);
    vi.unstubAllGlobals();
  });

  it("is under the list of languages in a language with signs the game's fonts lack", () => {
    setTexts("ja", ja);
    const lists = selects(section(screen(), "game"));
    expect(lists).toHaveLength(2);
    const fontList = lists[1] ?? "";
    expect(fontList).toContain(ja.settings.signFont);
    const values = [...fontList.matchAll(/<option value="([^"]*)"/gu)].map(([, value]) => value);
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

  it("stands in the section of the game and offers the browser's language, then each language under its own name", () => {
    const [list = ""] = selects(section(screen(), "game"));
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

describe("the sections of the settings", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("all stand open at first", () => {
    const shown = screen();
    for (const name of Object.values(UI_TEXT.settings.sections)) expect(shown).toContain(name);
    expect(shown.match(/aria-expanded="true"/gu)).toHaveLength(6);
  });

  it("stay folded when the game remembers them folded, with their rows out of sight", () => {
    const shown = screen({}, ["sound"]);
    const sound = section(shown, "sound");
    expect(sound).toContain('aria-expanded="false"');
    expect(sound).not.toContain(UI_TEXT.settings.labels.soundSet);
    expect(shown.match(/aria-expanded="true"/gu)).toHaveLength(5);
  });

  it("put each setting in its own section", () => {
    const shown = screen();
    expect(section(shown, "steering")).toContain(UI_TEXT.settings.labels.hints);
    expect(section(shown, "steering")).toContain(UI_TEXT.settings.labels.sensitivity);
    expect(section(shown, "picture")).toContain(UI_TEXT.settings.scenery);
    expect(section(shown, "picture")).toContain(UI_TEXT.settings.scenery);
    expect(section(shown, "sound")).toContain(UI_TEXT.settings.labels.soundSet);
    expect(section(shown, "results")).toContain(UI_TEXT.settings.labels.precision);
    expect(section(shown, "results")).toContain(UI_TEXT.settings.labels.points);
    expect(section(shown, "replays")).toContain(UI_TEXT.settings.labels.recent);
    expect(section(shown, "replays")).toContain(UI_TEXT.settings.labels.maxAge);
    expect(section(shown, "game")).toContain(UI_TEXT.settings.language);
  });
});

describe("the controls of the settings", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("keep a yes or no setting a real switch and a choice of several values a native list", () => {
    const shown = screen();
    expect(shown).toMatch(/<input[^>]*type="checkbox"[^>]*role="switch"[^>]*aria-label="Duch rekordu"[^>]*checked=""/u);
    expect(shown).toMatch(/<label class="row row-select"[^>]*>.*?<select/u);
  });

  it("keeps the notes of the full screen and of a refused tilt mounted while silent", () => {
    const shown = screen({}, [], false, true);
    expect(shown.match(/<p class="note" role="status"><\/p>/gu)).toHaveLength(2);
  });

  it("puts the choice of how points are counted right below the precision of distances", () => {
    const shown = section(screen(), "results");
    const { labels, pointsRuleName, pointsRuleNote } = UI_TEXT.settings;
    expect(shown.indexOf(labels.points)).toBeGreaterThan(shown.indexOf(labels.precision));
    expect(shown).toContain(`<option value="centimetre" selected="">${pointsRuleName.centimetre}</option>`);
    expect(shown).toContain(`<option value="dsj2">${pointsRuleName.dsj2}</option>`);
    expect(shown).toContain(pointsRuleNote);
  });
});

describe("the choices of steering on a touch screen", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("offer tilt or finger and two areas or the whole screen as choices that read their value", () => {
    vi.stubGlobal("DeviceOrientationEvent", Event);
    const shown = screen({}, [], true);
    const tilt = pageChoice(shown, UI_TEXT.settings.leanTilt);
    expect(tilt?.name).toBe(UI_TEXT.settings.leanTilt);
    expect(tilt?.selected).toBe("przechył");
    const finger = screen({ leanControl: "drag" }, [], true);
    const tiltOff = pageChoice(finger, UI_TEXT.settings.leanFinger);
    expect(tiltOff?.name).toBe(UI_TEXT.settings.leanFinger);
    expect(tiltOff?.selected).toBe("palec");
    const touch = pageChoice(finger, UI_TEXT.settings.touchAreaZones);
    expect(touch?.name).toBe(UI_TEXT.settings.touchAreaZones);
    expect(touch?.selected).toBe("dwa pola");
    // They are not switches: only the yes or no settings stay switches.
    expect(finger).not.toMatch(/<input[^>]*role="switch"[^>]*aria-label="Pochylanie"/u);
    expect(finger).not.toMatch(/<input[^>]*role="switch"[^>]*aria-label="Dotyk"/u);
    expect(finger).toMatch(/<input[^>]*role="switch"[^>]*aria-label="Duch rekordu"/u);
  });
});
