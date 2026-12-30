import { describe, expect, it } from "vitest";
import { TITLE_PAUSE_INSET_WORST_PX } from "../hills/hill-title";
import { VIEW_HEIGHT_PX, VIEW_MIN_WIDTH_PX } from "../render/jump-view";
import { afterJumpTopFor, hintSpanFor, pictureSize, titlePlaceFor } from "./jump-picture";

describe("picture size", () => {
  it("fills a stage of the picture's own shape to its edges", () => {
    expect(pictureSize(712, 400, 1)).toEqual({ widthPx: 356, cssWidthPx: 712, cssHeightPx: 400 });
  });

  it("is the same on the page at any device pixel ratio", () => {
    expect(pictureSize(712, 400, 2)).toEqual({ widthPx: 356, cssWidthPx: 712, cssHeightPx: 400 });
  });

  it("never shows a game pixel smaller than a device pixel", () => {
    const size = pictureSize(100, 50, 1);
    expect(size.cssHeightPx).toBe(VIEW_HEIGHT_PX);
    expect(size.cssWidthPx).toBe(size.widthPx);
  });
});

/** A rectangle on the page, as getBoundingClientRect gives it. */
const rect =
  (left: number, top: number, width: number, height: number): (() => DOMRect) =>
  () => {
    const box = { left, top, width, height, x: left, y: top, right: left + width, bottom: top + height };
    return { ...box, toJSON: () => box };
  };

describe("title place", () => {
  it("starts where the hill format expects at worst: right of a touch pause button at the smallest scale", () => {
    // The button as the stylesheet places it in landscape: 44 px wide, 8 + 6 px from the corner of the picture. At
    // exactly one CSS pixel per game pixel it lies below the title's rows; just above that it covers them.
    const scale = 1.01;
    const picture = { getBoundingClientRect: rect(0, 0, VIEW_MIN_WIDTH_PX * scale, VIEW_HEIGHT_PX * scale) };
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a stand-in for the one method the code reads
    const canvas = picture as HTMLCanvasElement;
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a stand-in for the one method the code reads
    const pause = { getBoundingClientRect: rect(14, 14, 44, 44) } as HTMLElement;
    expect(titlePlaceFor(canvas, pause, VIEW_MIN_WIDTH_PX).insetPx).toBe(TITLE_PAUSE_INSET_WORST_PX);
  });
});

/** A canvas of a jump screen with its two touch areas, each a rectangle on the page. */
function canvasWithAreas(picture: () => DOMRect, left: () => DOMRect, right: () => DOMRect): HTMLCanvasElement {
  const areas: Record<string, object> = {
    ".touch-pad-left": { getBoundingClientRect: left },
    ".touch-pad-right": { getBoundingClientRect: right },
  };
  const game = { querySelector: (selector: string) => areas[selector] ?? null };
  const canvas = { getBoundingClientRect: picture, closest: () => game };
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a stand-in for the methods the code reads
  return canvas as unknown as HTMLCanvasElement;
}

describe("free columns for the hints", () => {
  const sideways = rect(0, 0, 844, 390);

  it("lie between the areas of a phone held sideways, with a margin", () => {
    const canvas = canvasWithAreas(sideways, rect(12, 220, 200, 130), rect(592, 220, 240, 130));
    // 1.95 CSS px per game pixel: the areas end at column 108.7 and start at column 303.6.
    expect(hintSpanFor(canvas, 433)).toEqual({ left: 111, right: 301 });
  });

  it("are the whole picture where the areas stand under it", () => {
    const canvas = canvasWithAreas(rect(0, 0, 390, 300), rect(12, 400, 180, 130), rect(198, 400, 180, 130));
    expect(hintSpanFor(canvas, 260)).toBeUndefined();
  });

  it("are the whole picture where unseen halves steer it", () => {
    const canvas = canvasWithAreas(sideways, rect(0, 0, 422, 390), rect(422, 0, 422, 390));
    expect(hintSpanFor(canvas, 433)).toBeUndefined();
  });

  it("are the whole picture on a screen higher than a phone held sideways", () => {
    const canvas = canvasWithAreas(rect(0, 0, 1080, 810), rect(12, 640, 200, 130), rect(828, 640, 240, 130));
    expect(hintSpanFor(canvas, 267)).toBeUndefined();
  });
});

/** A canvas of a jump screen with its after-jump buttons, each a rectangle on the page. */
function canvasWithHints(picture: () => DOMRect, hints: (() => DOMRect) | null): HTMLCanvasElement {
  const game = {
    querySelector: (selector: string) =>
      selector === ".after-jump-hints" && hints !== null ? { getBoundingClientRect: hints } : null,
  };
  const canvas = { getBoundingClientRect: picture, closest: () => game };
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a stand-in for the methods the code reads
  return canvas as unknown as HTMLCanvasElement;
}

describe("the top of the after-jump buttons over the picture", () => {
  const sideways = rect(0, 0, 844, 390);

  it("is the first row of the buttons on a phone held sideways", () => {
    const canvas = canvasWithHints(sideways, rect(12, 300, 418, 48));
    // 1.95 CSS px per game pixel: the buttons start at row 153.
    expect(afterJumpTopFor(canvas, 433)).toBe(153);
  });

  it("leaves the picture whole where the buttons stand under it or are hidden", () => {
    const under = canvasWithHints(rect(0, 0, 390, 300), rect(12, 320, 360, 48));
    expect(afterJumpTopFor(under, 260)).toBeUndefined();
    const hidden = canvasWithHints(sideways, rect(12, 300, 0, 48));
    expect(afterJumpTopFor(hidden, 433)).toBeUndefined();
    const none = canvasWithHints(sideways, null);
    expect(afterJumpTopFor(none, 433)).toBeUndefined();
  });
});
