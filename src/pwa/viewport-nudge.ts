/** The part of the page's `<meta name="viewport">` element that the nudge needs. */
export interface ViewportTag {
  getAttribute(name: "content"): string | null;
  setAttribute(name: "content", value: string): void;
}

/**
 * An installed game on an iPhone can come back from a page it opened (the browser inside the app, where the phone
 * was turned) still laid out for the width it had before: the game fills part of the screen and the rest stays
 * white until the phone is turned again. A different description of the viewport for one frame, then the page's
 * own again, makes the browser lay the page out for the screen it has now.
 */
export function nudgeViewport(tag: ViewportTag, nextFrame: (run: () => void) => void): void {
  const content = tag.getAttribute("content");
  if (content === null) return;
  tag.setAttribute("content", `${content}, maximum-scale=1`);
  nextFrame(() => {
    tag.setAttribute("content", content);
  });
}
