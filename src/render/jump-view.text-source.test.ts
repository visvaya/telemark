import { describe, expect, it, vi } from "vitest";
import { OWN_HILLS } from "../game/hill-choice";
import { isJumpOver, nextJumpAllowed, presentationFrame, stepTrainingJump } from "../game/training-session";
import { startTestJump } from "../game/test-support/test-jump";
import { PHASE, notesShownBy, type FrameInput } from "../sim/jump-logic";
import type { JumpSimState } from "../sim/jump-sim";
import { makeBot } from "../sim/test-support/synthetic";
import { formatDecimal, formatDistance } from "../text/decimal";
import { messages } from "../text/locales/pl";
import { setTexts, UI_TEXT } from "../text/ui-text";
import { FrameBuffer } from "./frame-buffer";
import { drawJumpView, VIEW_HEIGHT_PX } from "./jump-view";
import { prompt } from "./jump-view-hud";
import type { ControlScheme, JumpViewModel, RecordSave } from "./jump-view-model";
import type { drawText } from "./pixel-font";

/**
 * Every text drawn into the picture of the jump must come from the catalog. The catalog shown is a
 * pseudo-language that wraps each of its texts in brackets, and every string handed to drawText is recorded:
 * one without the brackets was typed into the drawing code. Numbers (wind, notes, points) are the only exception.
 */
/** Each text of the catalog in brackets; a text with a value in it is wrapped after the value is put in. */
function pseudo<T>(value: T): T;
function pseudo(value: unknown): unknown {
  if (typeof value === "string") return `[${value}]`;
  if (typeof value === "function") {
    return (...args: unknown[]) => {
      const text: unknown = Reflect.apply(value, undefined, args);
      return `[${String(text)}]`;
    };
  }
  if (Array.isArray(value)) return value.map((item: unknown) => pseudo(item));
  if (typeof value === "object" && value !== null) {
    return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, pseudo(inner)]));
  }
  return value;
}

const drawn = vi.hoisted(() => new Set<string>());

// How a number is written is not a text: it keeps its decimal comma.
setTexts("pl", { ...pseudo(messages), format: messages.format });

vi.mock("./pixel-font", async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown> & { drawText: typeof drawText }>();
  return {
    ...actual,
    drawText: (...args: Parameters<typeof drawText>) => {
      drawn.add(args[3]);
      return actual.drawText(...args);
    },
  };
});

const FROM_MODULE = /^\[.*\]$/s;
const NUMBER = /^-?\d+(,\d+)?$/;
/**
 * A frame is drawn whenever what the HUD says may change: the phase, the scoring, the notes, the prompts. Drawing
 * every frame would take minutes under coverage; the numbers (speed, distance) are sampled now and then.
 */
const SAMPLE_EVERY_FRAMES = 200;
const TIMEOUT_MS = 60_000;

const hill = OWN_HILLS[0];

/** The input of each frame, given a way to read the state of the jump as it is now. */
type Player = (current: () => JumpSimState) => (frame: number) => FrameInput;

const botPlayer =
  (landingHeightM: number | null): Player =>
  (current) => {
    if (!hill) throw new Error("no hill");
    return makeBot(hill.profile, { startFrame: 70, takeoffLeadM: 3, landingHeightM, leanPattern: () => 0 }, current);
  };

/** Nobody presses start: the countdown runs out and the jump is disqualified. */
const idlePlayer: Player = () => () => ({ left: false, right: false, dy: 0 });

/** What a competition hands the picture: someone to catch, two jumpers who stay ahead, a first jump made. */
const CONTEST: NonNullable<JumpViewModel["contest"]> = {
  neededPoints: 120.5,
  neededDistanceM: 96,
  totalBeforePoints: 100,
  firstDistanceM: 88.5,
  firstPoints: 93.5,
  jumpsAfter: 3,
  otherTotalsPoints: [1000, 999],
};

const RECORD_SAVES: readonly RecordSave[] = ["saving", "saved", "visit", "failed"];

/** Draws a jump of a player; `extra` is what the screen adds to the picture in the case at hand. */
function drawJump(controls: ControlScheme, seed: number, player: Player, extra: Partial<JumpViewModel> = {}): void {
  if (!hill) throw new Error("no hill");
  let jump = startTestJump(hill, seed);
  const input = player(() => jump.state);
  const fb = new FrameBuffer(356, VIEW_HEIGHT_PX);
  let shownBefore = "";
  for (let f = 0; f < 4000 && jump.framesAfterEnd < 300; f++) {
    jump = stepTrainingJump(jump, input(jump.state.logic.frame + 1));
    const frame = presentationFrame(jump);
    const model: JumpViewModel = {
      profile: hill.profile,
      kPointM: hill.kPointM,
      hillName: hill.name,
      playerName: UI_TEXT.hud.playerName,
      state: jump.state,
      pointsRule: "dsj2",
      controls,
      hints: true,
      frame,
      over: isJumpOver(jump),
      recordM: 80,
      newRecord: true,
      ...extra,
    };
    const { logic } = jump.state;
    const shown = [
      logic.phase,
      logic.finished,
      logic.phase === PHASE.gate && logic.startCountdown <= 5 ? logic.startCountdown : 0,
      notesShownBy(logic, frame),
      ...prompt(model, nextJumpAllowed(logic, frame)),
    ].join("|");
    if (shown === shownBefore && frame % SAMPLE_EVERY_FRAMES !== 0) continue;
    shownBefore = shown;
    drawJumpView(fb, model);
  }
}

describe("texts in the picture of the jump", { timeout: TIMEOUT_MS }, () => {
  it("all come from the text module, apart from numbers", () => {
    drawn.clear();
    for (const controls of ["mouse", "touch", "screen", "tilt"] as const) drawJump(controls, 7, botPlayer(2.5));
    // No landing press: a fall.
    drawJump("mouse", 11, botPlayer(null));
    drawJump("mouse", 5, idlePlayer);
    // A replay, playing and paused, in each way of playing.
    for (const controls of ["mouse", "touch", "screen", "tilt"] as const) {
      drawJump(controls, 7, botPlayer(2.5), { replay: { speedLabel: "1/2", paused: false, menuAtEnd: false } });
      drawJump(controls, 7, botPlayer(2.5), { replay: { speedLabel: "1", paused: false, menuAtEnd: true } });
    }
    const paused = { speedLabel: "1/4", paused: true, menuAtEnd: false };
    drawJump("mouse", 7, botPlayer(2.5), { replay: paused });
    // A record that beat another, however its storing went; in half metres once.
    for (const recordSave of RECORD_SAVES) drawJump("mouse", 7, botPlayer(2.5), { previousRecordM: 79, recordSave });
    drawJump("touch", 7, botPlayer(2.5), { halfMetres: true });
    // A challenge jump, which goes on instead of being jumped again.
    for (const controls of ["mouse", "touch", "screen", "tilt"] as const) {
      drawJump(controls, 7, botPlayer(2.5), { onwards: true });
      drawJump(controls, 7, botPlayer(2.5), {
        onwards: true,
        replay: { speedLabel: "1", paused: false, menuAtEnd: false },
      });
    }
    // A competition jump: landed, and disqualified, which its rule scores.
    drawJump("mouse", 7, botPlayer(2.5), { contest: CONTEST, contestDisqualification: "fis" });
    drawJump("mouse", 5, idlePlayer, { contest: CONTEST, contestDisqualification: "original" });
    // A player without the letter keys, and one who has switched the prompts off.
    drawJump("mouse", 7, botPlayer(2.5), { letterShortcuts: false });
    drawJump("mouse", 7, botPlayer(2.5), { hints: false });
    drawJump("mouse", 7, botPlayer(2.5), { hints: false, replay: paused });

    // The gap the bar leaves after the first jump's distance is not a text.
    const typedIn = [...drawn].filter((text) => !FROM_MODULE.test(text.trimEnd()) && !NUMBER.test(text));
    expect(typedIn).toEqual([]);
    // The run reached the texts of every part of a jump, so an empty list means something.
    const { phase, prompts, disqualified, playerName, replay, replayPaused } = UI_TEXT.hud;
    const { neededToLead, startIn, contestFirst, contestSum, contestPlace } = UI_TEXT.hud;
    const reached: string[] = [
      phase.gate,
      phase.inrun,
      phase.takeoff,
      phase.flight,
      phase.landing,
      disqualified(UI_TEXT.disqualificationReasons.timeout),
      UI_TEXT.hud.points(formatDecimal(-120, 1)),
    ];
    reached.push(replay("1/2"), replayPaused("1/4"), UI_TEXT.hillLabel(hill?.name ?? "", hill?.kPointM ?? 0));
    reached.push(startIn(5));
    reached.push(neededToLead(formatDecimal(CONTEST.neededPoints ?? 0, 1), String(CONTEST.neededDistanceM)));
    reached.push(
      contestFirst(UI_TEXT.hud.distance(formatDistance(88.5, false)), formatDecimal(93.5, 1)),
      contestPlace(3, 3),
    );
    const sum = contestSum("§");
    const [sumBefore = "", sumAfter = ""] = sum.split("§");
    expect([...drawn].some((text) => text.startsWith(sumBefore) && text.endsWith(sumAfter))).toBe(true);
    for (const text of [...reached, playerName, ...Object.values(prompts).flatMap((scheme) => Object.values(scheme))]) {
      expect(drawn).toContain(text);
    }
    expect([...drawn].some((text) => text.endsWith("ｍ]"))).toBe(true);
    // Texts whose value the jump decides: the total with the place after a jump.
    expect([...drawn].some((text) => text.endsWith("(3)]"))).toBe(true);
  });
});
