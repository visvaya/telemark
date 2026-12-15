import { describe, expect, it } from "vitest";
import { nudgeViewport, type ViewportTag } from "./viewport-nudge";

const PAGE_VIEWPORT = "width=device-width, initial-scale=1.0, viewport-fit=cover";

/** A viewport tag that records every content it is given. */
function recordingTag(initial: string | null): ViewportTag & { contents: string[] } {
  const contents: string[] = [];
  let content = initial;
  return {
    contents,
    getAttribute: () => content,
    setAttribute: (_name, value) => {
      content = value;
      contents.push(value);
    },
  };
}

describe("nudgeViewport", () => {
  it("changes the description for one frame, then gives the page its own again", () => {
    const tag = recordingTag(PAGE_VIEWPORT);
    const frames: (() => void)[] = [];
    nudgeViewport(tag, (run) => frames.push(run));
    expect(tag.contents).toEqual([`${PAGE_VIEWPORT}, maximum-scale=1`]);
    expect(frames).toHaveLength(1);
    frames[0]?.();
    expect(tag.contents).toEqual([`${PAGE_VIEWPORT}, maximum-scale=1`, PAGE_VIEWPORT]);
    expect(tag.getAttribute("content")).toBe(PAGE_VIEWPORT);
  });

  it("leaves a tag without a description alone", () => {
    const tag = recordingTag(null);
    const frames: (() => void)[] = [];
    nudgeViewport(tag, (run) => frames.push(run));
    expect(tag.contents).toEqual([]);
    expect(frames).toEqual([]);
  });
});
