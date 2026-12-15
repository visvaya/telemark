/**
 * An installed game on an iPhone can come back from a page it opened (the browser inside the app, where the phone
 * was turned) still laid out for the width it had before: the game fills part of the screen and the rest stays
 * white until the phone is turned again. A different description of the viewport for one frame, then the page's
 * own again, is meant to make the browser lay the page out for the screen it has now (a workaround: no fix of the
 * browser is known). `pageContent` is the page's own description, read once when the page loads, so a return that
 * comes before the last one's frame does not take the changed description for the page's own.
 */
export function nudgeViewport(
  tag: Pick<Element, "setAttribute">,
  pageContent: string,
  nextFrame: (run: () => void) => void,
): void {
  tag.setAttribute("content", `${pageContent}, maximum-scale=1`);
  nextFrame(() => {
    tag.setAttribute("content", pageContent);
  });
}
