import { describe, expect, it } from "vitest";
import { nudgeViewport } from "./viewport-nudge";

const PAGE_VIEWPORT = "width=device-width, initial-scale=1.0, viewport-fit=cover";
const NUDGED = `${PAGE_VIEWPORT}, maximum-scale=1`;

/** A viewport tag that records every content it is given. */
function recordingTag() {
  const contents: string[] = [];
  return {
    contents,
    setAttribute: (_name: string, value: string) => {
      contents.push(value);
    },
  };
}

describe("nudgeViewport", () => {
  it("changes the description for one frame, then gives the page its own again", () => {
    const tag = recordingTag();
    const frames: (() => void)[] = [];
    nudgeViewport(tag, PAGE_VIEWPORT, (run) => frames.push(run));
    expect(tag.contents).toEqual([NUDGED]);
    expect(frames).toHaveLength(1);
    frames[0]?.();
    expect(tag.contents).toEqual([NUDGED, PAGE_VIEWPORT]);
  });

  it("ends on the page's own description when a second return comes before the first one's frame", () => {
    const tag = recordingTag();
    const frames: (() => void)[] = [];
    nudgeViewport(tag, PAGE_VIEWPORT, (run) => frames.push(run));
    nudgeViewport(tag, PAGE_VIEWPORT, (run) => frames.push(run));
    for (const frame of frames) frame();
    expect(tag.contents).toEqual([NUDGED, NUDGED, PAGE_VIEWPORT, PAGE_VIEWPORT]);
  });
});
