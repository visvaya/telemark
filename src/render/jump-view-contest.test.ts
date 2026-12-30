import { describe, expect, it } from "vitest";
import type { DisqualificationRule } from "../game/competition";
import type { ContestJumpHud } from "../game/competition-board";
import { OWN_HILLS } from "../game/hill-choice";
import { startTestJump } from "../game/test-support/test-jump";
import { PHASE, type PointsRule } from "../sim/jump-logic";
import type { JumpSimState } from "../sim/jump-sim";
import { formatDistance, formatPoints } from "../text/decimal";
import { UI_TEXT } from "../text/ui-text";
import { FrameBuffer } from "./frame-buffer";
import { VIEW_MIN_WIDTH_PX, drawJumpView, type JumpViewModel } from "./jump-view";
import { drawCaptionAbove, drawContestPlate } from "./jump-view-captions";
import { BAR_HEIGHT_PX, drawBar, HUD_TOP_RIGHT_RESERVED_PX } from "./jump-view-hud";
import { textWidth } from "./pixel-font";
import { LINE_COLOUR, distanceLines } from "./scene-hill";

const hill = OWN_HILLS[0];
const WIDTH_PX = 356;
const HEIGHT_PX = 200;
const SIDE_PX = 5;
/** Row where the points needed to lead start, under the hill's name. */
const NEEDED_TOP_PX = 17;

const HUD: ContestJumpHud = {
  neededPoints: 156.4,
  neededDistanceM: 127,
  totalBeforePoints: 20.1,
  firstDistanceM: 27.5,
  firstPoints: null,
  jumpsAfter: 9,
  otherTotalsPoints: [100, 50.4, 30],
};

function modelOf(state: JumpSimState, contest?: ContestJumpHud, rule?: DisqualificationRule): JumpViewModel {
  if (!hill) throw new Error("no hill");
  return {
    profile: hill.profile,
    kPointM: hill.kPointM,
    look: hill.look,
    hillName: hill.name,
    playerName: "GRACZ 1",
    state,
    pointsRule: "dsj2",
    hintSpanPx: undefined,
    controls: "mouse",
    frame: state.logic.frame,
    over: false,
    hints: false,
    ...(contest === undefined ? {} : { contest }),
    ...(rule === undefined ? {} : { contestDisqualification: rule }),
  };
}

const gateState = (): JumpSimState => {
  if (!hill) throw new Error("no hill");
  return startTestJump(hill, 1).state;
};

const draw = (m: JumpViewModel, width = WIDTH_PX): FrameBuffer => {
  const fb = new FrameBuffer(width, HEIGHT_PX);
  drawJumpView(fb, m);
  return fb;
};

/** Whether rows `from`..`to` (inclusive) of two pictures differ in columns `x0`..`x1` (exclusive). */
function differs(a: FrameBuffer, b: FrameBuffer, from: number, to: number, x0 = 0, x1 = a.width): boolean {
  for (let y = from; y <= to; y++) {
    for (let x = x0; x < x1; x++) if (a.pixels[y * a.width + x] !== b.pixels[y * b.width + x]) return true;
  }
  return false;
}

describe("the line of the distance that would lead", () => {
  const marks = { kPointM: 85, firstMarkM: 70, markCount: 1, fenceColour: 0xc0, fenceStartM: 0 };

  it("comes last, in a colour of its own, measured as the K point is", () => {
    const lines = distanceLines(marks, 91.5, 127);
    expect(lines.at(-1)).toEqual({ distanceM: 127.15, colour: LINE_COLOUR.target });
    expect(lines.slice(0, -1)).toEqual(distanceLines(marks, 91.5));
    const others: number[] = [LINE_COLOUR.mark, LINE_COLOUR.kPoint, LINE_COLOUR.record];
    expect(others).not.toContain(LINE_COLOUR.target);
  });

  it("is not there without a competition", () => {
    expect(distanceLines(marks, 91.5)).toHaveLength(3);
  });
});

describe("the points needed to lead, on the gate", () => {
  it("are written under the wind box while the countdown runs, and fit the narrowest picture", () => {
    const state = gateState();
    expect(state.logic.phase).toBe(PHASE.gate);
    expect(state.logic.startCountdown).toBeGreaterThan(0);
    const text = UI_TEXT.hud.neededToLead("156,4", "127");
    expect(SIDE_PX + textWidth(text)).toBeLessThanOrEqual(VIEW_MIN_WIDTH_PX - SIDE_PX);
    const plain = draw(modelOf(state));
    const shown = draw(modelOf(state, HUD));
    expect(differs(plain, shown, NEEDED_TOP_PX - 5, NEEDED_TOP_PX + 10)).toBe(true);
    // Nothing of it above its plate: the hill's name, the wind box and the start light stay as they were.
    expect(differs(plain, shown, 0, NEEDED_TOP_PX - 5)).toBe(false);
    const narrow = draw(modelOf(state, HUD), VIEW_MIN_WIDTH_PX);
    expect(differs(draw(modelOf(state), VIEW_MIN_WIDTH_PX), narrow, 0, NEEDED_TOP_PX - 5)).toBe(false);
  });

  it("take two lines on a phone, on a plate under the hill's name", () => {
    const state = gateState();
    const mouse = draw(modelOf(state, HUD));
    const phone = draw({ ...modelOf(state, HUD), controls: "touch" });
    const plainMouse = draw(modelOf(state));
    const plainPhone = draw({ ...modelOf(state), controls: "touch" });
    // The plate stands under the hill's name, with its text on the rows below it.
    const secondLineTop = NEEDED_TOP_PX + 10;
    expect(differs(plainMouse, mouse, secondLineTop + 1, secondLineTop + 6)).toBe(false);
    expect(differs(plainPhone, phone, secondLineTop + 1, secondLineTop + 6)).toBe(true);
  });

  it("leave the start light free in the narrowest picture with a mouse", () => {
    const state = gateState();
    const right = VIEW_MIN_WIDTH_PX - HUD_TOP_RIGHT_RESERVED_PX;
    const plain = draw(modelOf(state), VIEW_MIN_WIDTH_PX);
    const needed = draw(modelOf(state, HUD), VIEW_MIN_WIDTH_PX);
    expect(differs(plain, needed, 0, 60, right)).toBe(false);
    expect(differs(plain, needed, 0, 60, 0, right)).toBe(true);
  });

  it("move with the hill's name where the pause button lies over that corner", () => {
    const state = gateState();
    const place = { controls: "tilt", titleInsetPx: 31, titleTopPx: 12 } as const;
    const plain = draw({ ...modelOf(state), ...place });
    const shown = draw({ ...modelOf(state, HUD), ...place });
    expect(differs(plain, shown, 24, 40)).toBe(true);
    // The rows of the name, a mark under a letter included, and the columns of the button stay as they were.
    expect(differs(plain, shown, 0, 19)).toBe(false);
    expect(differs(plain, shown, 0, HEIGHT_PX - 1, 0, 31 - 4)).toBe(false);
  });

  it("are written to the hundredth in a jump that counts its points so", () => {
    const state = gateState();
    const needed = (neededPoints: number, pointsRule: PointsRule) =>
      draw({ ...modelOf(state, { ...HUD, neededPoints }), pointsRule });
    const rows = [NEEDED_TOP_PX - 2, NEEDED_TOP_PX + 9] as const;
    // A hundredth more shows where the rule counts hundredths, and not where it counts tenths.
    expect(differs(needed(156.41, "centimetre"), needed(156.44, "centimetre"), ...rows)).toBe(true);
    expect(differs(needed(156.41, "dsj2"), needed(156.44, "dsj2"), ...rows)).toBe(false);
  });

  it("are not written without a value, once the gate opens, or after the countdown", () => {
    const state = gateState();
    const plain = draw(modelOf(state));
    const none = draw(modelOf(state, { ...HUD, neededPoints: null, neededDistanceM: null }));
    expect(differs(plain, none, 0, HEIGHT_PX - 1)).toBe(false);
    const late = { ...state, logic: { ...state.logic, startCountdown: 0 } };
    const lateNoLine = { ...HUD, neededDistanceM: null };
    // The line still needs a distance; without it only the text could differ, and it is not written.
    expect(differs(draw(modelOf(late)), draw(modelOf(late, { ...lateNoLine, neededPoints: 156.4 })), 0, 199)).toBe(
      false,
    );
    const open = { ...state, logic: { ...state.logic, phase: PHASE.inrun } };
    expect(differs(draw(modelOf(open)), draw(modelOf(open, { ...lateNoLine, neededPoints: 156.4 })), 0, 199)).toBe(
      false,
    );
  });
});

/** A jump that is over: 95,5 m for 30,3 points. */
function finished(): JumpSimState {
  const s = gateState();
  return { ...s, logic: { ...s.logic, finished: true, distanceM: 95.6, distanceHalfM: 95.5, points: 30.3 } };
}

describe("the bar after a competition jump", () => {
  const bar = (contest?: ContestJumpHud): FrameBuffer => {
    const fb = new FrameBuffer(WIDTH_PX, HEIGHT_PX);
    drawBar(fb, modelOf(finished(), contest), HEIGHT_PX - BAR_HEIGHT_PX, true);
    return fb;
  };
  const top = HEIGHT_PX - BAR_HEIGHT_PX + 1;
  const bottom = HEIGHT_PX - 2;

  it("holds the total and the place after the jump in the right field", () => {
    const right = UI_TEXT.hud.contestTotal("50,4", 2);
    const points = UI_TEXT.hud.points("30,3");
    const contest = bar({ ...HUD, firstDistanceM: null });
    const training = bar();
    const fieldAt = WIDTH_PX - SIDE_PX - Math.max(textWidth(right), textWidth(points));
    expect(differs(contest, training, top, bottom, fieldAt, WIDTH_PX)).toBe(true);
    // The distance and the name stay where training has them.
    expect(differs(contest, training, top, bottom, 0, fieldAt)).toBe(false);
  });

  it("counts no jump below zero in the total and place after it under the fis rule", () => {
    const hud: ContestJumpHud = { ...HUD, totalBeforePoints: 20.1, otherTotalsPoints: [10, 0] };
    const short = { ...finished(), logic: { ...finished().logic, distanceM: 22.5, points: -41.5 } };
    const withPoints = (points: number, rule: DisqualificationRule): FrameBuffer => {
      const state = { ...short, logic: { ...short.logic, points } };
      const fb = new FrameBuffer(WIDTH_PX, HEIGHT_PX);
      drawBar(fb, modelOf(state, hud, rule), HEIGHT_PX - BAR_HEIGHT_PX, true);
      return fb;
    };
    // Under fis the short jump counts as 0, so the bar matches a 0-point jump; under the original's rule it does not.
    expect(withPoints(-41.5, "fis").pixels).toEqual(withPoints(0, "fis").pixels);
    expect(withPoints(-41.5, "original").pixels).not.toEqual(withPoints(0, "original").pixels);
  });

  it("counts no jump below zero in a player's replay, which has no totals, under the fis rule", () => {
    const jump = finished();
    const withPoints = (points: number): FrameBuffer => {
      const state = { ...jump, logic: { ...jump.logic, distanceM: 22.5, points } };
      const fb = new FrameBuffer(WIDTH_PX, HEIGHT_PX);
      drawBar(fb, modelOf(state, undefined, "fis"), HEIGHT_PX - BAR_HEIGHT_PX, true);
      return fb;
    };
    expect(withPoints(-41.5).pixels).toEqual(withPoints(0).pixels);
  });

  it("holds both distances in the second round, the first left of this one", () => {
    const first = bar(HUD);
    const one = bar({ ...HUD, firstDistanceM: null });
    const distanceAt = Math.round((WIDTH_PX - textWidth(UI_TEXT.hud.distance("95,6"))) / 2);
    const room = textWidth(UI_TEXT.hud.distance("27,5")) + 12;
    expect(differs(first, one, top, bottom, distanceAt - room, distanceAt)).toBe(true);
    expect(differs(first, one, top, bottom, distanceAt, WIDTH_PX)).toBe(false);
  });
});

describe("the points on the bar of a jump counted to the centimetre", () => {
  const top = HEIGHT_PX - BAR_HEIGHT_PX;

  /** The bar of a jump that is over, on the narrowest picture unless told otherwise. */
  function bar(model: JumpViewModel, notes = true, widthPx = VIEW_MIN_WIDTH_PX): FrameBuffer {
    const fb = new FrameBuffer(widthPx, HEIGHT_PX);
    drawBar(fb, model, top, notes);
    return fb;
  }

  it.each([
    ["the points of a jump of its own", undefined],
    ["the total of a competition", { ...HUD, firstDistanceM: null }],
  ])("are written to the hundredth: %s", (_, contest) => {
    const shown = (points: number, pointsRule: PointsRule) =>
      bar({ ...modelOf({ ...finished(), logic: { ...finished().logic, points } }, contest), pointsRule }).pixels;
    expect(shown(30.31, "centimetre")).not.toEqual(shown(30.34, "centimetre"));
    expect(shown(30.31, "dsj2")).toEqual(shown(30.34, "dsj2"));
  });

  it("keep a total of four digits clear of the name and both distances, up to the right edge", () => {
    // 1034,57 before this jump of 199,99, behind 87 others: "1234,56 (88)".
    const hud = { ...HUD, totalBeforePoints: 1034.57, otherTotalsPoints: Array.from({ length: 87 }, () => 2000) };
    const total = textWidth(UI_TEXT.hud.contestTotal("1234,56", 88));
    for (const widthPx of [VIEW_MIN_WIDTH_PX, 320])
      for (const playerName of ["GRACZ 1", "W".repeat(25)])
        for (const [firstDistanceM, distanceM] of [
          [null, 95.63],
          [195.25, 195.25],
        ] as const) {
          const state = { ...finished(), logic: { ...finished().logic, distanceM, points: 199.99 } };
          const model: JumpViewModel = {
            ...modelOf(state, { ...hud, firstDistanceM }),
            playerName,
            pointsRule: "centimetre",
          };
          const totalAt = widthPx - SIDE_PX - total;
          const before = bar(model, false, widthPx);
          const after = bar(model, true, widthPx);
          const rows = [top + 1, HEIGHT_PX - 2] as const;
          // Nothing stands in the total's room or right before it until the total is written there.
          const empty = bar(
            { ...modelOf({ ...state, logic: { ...state.logic, distanceM: 0.01 } }), playerName: "" },
            false,
            widthPx,
          );
          expect(differs(before, empty, ...rows, totalAt - 4, widthPx)).toBe(false);
          expect(differs(before, after, ...rows, 0, totalAt)).toBe(false);
          expect(differs(before, after, ...rows, totalAt, totalAt + 3)).toBe(true);
        }
  });
});

/** Widths, names and distances of the two rounds the bar is tried with. */
const ROUND_CASES: { widthPx: number; name: string; firstM: number; distanceM: number }[] = [];
for (const widthPx of [VIEW_MIN_WIDTH_PX, 320, WIDTH_PX, 480])
  for (const name of ["GRACZ 1", "JANNE AHONEN", "MACIEJ B."])
    for (const firstM of [9.5, 90.5, 98.63, 195.25])
      for (const distanceM of [9.8, 95.6, 98.63, 195.25]) ROUND_CASES.push({ widthPx, name, firstM, distanceM });

/** The width of a distance as the bar writes it. */
const writtenWidth = (distanceM: number) => textWidth(UI_TEXT.hud.distance(formatDistance(distanceM, false)));

/** The first column after a name on the bar. */
const afterName = (name: string) => SIDE_PX + textWidth(name) + 1;

describe("where the bar after a jump writes the distance", () => {
  const top = HEIGHT_PX - BAR_HEIGHT_PX;

  /** The bar of a jump that is over, before the notes: the name and the distances, with an empty right field. */
  function barOf(widthPx: number, distanceM: number, playerName = "GRACZ 1", contest?: ContestJumpHud): FrameBuffer {
    const state = { ...finished(), logic: { ...finished().logic, distanceM } };
    const fb = new FrameBuffer(widthPx, HEIGHT_PX);
    drawBar(fb, { ...modelOf(state, contest), playerName }, top, false);
    return fb;
  }

  /** The first and last column with anything written from `fromPx` on. */
  function writtenFrom(fb: FrameBuffer, fromPx: number): [number, number] {
    const fill = fb.pixels[(top + 1) * fb.width + 1];
    const columns: number[] = [];
    for (let x = fromPx; x < fb.width - 1; x += 1)
      for (let y = top + 1; y < HEIGHT_PX - 1; y += 1) {
        if (fb.pixels[y * fb.width + x] !== fill) columns.push(x);
      }
    return [Math.min(...columns), Math.max(...columns)];
  }

  it.each([VIEW_MIN_WIDTH_PX, WIDTH_PX, 640])("centres it on a picture %i wide, whatever its length", (widthPx) => {
    for (const distanceM of [9.8, 19.8, 95.6, 195.25]) {
      const [left, right] = writtenFrom(barOf(widthPx, distanceM), afterName("GRACZ 1"));
      expect(Math.abs((left + right + 1) / 2 - widthPx / 2)).toBeLessThanOrEqual(1.5);
    }
  });

  it("starts it after a name that reaches the middle of the narrowest picture", () => {
    const name = "W".repeat(17);
    expect(textWidth(name)).toBeLessThanOrEqual(Math.round(VIEW_MIN_WIDTH_PX * 0.47) - 2 * SIDE_PX);
    const centredAt = (VIEW_MIN_WIDTH_PX - textWidth(UI_TEXT.hud.distance("195,25"))) / 2;
    expect(afterName(name)).toBeGreaterThan(centredAt - SIDE_PX);
    const [left] = writtenFrom(barOf(VIEW_MIN_WIDTH_PX, 195.25, name), afterName(name));
    expect(left).toBeGreaterThanOrEqual(SIDE_PX + textWidth(name) + SIDE_PX);
  });

  it.each([
    ["a jump of its own", "W".repeat(18), undefined, UI_TEXT.hud.points("30,3")],
    ["the second round", "JANNE AHONEN", HUD, UI_TEXT.hud.contestTotal("50,4", 2)],
  ])("leaves equal gaps before and after a distance the name keeps off the middle, in %s", (_, name, hud, total) => {
    const state = finished();
    const shown = (notes: boolean): FrameBuffer => {
      const fb = new FrameBuffer(VIEW_MIN_WIDTH_PX, HEIGHT_PX);
      drawBar(fb, { ...modelOf(state, hud), playerName: name }, top, notes);
      return fb;
    };
    const totalAt = VIEW_MIN_WIDTH_PX - SIDE_PX - textWidth(total);
    const [left, right] = writtenFrom(shown(false), afterName(name));
    expect(Math.abs(left - (SIDE_PX + textWidth(name)) - (totalAt - right - 1))).toBeLessThanOrEqual(2);
    // The total comes with the notes; the distance does not move for it.
    expect(differs(shown(false), shown(true), top + 1, HEIGHT_PX - 2, 0, totalAt)).toBe(false);
  });

  it("moves it right of the middle when the first distance of the round needs the room", () => {
    const firstWidth = textWidth(`${UI_TEXT.hud.distance("27,5")}  `);
    const centredAt = Math.round((WIDTH_PX - textWidth(UI_TEXT.hud.distance("95,6"))) / 2);
    // The first name under which the first distance no longer fits before a centred one.
    const length = Array.from({ length: 30 }, (_, i) => i + 1).find(
      (n) => SIDE_PX + textWidth("I".repeat(n)) + SIDE_PX + firstWidth > centredAt + 2,
    );
    const name = "I".repeat(length ?? 0);
    const both = barOf(WIDTH_PX, 95.6, name, HUD);
    const one = barOf(WIDTH_PX, 95.6, name, { ...HUD, firstDistanceM: null });
    expect(both.pixels).not.toEqual(one.pixels);
    expect(writtenFrom(both, afterName(name))[1]).toBeGreaterThan(writtenFrom(one, afterName(name))[1]);
  });

  it("keeps the first distance of the round wherever both fit between the name and the widest total", () => {
    const widest = textWidth(UI_TEXT.hud.contestTotal("0000,0", 88));
    const dropped = ROUND_CASES.filter(({ widthPx, name, firstM, distanceM }) => {
      const needed =
        4 * SIDE_PX + textWidth(name) + writtenWidth(firstM) + textWidth("  ") + writtenWidth(distanceM) + widest;
      if (needed > widthPx) return false;
      const hud = { ...HUD, firstDistanceM: firstM };
      const both = barOf(widthPx, distanceM, name, hud);
      const one = barOf(widthPx, distanceM, name, { ...hud, firstDistanceM: null });
      return !differs(both, one, top + 1, HEIGHT_PX - 2);
    });
    expect(dropped).toEqual([]);
  });

  it("keeps both distances of the longest name clear of the total on the narrowest picture", () => {
    const state = { ...finished(), logic: { ...finished().logic, distanceM: 195.25, points: 199.9 } };
    const hud = { ...HUD, firstDistanceM: 195.25, totalBeforePoints: 888.8, otherTotalsPoints: [1] };
    const shown = (playerName: string, contest: ContestJumpHud): FrameBuffer => {
      const fb = new FrameBuffer(VIEW_MIN_WIDTH_PX, HEIGHT_PX);
      drawBar(fb, { ...modelOf(state, contest), playerName }, top, true);
      return fb;
    };
    const totalAt = VIEW_MIN_WIDTH_PX - SIDE_PX - textWidth(UI_TEXT.hud.contestTotal("1088,7", 1));
    const long = shown("W".repeat(25), hud);
    const alone = shown("", { ...hud, firstDistanceM: null });
    expect(differs(long, alone, top + 1, HEIGHT_PX - 2, totalAt - 4, VIEW_MIN_WIDTH_PX)).toBe(false);
  });
});

const contest = (firstDistanceM: number | null, extra: Partial<NonNullable<JumpViewModel["contest"]>> = {}) => ({
  ...HUD,
  firstDistanceM,
  firstPoints: null,
  jumpsAfter: 9,
  ...extra,
});

/** The plate drawn after a jump on a blank picture, as the mouse sees it. */
const plateOf = (state: JumpSimState, hud = contest(null)): FrameBuffer => {
  const fb = new FrameBuffer(WIDTH_PX, HEIGHT_PX);
  drawContestPlate(fb, modelOf(state, hud), HEIGHT_PX - BAR_HEIGHT_PX);
  return fb;
};

/** What a plate of these lines looks like on a blank picture, placed as the mouse plate is. */
const plateWith = (lines: readonly string[]): FrameBuffer => {
  const fb = new FrameBuffer(WIDTH_PX, HEIGHT_PX);
  drawCaptionAbove(fb, lines, HEIGHT_PX - BAR_HEIGHT_PX, 21, { x: 0, centre: true });
  return fb;
};

describe("the plate of a competition after a jump", () => {
  const first = finished();

  it("gives the place after the first jump", () => {
    expect(plateOf(first, contest(null)).pixels).toEqual(plateWith([UI_TEXT.hud.contestPlace(2, 9)]).pixels);
  });

  it("gives the first jump and the total after the second jump", () => {
    const hud = contest(90.25, { firstPoints: 113, totalBeforePoints: 113, otherTotalsPoints: [1000] });
    const lines = [
      UI_TEXT.hud.contestFirst(UI_TEXT.hud.distance(formatDistance(90.25, false)), formatPoints(113, "dsj2")),
      UI_TEXT.hud.contestSum(formatPoints(143.3, "dsj2")),
      UI_TEXT.hud.contestPlace(2, 9),
    ];
    expect(plateOf(first, hud).pixels).toEqual(plateWith(lines).pixels);
  });

  it("says a fall before the place", () => {
    const fallen = { ...first, logic: { ...first.logic, fallType: 2 } };
    const lines = [UI_TEXT.hud.phase.crash, UI_TEXT.hud.contestPlace(2, 9)];
    expect(plateOf(fallen, contest(null)).pixels).toEqual(plateWith(lines).pixels);
  });

  it("ends above the after-jump buttons of a phone", () => {
    const fallen = { ...first, logic: { ...first.logic, fallType: 2 } };
    const hud = contest(90.25, { firstPoints: 113, totalBeforePoints: 113, otherTotalsPoints: [1000] });
    const lines = [
      UI_TEXT.hud.phase.crash,
      UI_TEXT.hud.contestFirst(UI_TEXT.hud.distance(formatDistance(90.25, false)), formatPoints(113, "dsj2")),
      UI_TEXT.hud.contestSum(formatPoints(143.3, "dsj2")),
      UI_TEXT.hud.contestPlace(2, 9),
    ];
    const fb = new FrameBuffer(WIDTH_PX, HEIGHT_PX);
    const model = { ...modelOf(fallen, hud), controls: "touch" as const, afterJumpTopPx: 150 };
    drawContestPlate(fb, model, HEIGHT_PX - BAR_HEIGHT_PX);
    const expected = new FrameBuffer(WIDTH_PX, HEIGHT_PX);
    drawCaptionAbove(expected, lines, 150, 4, { x: 4 });
    expect(fb.pixels).toEqual(expected.pixels);
    // Nothing of the plate reaches the buttons or the rows below the gap.
    expect(fb.pixels.slice(150 * WIDTH_PX).every((pixel) => pixel === 0)).toBe(true);
  });

  it("is not drawn before the jump has finished", () => {
    const flying = { ...first, logic: { ...first.logic, finished: false } };
    expect(plateOf(flying, contest(null)).pixels).toEqual(new FrameBuffer(WIDTH_PX, HEIGHT_PX).pixels);
  });
});
