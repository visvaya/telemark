import type { DisqualificationRule } from "../game/competition";
import type { ContestJumpHud } from "../game/competition-board";
import type { Outfit } from "../game/outfit";
import type { PointsRule } from "../sim/jump-logic";
import type { HillProfile } from "../sim/hill-profile";
import type { JumpSimState } from "../sim/jump-sim";
import type { HillLook } from "./hill-look";
import type { Lighting } from "./palette";

/** Look of the scene; purely visual, the simulation never sees it. */
export interface Scenery {
  lighting: Lighting;
  snowfall: boolean;
  fog: boolean;
}

export const DAY_SCENERY: Scenery = { lighting: "day", snowfall: false, fog: false };

/** How the player steers: the prompts name the matching controls. */
export type ControlScheme = "mouse" | "touch" | "screen" | "tilt";

/**
 * How storing a new record went: still being written, stored on the device, kept only until the page closes
 * (the browser lets the game store nothing), or the write failed.
 */
export type RecordSave = "saving" | "saved" | "visit" | "failed";

/** Where the hill's name starts (the top of its capitals): in the corner where the original writes the replay's
 * file name, as far from the top as from the left, so the mark over a capital stands level with the top of the
 * wind box's frame and not against the edge.
 */
export const TITLE_AT_PX = { x: 5, y: 5 } as const;

/** Columns of the picture that no control of the page covers: from `left` up to, not including, `right`. */
export interface HintSpan {
  left: number;
  right: number;
}

export interface JumpViewModel {
  profile: HillProfile;
  kPointM: number;
  /** How the hill looks besides its profile; this project's own look when absent. */
  look?: HillLook;
  hillName: string;
  /** Whether the picture tells what to press and when; it does unless this is false. */
  hints?: boolean;
  /** Game pixels the name of the hill starts from the left, when a control of the page lies over that corner. */
  titleInsetPx?: number;
  /** Row the name of the hill's capitals start at, when a control of the page beside it sets it. */
  titleTopPx?: number;
  /**
   * Where the start line and the hints stand when touch areas lie over the bottom corners of the picture;
   * undefined where they have the whole picture.
   */
  hintSpanPx: HintSpan | undefined;
  /**
   * Top row of the buttons shown after a jump over the picture of a touch screen; undefined where they are not shown over
   * it. The plate of a competition ends above this row.
   */
  afterJumpTopPx?: number | undefined;
  playerName: string;
  state: JumpSimState;
  controls: ControlScheme;
  /** Whether the bar writes distances in half metres, as DSJ2 does; it writes them as measured unless this is true. */
  halfMetres?: boolean;
  /** How the jump or its competition counts points, which sets the decimals written. */
  pointsRule: PointsRule;
  /**
   * Presentation clock in simulation frames; keeps running after the simulation stops,
   * so the judges' notes still appear one by one.
   */
  frame: number;
  /** The clock of the sky, the birds, the wind socks and the snow, where the jump's own stands; `frame` when absent. */
  sceneFrame?: number;
  /** A jump that is not jumped again: a press after it goes on to what follows. */
  onwards?: boolean;
  /** The simulation has stopped (the jumper stands still). */
  over: boolean;
  /** Hill record distance, drawn as a line on the landing hill. */
  recordM?: number;
  /** The jump of the hill's record at the same moment, drawn as a ghost beside the jumper. */
  ghost?: JumpSimState;
  /** Time of day and weather; a clear day when absent. */
  scenery?: Scenery;
  /** The jumper's colours; the original's player 1 when absent. */
  outfit?: Outfit;
  /** The jumper leads a World Cup and wears the leader's yellow torso; absent otherwise. */
  leader?: boolean;
  /** Accumulated drift of the displayed wind, in metres, for the falling snow. */
  windDriftM?: { x: number; y: number };
  /**
   * Set while a recorded jump is played again: its tempo as text, whether it is paused, and whether a press once
   * it is over opens the menu (a replay of the original) rather than starting a jump.
   */
  replay?: { speedLabel: string; paused: boolean; menuAtEnd: boolean };
  /** Whether the replay's lines are written on the picture; the controls under it take their place when false. */
  replayCaption?: boolean;
  /**
   * In a competition jump (not in a replay of it): what leads, which the gate shows and the landing hill marks as a
   * line, and what the bar needs for the total and the place after the jump.
   */
  contest?: ContestJumpHud;
  /** In a competition: its scoring rule; absent in training. */
  contestDisqualification?: DisqualificationRule;
}
