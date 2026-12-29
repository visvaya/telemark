import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS } from "../storage/save-data";
import { UI_TEXT } from "../text/ui-text";
import { JumpMenu } from "./jump-menu";
import { splitRowText } from "./row-text";
import { replayStart } from "./jump-replay";

const nothing = () => undefined;
const PROPS: ComponentProps<typeof JumpMenu> = {
  panel: "menu",
  onPanel: nothing,
  headingRef: { current: null },
  menuOpen: true,
  resumeRef: { current: null },
  touch: false,
  controls: "mouse",
  hills: [],
  records: {},
  onPickHill: nothing,
  onResume: nothing,
  onAgain: nothing,
  settings: { ...DEFAULT_SETTINGS, ownVolume: 70, originalVolume: 40 },
  onSettings: nothing,
  sounds: { original: null, onTest: nothing },
  tiltOn: false,
  onToggleTilt: nothing,
  tiltNote: "",
  tiltQuestion: false,
  onTiltAnswer: nothing,
  tiltYesRef: { current: null },
  onExit: nothing,
  contest: false,
  abandon: null,
  replay: null,
  computerJump: false,
  replayAvailable: false,
  onWatchReplay: nothing,
  onReplaySpeed: nothing,
  onReplayFromStart: nothing,
  onReplayEnd: nothing,
  onOtherReplay: nothing,
  onKeepLast: nothing,
  keepNote: "",
  offline: null,
};

/** The menu over the jump as a desktop browser first draws it. */
function menu(changes: Partial<ComponentProps<typeof JumpMenu>>, fullscreenEnabled = false): string {
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  vi.stubGlobal("document", { fullscreenElement: null, fullscreenEnabled });
  return renderToStaticMarkup(createElement(JumpMenu, { ...PROPS, ...changes }));
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the volume in the menu of the jump", () => {
  it("is that of the game's own sounds, with the button that plays it, in training and in a competition", () => {
    for (const contest of [false, true]) {
      const shown = menu({ contest });
      expect(shown).toContain(`aria-label="${UI_TEXT.settings.ownVolumeGroup}"`);
      expect(shown).toContain(UI_TEXT.settings.volume(70));
      expect(shown).toContain(UI_TEXT.settings.volumeTest);
    }
  });

  it("is that of the original's sounds while they play", () => {
    const original = { samples: new Map(), volume: 40, improved: true };
    const shown = menu({ sounds: { original, onTest: nothing } });
    expect(shown).toContain(`aria-label="${UI_TEXT.settings.originalVolumeGroup}"`);
    expect(shown).toContain(UI_TEXT.settings.volume(40));
    expect(shown).not.toContain(UI_TEXT.settings.ownVolumeGroup);
  });

  it("is left out while the sound is off, when its button would play nothing", () => {
    const shown = menu({ settings: { ...PROPS.settings, sound: false } });
    const { label, value } = splitRowText(UI_TEXT.settings.soundOff);
    expect(shown).toContain(`<span>${label}</span>`);
    expect(shown).toContain(`<span class="row-value">${value}</span>`);
    expect(shown).not.toContain(UI_TEXT.settings.ownVolumeGroup);
    expect(shown).not.toContain(UI_TEXT.settings.volumeTest);
  });
});

describe("the status of the full screen in the menu", () => {
  it("stays mounted while it has nothing to say", () => {
    expect(menu({}, true)).toContain('<p class="note" role="status"></p>');
  });
});

describe("the keys in the menu of the jump", () => {
  it("stand at the right end of their rows on a computer, small and white", () => {
    const shown = menu({});
    expect(shown).toContain(`<span class="row-value row-key">${UI_TEXT.jumpScreen.resumeKey}</span>`);
    expect(shown).toContain(`<span class="row-value row-key">${UI_TEXT.jumpScreen.againKey}</span>`);
    expect(shown).toContain(`<span class="row-value row-key">${UI_TEXT.jumpScreen.watchKey}</span>`);
    expect(shown).toContain(`<span class="row-value row-key">${UI_TEXT.jumpScreen.keepKey}</span>`);
  });

  it("are not shown on a touch screen", () => {
    const shown = menu({ touch: true });
    expect(shown).not.toContain("row-key");
    expect(shown).not.toContain(UI_TEXT.jumpScreen.resumeKey);
    expect(shown).not.toContain(UI_TEXT.jumpScreen.againKey);
  });
});

describe("the switch of the replay's slider", () => {
  it("is in the menu of the player's replay", () => {
    const { label, value } = splitRowText(UI_TEXT.settings.replays.sliderOn);
    const shown = menu({ replay: replayStart("own") });
    expect(shown).toContain(`<span>${label}</span>`);
    expect(shown).toContain(`<span class="row-value">${value}</span>`);
  });

  it("is left out of the menu of a watched computer jump, which has no slider", () => {
    expect(menu({ replay: replayStart("original"), computerJump: true })).not.toContain(
      UI_TEXT.settings.replays.sliderOn,
    );
  });
});
