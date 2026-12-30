import { countedPoints } from "../game/competition";
import { resultAfterJump } from "../game/competition-board";
import { PHASE } from "../sim/jump-logic";
import type { JumpSimState } from "../sim/jump-sim";
import { formatDistance, formatPoints } from "../text/decimal";
import { UI_TEXT } from "../text/ui-text";
import type { FrameBuffer } from "./frame-buffer";
import { HUD_TOP_RIGHT_RESERVED_PX } from "./jump-view-hud";
import { color } from "./palette";
import { drawText, textWidth } from "./pixel-font";
import { TITLE_AT_PX, type JumpViewModel } from "./jump-view-model";

/** The dark plate behind a caption over the picture, as the screens draw it: rgb(16 16 24 / 80%). */
const PLATE = { red: 16, green: 16, blue: 24, alpha: 0.8 } as const;
/** Padding of a caption plate around its lines, and the rows between the tops of two lines. */
export const PLATE_PAD_X = 4;
const PLATE_PAD_Y = 2;
const LINE_ROWS = 10;
/** Rows from a capital's top to the lowest shadow pixel of a glyph with a mark above it. */
const GLYPH_ROWS = 10;
const MARK_ABOVE_ROWS = 2;

function mix(under: number, over: number): number {
  return Math.round(under + (over - under) * PLATE.alpha);
}

/** Covers a rectangle of the picture with the dark plate colour, at four fifths. */
function drawPlate(fb: FrameBuffer, x: number, y: number, width: number, height: number): void {
  const x0 = Math.max(0, Math.round(x));
  const y0 = Math.max(0, Math.round(y));
  const x1 = Math.min(fb.width, Math.round(x + width));
  const y1 = Math.min(fb.height, Math.round(y + height));
  const pixels = fb.pixels;
  for (let py = y0; py < y1; py++) {
    for (let px = x0; px < x1; px++) {
      const at = py * fb.width + px;
      const under = pixels[at] ?? 0;
      const red = mix(under & 0xff, PLATE.red);
      const green = mix((under >>> 8) & 0xff, PLATE.green);
      const blue = mix((under >>> 16) & 0xff, PLATE.blue);
      pixels[at] = (under & 0xff000000) | (blue << 16) | (green << 8) | red;
    }
  }
}

/** A caption over the picture on its dark plate: lines set from `top`, anchored left or centred. */
function drawCaption(
  fb: FrameBuffer,
  lines: readonly string[],
  top: number,
  anchor: { x: number; centre?: boolean },
): void {
  if (lines.length === 0) return;
  const widest = Math.max(...lines.map(textWidth));
  const plateWidth = widest + 2 * PLATE_PAD_X;
  const plateTop = top - MARK_ABOVE_ROWS - PLATE_PAD_Y;
  const plateHeight = (lines.length - 1) * LINE_ROWS + GLYPH_ROWS + 2 * PLATE_PAD_Y;
  const plateLeft = anchor.centre === true ? Math.round((fb.width - plateWidth) / 2) : anchor.x - PLATE_PAD_X;
  drawPlate(fb, Math.max(0, plateLeft), plateTop, plateWidth, plateHeight);
  const textLeft = Math.max(PLATE_PAD_X, plateLeft + PLATE_PAD_X);
  lines.forEach((line, i) => {
    const x = anchor.centre === true ? Math.round((fb.width - textWidth(line)) / 2) : textLeft;
    drawText(fb, x, top + i * LINE_ROWS, line, color("white"));
  });
}

/** Height of a caption of `lines` lines, in rows from the top of its first capitals to the bottom of its plate. */
function captionHeight(lines: number): number {
  return lines === 0 ? 0 : (lines - 1) * LINE_ROWS + GLYPH_ROWS + 2 * PLATE_PAD_Y;
}

/** Where a word too wide for a line may break: between characters, keeping Latin runs and closing marks whole. */
const WORD_PIECES = /(?:[!-~]+|.)[、。）」：]*/gu;

/** The parts of a word that may stand on lines of their own; a Latin run too wide for a line goes letter by letter. */
function wordPieces(word: string, widthPx: number): string[] {
  if (textWidth(word) <= widthPx) return [word];
  return (word.match(WORD_PIECES) ?? [word]).flatMap((run) => (textWidth(run) <= widthPx ? [run] : Array.from(run)));
}

/** The lines broken between words so that each is at most `widthPx` wide; a longer word is broken inside. */
function wrapLines(lines: readonly string[], widthPx: number): string[] {
  return lines.flatMap((line) => {
    const wrapped: string[] = [];
    for (const word of line.split(" ")) {
      // Japanese puts no spaces between words.
      wordPieces(word, widthPx).forEach((piece, i) => {
        const last = wrapped.at(-1);
        const joined = last === undefined ? piece : `${last}${i === 0 ? " " : ""}${piece}`;
        if (last !== undefined && textWidth(joined) <= widthPx) wrapped[wrapped.length - 1] = joined;
        else wrapped.push(piece);
      });
    }
    return wrapped;
  });
}

/** The hints wrapped to `widthPx`, whole ones from the first on, as many as `maxLines` lines hold. */
export function hintsThatFit(hints: readonly string[], widthPx: number, maxLines: number): string[] {
  const wrapped = hints.map((hint) => wrapLines([hint], widthPx));
  const over = wrapped.findIndex((_, i) => wrapped.slice(0, i + 1).flat().length > maxLines);
  return wrapped.slice(0, over === -1 ? wrapped.length : over).flat();
}

/** The first and second line of a text with a colon, split there for a narrow picture. */
function splitAtColon(text: string): [string, string] | null {
  const at = text.search(/[:：]/u);
  if (at <= 0) return null;
  const first = text.slice(0, at + 1);
  const rest = text.slice(at + 1).trim();
  return rest === "" ? null : [first, rest];
}

/** Rows from the hill's name to the points needed to lead under it. */
const NEEDED_BELOW_TITLE_PX = 12;
/** The ink of that caption, the yellow the original uses (0xCD). */
const NEEDED_INK = 0xcd;

/**
 * In a competition, while the jumper waits on the gate and the countdown runs: the points that would equal the
 * leader and the distance they take, on a dark plate under the hill's name, which moves with the name where a button
 * lies over that corner. On a phone, and where one line would reach the start light, the text takes two.
 */
export function drawNeededToLead(fb: FrameBuffer, m: JumpViewModel): void {
  const needed = m.contest?.neededPoints ?? null;
  const distance = m.contest?.neededDistanceM ?? null;
  const L = m.state.logic;
  if (needed === null || distance === null || L.phase !== PHASE.gate || L.startCountdown <= 0) return;
  const text = UI_TEXT.hud.neededToLead(formatPoints(needed, m.pointsRule), String(distance));
  const left = Math.max(PLATE_PAD_X, m.titleInsetPx ?? 0);
  const fits = left + textWidth(text) + PLATE_PAD_X <= fb.width - HUD_TOP_RIGHT_RESERVED_PX;
  const pair = m.controls === "mouse" && fits ? null : splitAtColon(text);
  const lines = pair ?? [text];
  const widest = Math.max(...lines.map(textWidth));
  const plateWidth = widest + 2 * PLATE_PAD_X;
  const top = (m.titleTopPx ?? TITLE_AT_PX.y) + NEEDED_BELOW_TITLE_PX;
  const plateTop = top - MARK_ABOVE_ROWS - PLATE_PAD_Y;
  drawPlate(
    fb,
    left - PLATE_PAD_X,
    plateTop,
    plateWidth,
    (lines.length - 1) * LINE_ROWS + GLYPH_ROWS + 2 * PLATE_PAD_Y,
  );
  lines.forEach((line, i) => {
    drawText(fb, left, top + i * LINE_ROWS, line, { ramp: NEEDED_INK });
  });
}

/** Lines of the plate the competition shows after a jump: the fall, the first jump, the total and the place. */
function contestPlateLines(m: JumpViewModel, s: JumpSimState): string[] {
  const contest = m.contest;
  if (contest === undefined || !s.logic.finished) return [];
  const L = s.logic;
  const half = m.halfMetres === true;
  const points = m.contestDisqualification === undefined ? L.points : countedPoints(L, m.contestDisqualification);
  const after = resultAfterJump(contest, points);
  const jumps = contest.jumpsAfter;
  const lines: string[] = [];
  if (L.fallType !== 0) lines.push(UI_TEXT.hud.phase.crash);
  if (contest.firstDistanceM !== null && contest.firstPoints !== null) {
    lines.push(
      UI_TEXT.hud.contestFirst(
        UI_TEXT.hud.distance(formatDistance(contest.firstDistanceM, half)),
        formatPoints(contest.firstPoints, m.pointsRule),
      ),
    );
    lines.push(UI_TEXT.hud.contestSum(formatPoints(after.totalPoints, m.pointsRule)));
  }
  lines.push(UI_TEXT.hud.contestPlace(after.place, jumps));
  return lines;
}

/** Draws a caption with the bottom of its plate `gap` rows above `bottomEdge`. */
export function drawCaptionAbove(
  fb: FrameBuffer,
  lines: readonly string[],
  bottomEdge: number,
  gap: number,
  anchor: { x: number; centre?: boolean },
): void {
  if (lines.length === 0) return;
  const plateTop = bottomEdge - gap - captionHeight(lines.length);
  const capTop = plateTop + MARK_ABOVE_ROWS + PLATE_PAD_Y;
  drawCaption(fb, lines, capTop, anchor);
}

/** Draws the plate of the competition after a jump, above the bar (and above the computer's hints). */
export function drawContestPlate(fb: FrameBuffer, m: JumpViewModel, groundBottom: number): void {
  const lines = contestPlateLines(m, m.state);
  if (lines.length === 0) return;
  const mouse = m.controls === "mouse";
  drawCaptionAbove(fb, lines, groundBottom, mouse ? 21 : 4, mouse ? { x: 0, centre: true } : { x: 4 });
}
