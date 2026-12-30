import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { OWN_HILLS } from "../game/hill-choice";
import { isJumpOver, presentationFrame, stepTrainingJump } from "../game/training-session";
import { startTestJump } from "../game/test-support/test-jump";
import { PHASE, notesShownBy } from "../sim/jump-logic";
import type { JumpSimState } from "../sim/jump-sim";
import { makeBot } from "../sim/test-support/synthetic";
import { messages as de } from "../text/locales/de";
import { messages as ja } from "../text/locales/ja";
import { messages as pl } from "../text/locales/pl";
import { setTexts } from "../text/ui-text";
import { FrameBuffer } from "./frame-buffer";
import { VIEW_HEIGHT_PX, drawJumpView, pictureScale, viewWidthFor, type Scenery } from "./jump-view";
import { PLATE_PAD_X, hintsThatFit } from "./jump-view-captions";
import { prompt } from "./jump-view-hud";
import type { ControlScheme } from "./jump-view-model";
import { jumperInPicture } from "./jump-view-scene";
import { SQUARE_PIXEL_WIDTH } from "./scene-layers";
import { hudColour } from "./scene-palette";
import { JAPANESE_GLYPHS } from "./japanese-glyphs";
import { setWideGlyphs, textWidth } from "./pixel-font";
import { fnv } from "./test-support/frame-hash";
import { JUMP_VIEW_HILL_FILES } from "./test-support/jump-view-hills.cases";

/** The narrowest pictures the game draws, in game pixels, and the room a prompt leaves at each side. */
const NARROWEST_PHONE_PX = 256;
const NARROWEST_DESKTOP_PX = 320;
const PROMPT_MARGIN_PX = 2;
/**
 * Several tests here simulate and draw whole jumps: about 1.5 s each alone, but up to 8 s on a slow laptop running
 * the whole suite, past the default limit of 5 s.
 */
const WHOLE_JUMP_TIMEOUT_MS = 30_000;

/** Mean of the colour channels over the whole frame. */
function brightness(fb: FrameBuffer): number {
  let sum = 0;
  for (const p of fb.pixels) sum += (p & 0xff) + ((p >>> 8) & 0xff) + ((p >>> 16) & 0xff);
  return sum / fb.pixels.length;
}

/** The bottom bar (interface). */
function barRows(fb: FrameBuffer): Uint32Array {
  return fb.pixels.slice(fb.width * (VIEW_HEIGHT_PX - 11));
}

/** What the picture is told of a jump on the first own hill, steered by mouse. */
function ownHillModel() {
  const hill = OWN_HILLS[0];
  if (!hill) throw new Error("no hill");
  return {
    profile: hill.profile,
    kPointM: hill.kPointM,
    hillName: hill.name,
    playerName: "GRACZ 1",
    state: startTestJump(hill, 7).state,
    pointsRule: "dsj2",
    hintSpanPx: undefined,
    controls: "mouse",
    frame: 0,
    over: false,
  } as const;
}

describe("jump view", { timeout: WHOLE_JUMP_TIMEOUT_MS }, () => {
  it("fits the logical width to the screen with square pixels", () => {
    expect(viewWidthFor(1920, 1080)).toBe(356);
    expect(viewWidthFor(1280, 800)).toBe(320);
    expect(viewWidthFor(1920, 875)).toBe(439);
    expect(viewWidthFor(2560, 1080)).toBe(474);
    expect(viewWidthFor(3440, 1300)).toBe(480);
    expect(viewWidthFor(390, 844)).toBe(256);
    expect(viewWidthFor(0, 0)).toBe(356);
  });

  it("scales the picture by all the room there is, and never under one device pixel per game pixel", () => {
    expect(pictureScale(5.4)).toBe(5.4);
    expect(pictureScale(3)).toBe(3);
    expect(pictureScale(0.6)).toBe(1);
  });

  it("on touch prompts to land with the right zone, and for the next jump as soon as the notes are up", () => {
    const hill = OWN_HILLS[0];
    if (!hill) throw new Error("no hill");
    let jump = startTestJump(hill, 7);
    const bot = makeBot(
      hill.profile,
      { startFrame: 70, takeoffLeadM: 3, landingHeightM: 2.5, leanPattern: () => 0 },
      () => jump.state,
    );
    const schemes: readonly ControlScheme[] = ["touch", "screen", "tilt", "mouse"];
    /** Every distinct prompt seen in flight and once the notes are up, per control scheme. */
    const inFlight = new Set<string>();
    const notesUpWhileMoving = new Set<string>();
    const withoutHints = new Set<string>();
    for (let f = 0; f < 3000 && !isJumpOver(jump); f++) {
      jump = stepTrainingJump(jump, bot(jump.state.logic.frame + 1));
      const frame = presentationFrame(jump);
      const notesShown = notesShownBy(jump.state.logic, frame);
      const model = {
        profile: hill.profile,
        kPointM: hill.kPointM,
        hillName: hill.name,
        playerName: "GRACZ 1",
        pointsRule: "dsj2" as const,
        hintSpanPx: undefined,
      };
      const flying = jump.state.logic.phase === PHASE.flight;
      for (const controls of schemes) {
        const lines = prompt({ ...model, state: jump.state, controls, frame, over: false }, notesShown);
        if (flying) inFlight.add(`${controls}: ${lines.join(" / ")}`);
        // From the gate to the last note: with the prompts switched off nothing is said at any point.
        const hidden = prompt({ ...model, state: jump.state, controls, frame, over: false, hints: false }, notesShown);
        withoutHints.add(hidden.join(" / "));
        if (notesShown) notesUpWhileMoving.add(`${controls}: ${lines.join(" / ")}`);
      }
    }
    expect([...inFlight]).toEqual([
      "touch: PRZECIĄGAJ W POLU L: POCHYLENIE / P TUŻ NAD ZIEMIĄ: TELEMARK / SZYBKO ZNOWU P: WĄSKI TELEMARK / L+P: NA DWIE NOGI",
      "screen: PRZESUWAJ KCIUK: POCHYLENIE / DRUGI KCIUK NAD ZIEMIĄ: TELEMARK / SZYBKO ZNOWU: WĄSKI TELEMARK / DWA KCIUKI NARAZ: NA DWIE NOGI",
      "tilt: PRZECHYLAJ TELEFON: POCHYLENIE / KCIUK TUŻ NAD ZIEMIĄ: TELEMARK / SZYBKO DRUGI: WĄSKI TELEMARK / DWA KCIUKI NARAZ: NA DWIE NOGI",
      "mouse: MYSZ: POCHYLENIE / PRZYCISK TUŻ NAD ZIEMIĄ: TELEMARK / SZYBKO DRUGI PRZYCISK: WĄSKI TELEMARK / OBA NARAZ: NA DWIE NOGI",
    ]);
    // A player who knows the game can switch the prompts off.
    expect([...withoutHints]).toEqual([""]);
    // Every line fits the narrowest picture its way of playing has: a phone held upright, a small window.
    for (const seen of [...inFlight, ...notesUpWhileMoving]) {
      const [controls = "", ...rest] = seen.split(": ");
      const widest = controls === "mouse" ? NARROWEST_DESKTOP_PX : NARROWEST_PHONE_PX;
      for (const line of rest.join(": ").split(" / ")) {
        expect(textWidth(line), `"${line}" on ${controls}`).toBeLessThanOrEqual(widest - 2 * PROMPT_MARGIN_PX);
      }
    }
    // The notes are up while the jumper is still sliding out: that is when the next jump can already start.
    expect([...notesUpWhileMoving]).toEqual(["touch: ", "screen: ", "tilt: ", "mouse: "]);
  });

  it("leaves the finished jump to the screen's buttons, without a caption on the picture", () => {
    const model = { ...ownHillModel(), over: true } as const;
    expect(prompt(model, true)).toEqual([]);
  });

  it("asks a replay of a challenge jump to go on instead of jumping again", () => {
    const model = { ...ownHillModel(), onwards: true } as const;
    expect(prompt(model, true)).toEqual([]);
    const replay = { speedLabel: "1x", paused: false, menuAtEnd: false };
    expect(prompt({ ...model, replay }, true)[1]).toBe("KLIKNIJ: DALEJ   ESC: MENU");
  });

  it("leaves the replay's lines off the picture where its controls stand over it", () => {
    const model = { ...ownHillModel(), replay: { speedLabel: "1x", paused: false, menuAtEnd: false } } as const;
    expect(prompt(model, true).length).toBe(2);
    expect(prompt({ ...model, replayCaption: false }, true)).toEqual([]);
  });

  it("moves the scenery of a held jump by its own clock", () => {
    const model = { ...ownHillModel(), frame: 64, scenery: { lighting: "day", snowfall: true, fog: false } } as const;
    const drawn = (sceneFrame?: number) => {
      const fb = new FrameBuffer(320, VIEW_HEIGHT_PX);
      drawJumpView(fb, sceneFrame === undefined ? model : { ...model, sceneFrame });
      return fnv(new Uint8ClampedArray(fb.pixels.buffer));
    };
    expect(drawn(64)).toBe(drawn());
    expect(drawn(264)).not.toBe(drawn());
  });

  it("shows no judges' notes after a disqualification", () => {
    const hill = OWN_HILLS[0];
    if (!hill) throw new Error("no hill");
    // Nobody presses start: the countdown runs out and the jump is disqualified.
    let jump = startTestJump(hill, 5);
    for (let f = 0; f < 3000 && jump.framesAfterEnd < 50; f++)
      jump = stepTrainingJump(jump, { left: false, right: false, dy: 0 });
    expect(jump.state.logic.finished).toBe(true);
    expect(jump.state.logic.distanceM).toBe(0);
    const fb = new FrameBuffer(356, VIEW_HEIGHT_PX);
    const model = {
      profile: hill.profile,
      kPointM: hill.kPointM,
      hillName: hill.name,
      playerName: "GRACZ 1",
      state: jump.state,
      pointsRule: "dsj2" as const,
      hintSpanPx: undefined,
    };
    drawJumpView(fb, { ...model, controls: "mouse", frame: presentationFrame(jump), over: true });
    // The column of notes under the wind box: no note box (the boxes' dark fill) in it.
    const column: number[] = [];
    for (let y = 57; y < 57 + 5 * 12; y++) {
      for (let x = fb.width - 31; x < fb.width - 4; x++) column.push(fb.pixels[y * fb.width + x] ?? 0);
    }
    expect(column.includes(hudColour(0x08))).toBe(false);
  });

  it("darkens the scenery at night but keeps the interface colours", () => {
    const hill = OWN_HILLS[0];
    if (!hill) throw new Error("no hill");
    const jump = startTestJump(hill, 9);
    const base = {
      profile: hill.profile,
      kPointM: hill.kPointM,
      hillName: hill.name,
      playerName: "GRACZ 1",
      state: jump.state,
      pointsRule: "dsj2" as const,
      hintSpanPx: undefined,
    };
    const draw = (scenery: Scenery) => {
      const fb = new FrameBuffer(356, VIEW_HEIGHT_PX);
      drawJumpView(fb, { ...base, controls: "mouse", frame: 1, over: false, scenery });
      return fb;
    };
    const day = draw({ lighting: "day", snowfall: false, fog: false });
    const night = draw({ lighting: "night", snowfall: false, fog: false });
    expect(brightness(night)).toBeLessThan(brightness(day) * 0.75);
    // The interface is the same at any time of day.
    expect(barRows(night)).toEqual(barRows(day));
  });

  it("draws no hint and no empty plate where the Polish words are wider than the space between the touch areas", () => {
    for (const state of gateAndFlight()) {
      const model = { ...ownHillModel(), controls: "touch", state, hintSpanPx: { left: 137, right: 195 } } as const;
      const shown = new FrameBuffer(356, VIEW_HEIGHT_PX);
      const hidden = new FrameBuffer(356, VIEW_HEIGHT_PX);
      drawJumpView(shown, model);
      drawJumpView(hidden, { ...model, hints: false });
      expect(shown.pixels).toEqual(hidden.pixels);
    }
  });

  it("counts the last five seconds on a plate on the gate, with the line on starting under it", () => {
    const model = ownHillModel();
    const start = model.state;
    const draw = (startCountdown: number) => {
      const state = { ...start, logic: { ...start.logic, startCountdown } };
      const fb = new FrameBuffer(356, VIEW_HEIGHT_PX);
      drawJumpView(fb, { ...model, state, controls: "mouse", frame: start.logic.frame, over: false });
      return fnv(fb.bytes);
    };
    // No number before the last five seconds, then each second changes the plate, and zero leaves it again.
    expect(draw(7)).toBe(draw(6));
    expect(draw(5)).not.toBe(draw(6));
    expect(draw(4)).not.toBe(draw(5));
    expect(draw(1)).not.toBe(draw(0));
  });

  it("writes the distance in the bar as measured, or cut down to half metres when asked", () => {
    const model = ownHillModel();
    const start = model.state;
    const bar = (distanceM: number, halfMetres: boolean) => {
      const state = { ...start, logic: { ...start.logic, finished: true, distanceM, landedFrame: 0 } };
      const fb = new FrameBuffer(356, VIEW_HEIGHT_PX);
      drawJumpView(fb, { ...model, state, controls: "mouse", frame: 600, over: true, halfMetres });
      return fnv(new Uint8ClampedArray(barRows(fb).buffer));
    };
    expect(bar(91.37, false)).not.toBe(bar(91.5, false));
    expect(bar(91.37, false)).not.toBe(bar(91.37, true));
    expect(bar(91.99, true)).toBe(bar(91.5, true));
    expect(bar(91.49, true)).not.toBe(bar(91.5, true));
  });
});

describe("the own hills' jump view tests", () => {
  it("are split among exactly the files that take a share each, so no hill is left out", () => {
    const here = fileURLToPath(new URL(".", import.meta.url));
    const files = readdirSync(here).filter((name) => /^jump-view\.hills-\d+\.test\.ts$/.test(name));
    const expected = Array.from({ length: JUMP_VIEW_HILL_FILES }, (_v, i) => `jump-view.hills-${i + 1}.test.ts`);
    expect(files.toSorted()).toEqual(expected.toSorted());
  });
});

/** A state on the gate and one early in flight, of a jump on the first own hill. */
function gateAndFlight(): JumpSimState[] {
  const hill = OWN_HILLS[0];
  if (!hill) throw new Error("no hill");
  let jump = startTestJump(hill, 7);
  const gate = jump.state;
  const bot = makeBot(
    hill.profile,
    { startFrame: 70, takeoffLeadM: 3, landingHeightM: 2.5, leanPattern: () => 0 },
    () => jump.state,
  );
  while (jump.state.logic.phase !== PHASE.flight && !isJumpOver(jump)) {
    jump = stepTrainingJump(jump, bot(jump.state.logic.frame + 1));
  }
  return [gate, jump.state];
}

/** The columns and the first row in which the two pictures differ. */
function changedArea(a: FrameBuffer, b: FrameBuffer): { left: number; right: number; top: number } {
  const changed = [...a.pixels.keys()].filter((i) => a.pixels[i] !== b.pixels[i]);
  const columns = changed.map((i) => i % a.width);
  expect(changed.length, "drawn hints").toBeGreaterThan(0);
  return {
    left: Math.min(...columns),
    right: Math.max(...columns),
    top: Math.floor(Math.min(...changed) / a.width),
  };
}

describe("hintsThatFit", () => {
  const hints = ["AAA BBB CCC", "DDD EEE FFF", "GGG HHH III"];
  const oneWordPx = textWidth("AAA") + 2;

  it("leaves out whole hints from the last one on", () => {
    expect(hintsThatFit(hints, oneWordPx, 8)).toEqual(["AAA", "BBB", "CCC", "DDD", "EEE", "FFF"]);
    expect(hintsThatFit(hints, oneWordPx, 9)).toHaveLength(9);
  });

  it("shows nothing where not even the first hint fits", () => {
    expect(hintsThatFit(hints, -4, 8)).toEqual([]);
  });

  it("leaves out a hint with a word wider than the columns, and every hint after it", () => {
    const widthPx = textWidth("AAAA") + 2;
    expect(hintsThatFit(["AAAA BBBB", "CCCCCCCCC", "DDDD"], widthPx, 8)).toEqual(["AAAA", "BBBB"]);
    expect(hintsThatFit(["CCCCCCCCC", "DDDD"], widthPx, 8)).toEqual([]);
    expect(hintsThatFit(["PRZECIĄGAJ"], textWidth("PRZECIĄGAJ") - 1, 8)).toEqual([]);
    expect(hintsThatFit(["POCHYLENIE"], textWidth("POCHYLENIE") - 1, 8)).toEqual([]);
  });

  it.each([
    ["Japanese", "あいうえお", ["あい", "うえ", "お"]],
    ["Chinese", "中文中文中", ["中文", "中文", "中"]],
  ])("breaks %s between characters", (_language, text, lines) => {
    setWideGlyphs(JAPANESE_GLYPHS);
    try {
      expect(hintsThatFit([text], textWidth("あい") + 2, 8)).toEqual(lines);
    } finally {
      setWideGlyphs({});
    }
  });

  it("keeps the seconds on the gate at 568 x 320 when the line after them is left out", () => {
    const columns = 195 - 137 - 2 * PLATE_PAD_X;
    const timed = pl.hud.startIn(5);
    expect(hintsThatFit([timed, pl.hud.prompts.touch.start], columns, 8).join(" ")).toBe(timed);
  });
});

describe("hints between the touch areas of a phone held sideways", { timeout: WHOLE_JUMP_TIMEOUT_MS }, () => {
  // Picture width and the free columns between the areas in a window of 844 x 390, of 667 x 375, 640 x 360 and 568 x 320.
  const phones = [
    { widthPx: 433, hintSpanPx: { left: 111, right: 302 } },
    { widthPx: 356, hintSpanPx: { left: 115, right: 219 } },
    // 640 x 360.
    { widthPx: 356, hintSpanPx: { left: 120, right: 213 } },
    // 568 x 320, where the words of the Polish hints are wider than the free columns: see the test above.
    { widthPx: 356, hintSpanPx: { left: 137, right: 195 }, tooNarrowIn: "pl" },
  ];

  it.each([
    ["pl", pl],
    ["de", de],
    ["ja", ja],
  ] as const)("keeps the start line and the flight hints inside the free columns, in %s", (language, messages) => {
    setTexts(language, messages);
    // Without its glyphs the font draws Japanese as narrow placeholders.
    setWideGlyphs(language === "ja" ? JAPANESE_GLYPHS : {});
    for (const { widthPx, hintSpanPx } of phones.filter((phone) => phone.tooNarrowIn !== language)) {
      for (const state of gateAndFlight()) {
        const model = { ...ownHillModel(), controls: "touch", state, hintSpanPx } as const;
        const shown = new FrameBuffer(widthPx, VIEW_HEIGHT_PX);
        const hidden = new FrameBuffer(widthPx, VIEW_HEIGHT_PX);
        drawJumpView(shown, model);
        drawJumpView(hidden, { ...model, hints: false });
        const area = changedArea(shown, hidden);
        expect(area.left).toBeGreaterThanOrEqual(hintSpanPx.left);
        expect(area.right).toBeLessThan(hintSpanPx.right);
        // Below the skis of the jumper in the air.
        expect(area.top).toBeGreaterThan(jumperInPicture(widthPx, SQUARE_PIXEL_WIDTH).y + 11);
      }
    }
    setTexts("pl", pl);
    setWideGlyphs({});
  });
});
