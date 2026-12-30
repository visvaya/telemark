import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { OWN_HILLS } from "../game/hill-choice";
import type { PointsRule } from "../sim/jump-logic";
import { DEFAULT_SETTINGS } from "../storage/save-data";
import { JumpScreen, type ContestJump } from "./jump-screen";
import type { useJumpLoop } from "./use-jump-loop";

/** The settings the screen hands to the jump's loop, which starts and draws the jumps. */
const looped = vi.hoisted(() => ({ rules: [] as string[] }));

vi.mock("./use-jump-loop", () => ({
  useJumpLoop: ({ live }: Parameters<typeof useJumpLoop>[0]) => {
    looped.rules.push(live.settings.pointsRule);
    return { stageRef: { current: null }, canvasRef: { current: null }, diagnosticsRef: { current: null } };
  },
}));

// The menu of the jump screen asks about the pointer and the full screen.
beforeAll(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  vi.stubGlobal("document", { fullscreenElement: null, fullscreenEnabled: false });
});
afterAll(() => vi.unstubAllGlobals());

const hill = OWN_HILLS[0];
const nothing = () => undefined;

const contestCounting = (pointsRule: PointsRule): ContestJump => ({
  hudName: "GRACZ 1",
  outfit: DEFAULT_SETTINGS.outfit,
  leader: false,
  cpu: null,
  onNext: () => false,
  onLeave: nothing,
  hud: {
    neededPoints: null,
    neededDistanceM: null,
    totalBeforePoints: 0,
    firstDistanceM: null,
    firstPoints: null,
    jumpsAfter: 1,
    otherTotalsPoints: [],
  },
  holder: 1,
  disqualification: "original",
  pointsRule,
});

/** The rule of the points the jump goes by, with `chosen` set in the settings. */
function ruleOfJump(chosen: PointsRule, contest?: ContestJump): string | undefined {
  if (!hill) throw new Error("no hill");
  looped.rules.length = 0;
  renderToStaticMarkup(
    createElement(JumpScreen, {
      hill,
      record: undefined,
      recordSave: "saving",
      settings: { ...DEFAULT_SETTINGS, pointsRule: chosen },
      onSettings: nothing,
      onFinished: nothing,
      hills: [hill],
      records: {},
      onPickHill: nothing,
      onExit: nothing,
      onOpenReplays: nothing,
      focusOnEntry: false,
      diagnostics: false,
      openingReplay: null,
      openingNote: "",
      onKeepJump: () => ({ refused: "notReady" as const }),
      recordGhost: null,
      offline: null,
      sounds: { soundRef: { current: null }, original: null, onTest: nothing },
      setEscapeAction: nothing,
      ...(contest === undefined ? {} : { contest }),
    }),
  );
  return looped.rules.at(-1);
}

describe("the counting of points of a jump", () => {
  it("is the competition's in a competition, whatever the setting says now", () => {
    expect(ruleOfJump("centimetre", contestCounting("dsj2"))).toBe("dsj2");
    expect(ruleOfJump("dsj2", contestCounting("centimetre"))).toBe("centimetre");
  });

  it("is the setting's in training", () => {
    expect(ruleOfJump("centimetre")).toBe("centimetre");
    expect(ruleOfJump("dsj2")).toBe("dsj2");
  });
});
