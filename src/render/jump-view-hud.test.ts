import { describe, expect, it } from "vitest";
import type { DisqualificationRule } from "../game/competition";
import { OWN_HILLS } from "../game/hill-choice";
import { startTestJump } from "../game/test-support/test-jump";
import { PHASE } from "../sim/jump-logic";
import type { JumpSimState } from "../sim/jump-sim";
import { formatDecimal } from "../text/decimal";
import { UI_TEXT } from "../text/ui-text";
import { FrameBuffer } from "./frame-buffer";
import { BAR_HEIGHT_PX, INK, drawBar, drawStartLight, drawWindBox } from "./jump-view-hud";
import { textWidth } from "./pixel-font";
import { hudColour } from "./scene-palette";
import { VIEW_HEIGHT_PX, VIEW_MIN_WIDTH_PX } from "./view-size";

const WIDTH_PX = 356;
const HEIGHT_PX = 200;

function gateState(): JumpSimState {
  const hill = OWN_HILLS[0];
  if (!hill) throw new Error("no hill");
  return startTestJump(hill, 1).state;
}

function withLogic(s: JumpSimState, logic: Partial<JumpSimState["logic"]>): JumpSimState {
  return { ...s, logic: { ...s.logic, ...logic } };
}

/** Pixels of a colour in a rectangle of the picture. */
function count(fb: FrameBuffer, colour: number, x0: number, y0: number, x1: number, y1: number): number {
  let n = 0;
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) if (fb.pixels[y * fb.width + x] === colour) n++;
  }
  return n;
}

describe("the start light", () => {
  // Left of the wind box: 16 columns, the red lamp in rows 5..14, the green one in rows 17..26.
  const left = WIDTH_PX - 4 - 29 - 4 - 16;
  const lit = (s: JumpSimState) => {
    const fb = new FrameBuffer(WIDTH_PX, HEIGHT_PX);
    drawStartLight(fb, s);
    const red = count(fb, hudColour(0x48), left, 5, left + 16, 15) > 0;
    const green = count(fb, hudColour(0x56), left, 17, left + 16, 27) > 0;
    const shown = count(fb, hudColour(0x08), left, 3, left + 16, 29) > 0;
    return { red, green, shown };
  };

  it("is red before the countdown starts and green once it runs", () => {
    const s = gateState();
    expect(lit(withLogic(s, { frame: 10, startCountdown: 16 }))).toEqual({ red: true, green: false, shown: true });
    expect(lit(withLogic(s, { frame: 40, startCountdown: 15 }))).toEqual({ red: false, green: true, shown: true });
  });

  it("blinks green in the last ten seconds and turns red when the time is up", () => {
    const s = gateState();
    expect(lit(withLogic(s, { frame: 70 * 10 + 10, startCountdown: 10 })).green).toBe(true);
    expect(lit(withLogic(s, { frame: 70 * 10 + 30, startCountdown: 10 })).green).toBe(false);
    expect(lit(withLogic(s, { frame: 1200, startCountdown: -1 }))).toEqual({ red: true, green: false, shown: true });
  });

  it("is gone once the jumper starts", () => {
    const s = gateState();
    expect(lit(withLogic(s, { frame: 90, startCountdown: 14, phase: PHASE.inrun })).shown).toBe(false);
  });
});

describe("the wind box", () => {
  it("draws the arrow as the original does: a positive cross component points down the screen", () => {
    const s = gateState();
    const fb = new FrameBuffer(WIDTH_PX, HEIGHT_PX);
    // Karpacz at frame 10 of its replay: the original's arrow points down and to the left.
    drawWindBox(fb, { ...s, wind: { ...s.wind, indicatorDirectionRad: 2.306, speedMPerS: 1.2 } });
    const cx = WIDTH_PX - 4 - 29 + 13;
    const cy = 3 + 8;
    const arrow = hudColour(0x47);
    const lowerLeft = count(fb, arrow, cx - 12, cy + 2, cx - 4, cy + 8);
    const upperLeft = count(fb, arrow, cx - 12, cy - 8, cx - 4, cy - 2);
    expect(lowerLeft).toBeGreaterThan(0);
    expect(upperLeft).toBe(0);
  });
});

describe("the bar of a disqualified jump", () => {
  const state = gateState();
  const model = (
    phase: number,
    contestDisqualification?: DisqualificationRule,
    playerName = "GRACZ 1",
    points = -199.2,
  ) => {
    const hill = OWN_HILLS[0];
    if (!hill) throw new Error("no hill");
    return {
      profile: hill.profile,
      kPointM: hill.kPointM,
      hillName: hill.name,
      playerName,
      state: withLogic(state, { finished: true, distanceM: 0, points, phase }),
      pointsRule: "dsj2" as const,
      hintSpanPx: undefined,
      controls: "mouse" as const,
      frame: 1,
      over: true,
      ...(contestDisqualification === undefined ? {} : { contestDisqualification }),
    };
  };
  const image = (
    phase: number,
    rule?: DisqualificationRule,
    width: number = WIDTH_PX,
    playerName = "GRACZ 1",
    points = -199.2,
  ): FrameBuffer => {
    const fb = new FrameBuffer(width, VIEW_HEIGHT_PX);
    drawBar(fb, model(phase, rule, playerName, points), HEIGHT_PX - BAR_HEIGHT_PX, false);
    return fb;
  };
  const nameInk = new Set(Array.from({ length: 13 }, (_, i) => hudColour(INK.bar - 6 + i)));
  const warningInk = new Set(Array.from({ length: 13 }, (_, i) => hudColour(INK.warning - 6 + i)));
  const nameShown = (fb: FrameBuffer, playerName = "GRACZ 1"): boolean => {
    for (let y = HEIGHT_PX - BAR_HEIGHT_PX; y < HEIGHT_PX; y++) {
      for (let x = 5; x < 5 + textWidth(playerName); x++) {
        if (nameInk.has(fb.pixels[y * fb.width + x] ?? -1)) return true;
      }
    }
    return false;
  };
  const warningShown = (fb: FrameBuffer): boolean => {
    for (let y = HEIGHT_PX - BAR_HEIGHT_PX; y < HEIGHT_PX; y++) {
      for (let x = 0; x < fb.width; x++) if (warningInk.has(fb.pixels[y * fb.width + x] ?? -1)) return true;
    }
    return false;
  };
  const warningInsideMargins = (fb: FrameBuffer): boolean => {
    for (let y = HEIGHT_PX - BAR_HEIGHT_PX; y < HEIGHT_PX; y++) {
      for (let x = 0; x < fb.width; x++) {
        if (x >= 5 && x < fb.width - 5) continue;
        if (warningInk.has(fb.pixels[y * fb.width + x] ?? -1)) return false;
      }
    }
    return true;
  };

  it("draws the points at the right edge, where they stay whatever the reason says", () => {
    const value = UI_TEXT.hud.points(formatDecimal(-199.2, 1));
    for (const width of [WIDTH_PX, VIEW_MIN_WIDTH_PX]) {
      const from = width - 5 - textWidth(value);
      const field = (fb: FrameBuffer): number[][] =>
        Array.from({ length: BAR_HEIGHT_PX }, (_, i) => {
          const y = HEIGHT_PX - BAR_HEIGHT_PX + i;
          return Array.from(fb.pixels.subarray(y * width + from, (y + 1) * width));
        });
      const early = field(image(PHASE.outrun, undefined, width));
      expect(early.flat().some((p) => warningInk.has(p))).toBe(true);
      expect(field(image(PHASE.gate, undefined, width))).toEqual(early);
    }
  });

  it("leaves a gap between the name and the reason on every width, or gives the reason the name's place", () => {
    const name = "MACIEJ B.";
    const nameEnd = 5 + textWidth(name);
    const glued: string[] = [];
    // With no points the field at the right is narrow, so the middle reaches the name before the latest place does.
    for (const points of [-199.2, 0]) {
      for (let width = VIEW_MIN_WIDTH_PX; width <= 480; width++) {
        const fb = image(PHASE.outrun, undefined, width, name, points);
        if (!nameShown(fb, name)) continue;
        for (let y = HEIGHT_PX - BAR_HEIGHT_PX; y < HEIGHT_PX; y++) {
          const gap = fb.pixels.subarray(y * width + nameEnd + 1, y * width + nameEnd + 5);
          if (gap.some((p) => warningInk.has(p))) glued.push(`${points}: ${width}`);
        }
      }
    }
    expect([...new Set(glued)]).toEqual([]);
  });

  it("draws a different reason for a timeout and for a takeoff before the edge, and the points as the rule counts them", () => {
    expect(image(PHASE.gate).pixels).not.toEqual(image(PHASE.outrun).pixels);
    expect(image(PHASE.gate, "fis").pixels).not.toEqual(image(PHASE.gate, "original").pixels);
    // Training shows the jump's points in the same form a competition does under the original's rule.
    expect(image(PHASE.gate).pixels).toEqual(image(PHASE.gate, "original").pixels);
    expect(image(PHASE.gate, undefined, WIDTH_PX, "GRACZ 1", 0).pixels).not.toEqual(image(PHASE.gate).pixels);
  });

  it("keeps a short jumper's name beside the reason and its points on the narrowest picture", () => {
    for (const phase of [PHASE.gate, PHASE.outrun]) {
      const fb = image(phase, undefined, VIEW_MIN_WIDTH_PX, "G1");
      expect(nameShown(fb, "G1")).toBe(true);
      expect(warningShown(fb)).toBe(true);
    }
  });

  it("shows the reason and its points inside the margins of the narrowest picture, leaving out a name with no room", () => {
    for (const phase of [PHASE.gate, PHASE.outrun]) {
      const narrow = image(phase, undefined, VIEW_MIN_WIDTH_PX);
      expect(warningShown(narrow)).toBe(true);
      expect(warningInsideMargins(narrow)).toBe(true);
      expect(nameShown(narrow)).toBe(false);
      // With no name the reason starts where the name would.
      const rows = Array.from({ length: BAR_HEIGHT_PX }, (_, i) => HEIGHT_PX - BAR_HEIGHT_PX + i);
      const inkedAt = (x: number) => rows.some((y) => warningInk.has(narrow.pixels[y * narrow.width + x] ?? -1));
      expect([5, 6, 7].some((x) => inkedAt(x))).toBe(true);
    }
  });

  it("shows the name in a competition when it fits, moving the reason right if that makes room", () => {
    expect(nameShown(image(PHASE.gate, "fis"))).toBe(true);
    // A long name fits only once the reason has moved out of the middle.
    const longName = "BARDZO DŁUGI SKOCZEK";
    expect(nameShown(image(PHASE.gate, "fis", WIDTH_PX, longName), longName)).toBe(true);
    const narrowEarly = image(PHASE.outrun, "fis", VIEW_MIN_WIDTH_PX);
    expect(nameShown(narrowEarly)).toBe(true);
    expect(warningShown(narrowEarly)).toBe(true);
  });

  it("leaves a long name out of a competition on the narrowest picture", () => {
    const longName = "BARDZO DŁUGI SKOCZEK";
    const narrow = image(PHASE.gate, "original", VIEW_MIN_WIDTH_PX, longName);
    expect(nameShown(narrow, longName)).toBe(false);
    expect(warningShown(narrow)).toBe(true);
  });
});
