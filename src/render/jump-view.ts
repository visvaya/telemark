import { DEFAULT_OUTFIT, type Outfit } from "../game/outfit";
import { nextJumpAllowed } from "../game/training-session";
import type { HillProfile } from "../sim/hill-profile";
import { PHASE, notesShownBy } from "../sim/jump-logic";
import type { JumpSimState } from "../sim/jump-sim";
import { FrameBuffer } from "./frame-buffer";
import { drawSnowfall } from "./jump-view-snowfall";
import { BAR_HEIGHT_PX, drawBar, drawNotes, drawStartLight, drawWindBox, prompt } from "./jump-view-hud";
import { PLATE_PAD_X, drawCaptionAbove, drawContestPlate, drawNeededToLead, hintsThatFit } from "./jump-view-captions";
import { drawGhost } from "./jump-view-ghost";
import { drawHillScene, jumperInPicture } from "./jump-view-scene";
import { DEFAULT_HILL_LOOK, type HillLook } from "./hill-look";
import { drawBirds, drawFloodlights, drawInrunLamps, drawNightSky, drawWindSocks } from "./scene-extras";
import { SQUARE_PIXEL_WIDTH } from "./scene-layers";
import { DAY_SCENERY, TITLE_AT_PX, type JumpViewModel, type Scenery } from "./jump-view-model";
import { color, withLook } from "./palette";
import { drawText, textWidth } from "./pixel-font";
import { UI_TEXT } from "../text/ui-text";
import { VIEW_HEIGHT_PX, VIEW_MAX_WIDTH_PX, VIEW_MIN_WIDTH_PX } from "./view-size";

export { type ControlScheme, type JumpViewModel, type RecordSave, type Scenery } from "./jump-view-model";

/** Logical height of the original; the width follows the screen's proportions (variant B). */
export { VIEW_HEIGHT_PX } from "./view-size";
/** @internal Exported for tests and tools; the game does not import it. */
export { VIEW_MAX_WIDTH_PX, VIEW_MIN_WIDTH_PX } from "./view-size";

/** Logical width for a display area, keeping square pixels and the original height. */
/**
 * Device pixels per game pixel: all the room there is, and never less than one. The picture reaches the edges
 * of its area; a scale that is not whole leaves the game pixels uneven by less than one device pixel.
 */
export function pictureScale(fill: number): number {
  return Math.max(1, fill);
}

export function viewWidthFor(areaWidth: number, areaHeight: number): number {
  if (!(areaWidth > 0 && areaHeight > 0)) return 356;
  const w = Math.round((VIEW_HEIGHT_PX * areaWidth) / areaHeight);
  return Math.min(VIEW_MAX_WIDTH_PX, Math.max(VIEW_MIN_WIDTH_PX, w));
}

/**
 * Rows of the sky bands at the top of the scene; stars and the moon are drawn there only.
 * @internal Exported for tests and tools; the game does not import it.
 */
export const SKY_ROWS = 48;
/** The hill's name in the colour the original gives a replay's file name there (0xCB). */
const TITLE_INK = 0xcb;
/** Prompts: the height of a line of text with its spacing, and the gap between the last line and the bar. */
const PROMPT_LINE_PX = 10;
const PROMPT_BOTTOM_GAP_PX = 3;
/** Rows from the jumper's foot to the first hint under it: the skis of a jumper in the air reach below the foot. */
const HINT_BELOW_FOOT_PX = 12;
/** Seconds left on the gate that are counted down on the plate. */
const GATE_COUNTDOWN_SECONDS = 5;

/** Where in the picture the jumper stands, as shares of its width and height. */
export interface PreviewAnchor {
  xShare: number;
  yShare: number;
}

const PREVIEW_ANCHOR: PreviewAnchor = { xShare: 0.5, yShare: 0.55 };

/** The hill a preview is drawn on. */
export interface PreviewHill {
  profile: HillProfile;
  kPointM: number;
  look: HillLook;
}

/**
 * The jumper on the hill without the interface (outfit preview, icons): the scene of the jump view, cut out
 * around the jumper so that he stands at `anchor` of the picture wherever the scene allows.
 */
export function drawJumperPreview(
  fb: FrameBuffer,
  m: { hill: PreviewHill; state: JumpSimState; outfit: Outfit },
  anchor: PreviewAnchor = PREVIEW_ANCHOR,
): void {
  const width = Math.max(VIEW_MIN_WIDTH_PX, fb.width);
  const height = Math.max(VIEW_HEIGHT_PX, fb.height);
  const scene = new FrameBuffer(width, height);
  withLook({ lighting: "day", fog: false }, () =>
    drawHillScene(
      scene,
      {
        profile: m.hill.profile,
        kPointM: m.hill.kPointM,
        look: m.hill.look,
        state: m.state,
        outfit: m.outfit,
        leader: false,
        recordM: 0,
        pixelWidth: SQUARE_PIXEL_WIDTH,
      },
      height - 1,
    ),
  );
  const jumper = jumperInPicture(width, SQUARE_PIXEL_WIDTH);
  const left = Math.min(width - fb.width, Math.max(0, Math.round(jumper.x - anchor.xShare * fb.width)));
  const top = Math.min(height - fb.height, Math.max(0, Math.round(jumper.y - anchor.yShare * fb.height)));
  for (let y = 0; y < fb.height; y++) {
    const from = (top + y) * width + left;
    fb.pixels.set(scene.pixels.subarray(from, from + fb.width), y * fb.width);
  }
}

/** Draws one frame of the jump at the logical resolution. */
export function drawJumpView(fb: FrameBuffer, m: JumpViewModel): void {
  const scenery = m.scenery ?? DAY_SCENERY;
  withLook({ lighting: scenery.lighting, fog: scenery.fog }, () => drawScene(fb, m, scenery));
}

function drawScene(fb: FrameBuffer, m: JumpViewModel, scenery: Scenery): void {
  const night = scenery.lighting === "night";
  // Fog hides the stars and the moon.
  const clearNight = night && !scenery.fog;
  const s = m.state;
  const h = m.profile;
  const groundBottom = fb.height - BAR_HEIGHT_PX;
  const lightsOn = scenery.lighting !== "day";
  const targetM = m.contest?.neededDistanceM ?? null;
  const sceneFrame = m.sceneFrame ?? m.frame;
  drawHillScene(
    fb,
    {
      profile: h,
      kPointM: m.kPointM,
      look: m.look ?? DEFAULT_HILL_LOOK,
      state: s,
      outfit: m.outfit ?? DEFAULT_OUTFIT,
      leader: m.leader ?? false,
      recordM: m.recordM ?? 0,
      ...(targetM === null ? {} : { targetM }),
      pixelWidth: SQUARE_PIXEL_WIDTH,
      ...(scenery.lighting === "day" ? {} : { floodlights: scenery.lighting }),
      ...(m.ghost === undefined ? {} : { ghost: m.ghost, drawGhost: (f, g, a) => drawGhost(f, h, g, a) }),
    },
    groundBottom - 1,
    {
      afterSky: (view, c) => {
        if (clearNight) drawNightSky(c, h, m.look ?? DEFAULT_HILL_LOOK, view, sceneFrame, SKY_ROWS);
      },
      afterBackground: (view) => {
        if (!night) drawBirds(fb, h, view, sceneFrame);
      },
      afterFarFence: (view) => {
        if (lightsOn) drawFloodlights(fb, h, view);
        drawWindSocks(fb, h, view, s, sceneFrame);
      },
      afterInrun: (view, railPx) => {
        if (lightsOn) drawInrunLamps(fb, h, view, railPx);
      },
    },
  );
  if (scenery.snowfall) {
    const cam = { x: s.jumper.xM, y: s.jumper.yM, cx: fb.width / 2, cy: groundBottom / 2 };
    drawSnowfall(fb, m.windDriftM ?? { x: 0, y: 0 }, cam, sceneFrame, groundBottom);
  }
  // HUD: the hill, the wind box (the only wind reading, as in the original), prompts, notes.
  drawText(
    fb,
    Math.max(TITLE_AT_PX.x, m.titleInsetPx ?? 0),
    m.titleTopPx ?? TITLE_AT_PX.y,
    UI_TEXT.hillLabel(m.hillName, m.kPointM),
    {
      ramp: TITLE_INK,
    },
  );
  drawWindBox(fb, s);
  drawStartLight(fb, s);
  drawNeededToLead(fb, m);
  const finished = s.logic.finished;
  const notesShown = notesShownBy(s.logic, m.frame);
  const promptLines = prompt(m, nextJumpAllowed(s.logic, m.frame));
  drawPrompts(fb, m, promptLines, groundBottom);
  // A disqualified jump (no distance) has no judges' notes to show.
  if (finished && s.logic.distanceM > 0) drawNotes(fb, s, m.frame);
  drawContestPlate(fb, m, groundBottom);
  drawBar(fb, m, groundBottom, notesShown);
}

/** The start line on its plate at the gate, later the hints above the bar; between the touch areas where they lie. */
function drawPrompts(fb: FrameBuffer, m: JumpViewModel, promptLines: readonly string[], groundBottom: number): void {
  const L = m.state.logic;
  const span = m.hintSpanPx;
  // What is left out for room: the areas name leaning and both landings, not the timing or the narrow telemark.
  const highest = jumperInPicture(fb.width, SQUARE_PIXEL_WIDTH).y + HINT_BELOW_FOOT_PX;
  const maxLines = Math.floor((groundBottom - PROMPT_BOTTOM_GAP_PX - highest) / PROMPT_LINE_PX);
  const fitted = (lines: readonly string[]) =>
    span === undefined ? lines : hintsThatFit(lines, span.right - span.left - 2 * PLATE_PAD_X, maxLines);
  const countdown = L.phase === PHASE.gate ? L.startCountdown : 0;
  if (L.phase === PHASE.gate && (promptLines.length > 0 || (countdown > 0 && countdown <= GATE_COUNTDOWN_SECONDS))) {
    const timed = countdown > 0 && countdown <= GATE_COUNTDOWN_SECONDS ? [UI_TEXT.hud.startIn(countdown)] : [];
    const beside = span === undefined ? { x: 4 } : { x: span.left + PLATE_PAD_X };
    const anchor = m.controls === "mouse" ? { x: 0, centre: true } : beside;
    drawCaptionAbove(fb, fitted([...timed, ...promptLines]), groundBottom, 4, anchor);
    return;
  }
  // At the bottom of the picture, above the bar: the jumper is always in its upper part, and three lines in
  // the middle of the sky covered him.
  const lines = fitted(promptLines);
  const middle = span === undefined ? fb.width / 2 : (span.left + span.right) / 2;
  const firstLineY = groundBottom - PROMPT_BOTTOM_GAP_PX - lines.length * PROMPT_LINE_PX;
  lines.forEach((line, i) => {
    const x = Math.round(middle - textWidth(line) / 2);
    drawText(fb, x, firstLineY + i * PROMPT_LINE_PX, line, color("white"), color("black"));
  });
}
