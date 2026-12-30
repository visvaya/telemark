import { FrameBuffer } from "../render/frame-buffer";
import { VIEW_HEIGHT_PX, pictureScale, viewWidthFor } from "../render/jump-view";
import type { HintSpan } from "../render/jump-view-model";

/** The picture of the jump in game pixels, and the same bytes as the canvas takes them. */
export interface JumpPicture {
  fb: FrameBuffer;
  image: ImageData;
}

export function makePicture(width: number): JumpPicture {
  const fb = new FrameBuffer(width, VIEW_HEIGHT_PX);
  return { fb, image: new ImageData(fb.bytes, width, VIEW_HEIGHT_PX) };
}

/** Game pixels between the pause button and the name of the hill beside it. */
const TITLE_GAP_PX = 3;
/** Rows of game pixels at the top of the picture that hold the name of the hill, a mark under a letter included. */
const TITLE_ROWS_PX = 14;

/** Rows of a capital in the picture's font, by which the name of the hill is centred on the pause button. */
const CAP_ROWS_PX = 6;

/** Where the name of the hill starts when the pause button lies over the top left corner. */
export interface TitlePlace {
  /** Game pixels from the left edge of the picture; zero when the button is elsewhere. */
  insetPx: number;
  /** Row of the name's capitals, centred on the button; null when the button is elsewhere. */
  topPx: number | null;
}

/**
 * Where the name of the hill goes to clear the pause button, which lies over the top left corner with tilt
 * steering in landscape: to its right and level with its middle.
 */
export function titlePlaceFor(canvas: HTMLCanvasElement, pause: HTMLElement | null, widthPx: number): TitlePlace {
  const none = { insetPx: 0, topPx: null };
  if (pause === null) return none;
  const picture = canvas.getBoundingClientRect();
  const button = pause.getBoundingClientRect();
  if (picture.width === 0 || button.width === 0) return none;
  const scale = picture.width / widthPx;
  const overTitle =
    button.right > picture.left &&
    button.left < picture.right &&
    button.bottom > picture.top &&
    button.top < picture.top + TITLE_ROWS_PX * scale;
  if (!overTitle) return none;
  const middle = ((button.top + button.bottom) / 2 - picture.top) / scale;
  return {
    insetPx: Math.ceil((button.right - picture.left) / scale) + TITLE_GAP_PX,
    topPx: Math.max(1, Math.round(middle - CAP_ROWS_PX / 2)),
  };
}

/** The height in CSS pixels up to which a picture is that of a phone held sideways, as the stylesheets take it. */
const SIDEWAYS_PHONE_MAX_HEIGHT_PX = 520;
/** Game pixels kept between a touch area and a hint. */
const HINT_GAP_PX = 2;

/**
 * The columns of the picture between the two touch areas, on a phone held sideways, where they lie over its bottom
 * corners; undefined where the hints have the whole picture.
 */
export function hintSpanFor(canvas: HTMLCanvasElement, widthPx: number): HintSpan | undefined {
  const game = canvas.closest(".game");
  const leftArea = game?.querySelector(".touch-pad-left");
  const rightArea = game?.querySelector(".touch-pad-right");
  if (!leftArea || !rightArea) return undefined;
  const picture = canvas.getBoundingClientRect();
  if (picture.height === 0 || picture.height > SIDEWAYS_PHONE_MAX_HEIGHT_PX) return undefined;
  const left = leftArea.getBoundingClientRect();
  const right = rightArea.getBoundingClientRect();
  // Under an upright picture the areas cover nothing of it; the unseen halves of whole-screen steering meet.
  const over = left.width > 0 && right.width > 0 && left.top < picture.bottom && right.top < picture.bottom;
  if (!over || right.left - left.right < 1) return undefined;
  const scale = picture.width / widthPx;
  return {
    left: Math.ceil((left.right - picture.left) / scale) + HINT_GAP_PX,
    right: Math.floor((right.left - picture.left) / scale) - HINT_GAP_PX,
  };
}

/**
 * The top row of the after-jump buttons of a touch screen, where they lie over the picture; undefined where they cover
 * nothing of it.
 */
export function afterJumpTopFor(canvas: HTMLCanvasElement, widthPx: number): number | undefined {
  const hints = canvas.closest(".game")?.querySelector(".after-jump-hints");
  if (!hints) return undefined;
  const picture = canvas.getBoundingClientRect();
  const box = hints.getBoundingClientRect();
  if (picture.width === 0 || box.width === 0 || box.top >= picture.bottom) return undefined;
  return Math.floor((box.top - picture.top) / (picture.width / widthPx));
}

/** How the canvas is sized for a stage: game pixels across, and the size on the page in CSS pixels. */
export interface PictureSize {
  widthPx: number;
  cssWidthPx: number;
  cssHeightPx: number;
}

/**
 * As many game pixels across as the shape of the stage asks for, scaled to its edges: in a window as in full
 * screen, a frame around the picture is worse than game pixels that differ by a fraction of a device pixel.
 */
export function pictureSize(stageWidthPx: number, stageHeightPx: number, devicePixelRatio: number): PictureSize {
  const widthPx = viewWidthFor(stageWidthPx, stageHeightPx);
  const fill = Math.min(
    (stageWidthPx * devicePixelRatio) / widthPx,
    (stageHeightPx * devicePixelRatio) / VIEW_HEIGHT_PX,
  );
  const scale = pictureScale(fill);
  return {
    widthPx,
    cssWidthPx: (widthPx * scale) / devicePixelRatio,
    cssHeightPx: (VIEW_HEIGHT_PX * scale) / devicePixelRatio,
  };
}
