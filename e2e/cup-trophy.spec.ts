import type { Page } from "@playwright/test";
import { INDIVIDUAL_CUP, TEAM_CUP } from "./support/crawl";
import { endsDrawn } from "./support/competition";
import { expect, test } from "./support/fixtures";
import { layoutProblems } from "./support/layout-audit";

/** The end screen from the narrowest phone to a computer, and on a phone held sideways. */
const SIZES = [
  { width: 320, height: 640 },
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1280, height: 800 },
  { width: 667, height: 375 },
] as const;

/** What is wrong with the trophy as laid out: a text of the podium under it, or room taken from the winner's name. */
const trophyProblems = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const trophy = document.querySelector(".cup-step-1 .cup-trophy");
    const name = document.querySelector(".cup-step-1 .cup-step-name");
    if (!(trophy instanceof SVGSVGElement) || !(name instanceof HTMLElement)) return ["no trophy or no winner"];
    const winner = name.textContent;
    // A name that just fits one line at 320 px, as who wins differs from cup to cup.
    name.textContent = "Aatu Lehtovaara";
    const found: string[] = [];
    const box = trophy.getBoundingClientRect();
    if (box.width === 0 || box.height === 0) found.push("the trophy has no box");
    for (const text of document.querySelectorAll(".cup-step-name, .cup-step-points, .cup-step-wins")) {
      const other = text.getBoundingClientRect();
      const across = Math.min(box.right, other.right) - Math.max(box.left, other.left);
      const down = Math.min(box.bottom, other.bottom) - Math.max(box.top, other.top);
      if (across > 0 && down > 0) found.push(`the trophy covers "${text.textContent.trim()}"`);
    }
    const height = name.offsetHeight;
    trophy.style.display = "none";
    if (name.offsetHeight !== height) found.push("the trophy takes room from the winner's name");
    trophy.style.removeProperty("display");
    name.textContent = winner;
    return found;
  });

test.use({ locale: "de-DE" });

for (const tour of [INDIVIDUAL_CUP, TEAM_CUP]) {
  test(`the trophy at the end of ${tour.name} leaves every text whole at every width`, async ({ page, traits }) => {
    test.slow();
    await tour.walk({ page, traits, language: "de", visit: async () => {} });
    const problems: string[] = [];
    for (const size of SIZES) {
      await page.setViewportSize(size);
      const cut = (await endsDrawn(page.locator(".cup-step-name"))).flatMap((ok, at) =>
        ok ? [] : [`name ${at} is cut`],
      );
      for (const problem of [...(await layoutProblems(page)), ...(await trophyProblems(page)), ...cut]) {
        problems.push(`${size.width} x ${size.height}: ${problem}`);
      }
    }
    expect(problems).toEqual([]);
  });
}
