// The words a player reads or hears on a page, for the tests of the translation.
import type { Page } from "@playwright/test";

/**
 * Words in Latin letters of the state the page is in that are not on the list: those in the title, in the text of
 * the page (also the text only a screen reader gets) and in the attributes that are read out or shown.
 */
export async function foreignWords(page: Page, allowed: ReadonlySet<string>): Promise<string[]> {
  const texts = await page.evaluate(() => {
    const ATTRIBUTES = ["aria-label", "aria-description", "aria-valuetext", "alt", "title", "placeholder"];
    const unseen = (element: Element): boolean =>
      element.closest("script, style, noscript, template, [hidden]") !== null;
    const found = [document.title];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
      if (node.parentElement !== null && !unseen(node.parentElement)) found.push(node.textContent ?? "");
    }
    for (const element of document.body.querySelectorAll("*")) {
      if (unseen(element)) continue;
      for (const name of ATTRIBUTES) found.push(element.getAttribute(name) ?? "");
      if (element instanceof HTMLInputElement && ["button", "submit", "reset"].includes(element.type)) {
        found.push(element.value);
      }
    }
    return found;
  });
  // NFKC reads the wide letters of Japanese units as the letters they stand for; a soft hyphen only marks where a
  // word may be divided, so the word stays whole.
  const words = texts.flatMap(
    (text) =>
      text
        .normalize("NFKC")
        .replaceAll("\u00ad", "")
        .match(/\p{Script=Latin}+/gu) ?? [],
  );
  return [...new Set(words)].filter((word) => !allowed.has(word));
}
