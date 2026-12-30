import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { OWN_HILLS } from "../game/hill-choice";
import { startTestJump } from "../game/test-support/test-jump";
import { formatDecimal, formatDistance } from "../text/decimal";
import { PHASE } from "../sim/jump-logic";
import { LANGUAGE_IDS, type LanguageId } from "../text/language";
import type { Messages } from "../text/messages";
import { setTexts, UI_TEXT } from "../text/ui-text";
import { FrameBuffer } from "./frame-buffer";
import { JAPANESE_GLYPHS } from "./japanese-glyphs";
import { BAR_HEIGHT_PX, INK, drawBar } from "./jump-view-hud";
import { setWideGlyphs, textWidth } from "./pixel-font";
import { hudColour } from "./scene-palette";
import { VIEW_MIN_WIDTH_PX } from "./view-size";

const hill = OWN_HILLS[0];
const WIDTH_PX = 356;
const HEIGHT_PX = 200;

/** The state a jump starts in, moved into the air at some 100 km/h or to the end of the jump. */
function stateOf(moment: "gate" | "flight" | "landed") {
  if (!hill) throw new Error("no hill");
  const start = startTestJump(hill, 1).state;
  if (moment === "gate") return start;
  if (moment === "flight") {
    const jumper = { ...start.jumper, airborne: false, speedMPerS: 28 };
    return { ...start, jumper, logic: { ...start.logic, phase: PHASE.flight } };
  }
  return { ...start, logic: { ...start.logic, phase: PHASE.outrun, finished: true, distanceM: 100.37 } };
}

/** The bar at the foot of the picture, with a name that has every accent above and every ogonek below. */
function barWith(
  playerName: string,
  moment: "gate" | "flight" | "landed" = "gate",
  widthPx: number = WIDTH_PX,
): { fb: FrameBuffer; top: number } {
  if (!hill) throw new Error("no hill");
  const fb = new FrameBuffer(widthPx, HEIGHT_PX);
  const top = HEIGHT_PX - BAR_HEIGHT_PX;
  const model = {
    profile: hill.profile,
    kPointM: hill.kPointM,
    hillName: hill.name,
    playerName,
    state: stateOf(moment),
    pointsRule: "dsj2" as const,
    hintSpanPx: undefined,
    controls: "mouse" as const,
    frame: 1,
    over: false,
  };
  drawBar(fb, model, top, false);
  return { fb, top };
}

const row = (fb: FrameBuffer, y: number): number[] => Array.from(fb.pixels.subarray(y * fb.width, (y + 1) * fb.width));

const CATALOGS = import.meta.glob<{ messages: Messages }>("../text/locales/*.ts", { eager: true });

function use(language: LanguageId): void {
  const catalog = CATALOGS[`../text/locales/${language}.ts`];
  if (!catalog) throw new Error(`no catalog of ${language}`);
  setTexts(language, catalog.messages);
}

/** The narrowest picture of the game, where the bar has the least room. */
const narrowBar = (name: string, moment: "flight" | "landed") => barWith(name, moment, VIEW_MIN_WIDTH_PX).fb.pixels;

/** The narrowest bar's columns from `fromPx` to its right edge. */
function rightOf(fromPx: number, name: string, moment: "flight" | "landed"): number[][] {
  const { fb, top } = barWith(name, moment, VIEW_MIN_WIDTH_PX);
  return Array.from({ length: BAR_HEIGHT_PX }, (_, y) => row(fb, top + y).slice(fromPx));
}

/** The distance after a jump as written on the narrowest bar, and whether a gap stands before it. */
function distanceOf(name: string, widthPx: number): { written: number[][]; clear: boolean } {
  const rows = rightOf(0, name, "landed").slice(1, -1);
  const fill = hudColour(0x05);
  const last = Math.max(...rows.map((pixels) => pixels.slice(0, -1).findLastIndex((p) => p !== fill)));
  const from = last + 1 - widthPx;
  return {
    written: rows.map((pixels) => pixels.slice(from, last + 1)),
    clear: rows.every((pixels) => pixels.slice(from - 3, from).every((p) => p === fill)),
  };
}

/** As many characters as the longest name there is: that of a jumper in a replay of the original. */
const LONGEST_NAME = "W".repeat(25);
/** As many characters as have room before the distance on the narrowest picture, without the round. */
const FITTING_NAME = "W".repeat(18);

describe.each(LANGUAGE_IDS)("the name in the bar in %s", (language) => {
  beforeAll(() => {
    use(language);
    setWideGlyphs(JAPANESE_GLYPHS);
  });
  afterAll(() => {
    use("pl");
    setWideGlyphs({});
  });

  it.each([1, 2])("stays clear of the distance and of the speed, however long, in round %i", (round) => {
    const name = UI_TEXT.competition.hudName(LONGEST_NAME, round);
    // The distance stands after the name; the speed ends at the right edge of the bar.
    const widthPx = textWidth(UI_TEXT.hud.distance(formatDistance(100.37, false)));
    const beside = distanceOf(name, widthPx);
    expect(beside.written).toEqual(distanceOf("", widthPx).written);
    expect(beside.clear).toBe(true);
    const speedLeftPx = VIEW_MIN_WIDTH_PX - 5 - textWidth(UI_TEXT.hud.speed("100.8"));
    expect(rightOf(speedLeftPx, name, "flight")).toEqual(rightOf(speedLeftPx, "", "flight"));
  });

  it("has room for every reason of a disqualification left of its points", () => {
    // The lowest a disqualified jump gets on the largest hill, written to the hundredth.
    const points = UI_TEXT.hud.points(formatDecimal(-240, 2));
    for (const reason of Object.values(UI_TEXT.disqualificationReasons)) {
      const widthPx = textWidth(UI_TEXT.hud.disqualified(reason)) + 5 + textWidth(points);
      expect(widthPx).toBeLessThanOrEqual(VIEW_MIN_WIDTH_PX - 10);
    }
  });

  it("keeps the round while it has room, drops it next, and cuts the name last", () => {
    expect(narrowBar(UI_TEXT.competition.hudName("ADA", 1), "flight")).not.toEqual(narrowBar("ADA", "flight"));
    for (const round of [1, 2]) {
      const name = UI_TEXT.competition.hudName(FITTING_NAME, round);
      expect(narrowBar(name, "flight")).toEqual(narrowBar(FITTING_NAME, "flight"));
    }
    expect(narrowBar(LONGEST_NAME, "flight")).toEqual(narrowBar(`${"W".repeat(17)}\u2026`, "flight"));
  });
});

describe("the bar of the picture", () => {
  it("has the original's edges: both sides, two lighter top corners, bottom corners as the sides", () => {
    const { fb, top } = barWith("");
    const last = HEIGHT_PX - 1;
    for (const x of [0, WIDTH_PX - 1]) {
      expect(fb.pixels[top * WIDTH_PX + x]).toBe(hudColour(0x0f));
      for (let y = top + 1; y <= last; y++) expect(fb.pixels[y * WIDTH_PX + x]).toBe(hudColour(0x0a));
    }
    expect(
      row(fb, top)
        .slice(1, -1)
        .every((p) => p === hudColour(0x11)),
    ).toBe(true);
    expect(
      row(fb, last)
        .slice(1, -1)
        .every((p) => p === hudColour(0x08)),
    ).toBe(true);
    // With no name the columns next to the sides hold no text, only the fill.
    for (let y = top + 1; y < last; y++) {
      for (const p of [...row(fb, y).slice(1, 5), ...row(fb, y).slice(-5, -1)]) expect(p).toBe(hudColour(0x05));
    }
  });
  it("holds Polish capitals with their accents and ogonki inside it, under its top line", () => {
    const { fb, top } = barWith("ŚĆŃÓŹŻ ĄĘŁ");
    // Nothing above the bar, and its top line unbroken: an accent would show over the picture.
    for (let y = 0; y < top; y++) expect(row(fb, y).every((p) => p === 0)).toBe(true);
    expect(
      row(fb, top)
        .slice(1, -1)
        .every((p) => p === hudColour(0x11)),
    ).toBe(true);
    // The name is drawn, down to its lowest row (the ogonki) inside the picture.
    // The name's colours: the bar's ramp, from its edges to its body.
    const ink = new Set(Array.from({ length: 8 }, (_, i) => hudColour(INK.bar - 6 + i)));
    const yellowRows = Array.from({ length: BAR_HEIGHT_PX }, (_, i) => top + i).filter((y) =>
      row(fb, y).some((p) => ink.has(p)),
    );
    expect(yellowRows.length).toBeGreaterThan(0);
    expect(Math.max(...yellowRows)).toBeLessThan(HEIGHT_PX);
    expect(Math.min(...yellowRows)).toBeGreaterThan(top);
  });
});
