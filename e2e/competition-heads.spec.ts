import type { Page } from "@playwright/test";
import type { LanguageId } from "../src/text/language";
import { button, openMenu, press } from "./support/app";
import { CATALOGS } from "./support/catalogs";
import { startCpuCup, startCpuTeamCup } from "./support/competition";
import { expect, test } from "./support/fixtures";
import { layoutProblems } from "./support/layout-audit";

const NEXT_ROUND = /^Następna seria$/;

/** The words of the table heads of a language in place of the Polish ones, and a fall at the longest usual distance. */
const speakHeads = (page: Page, language: LanguageId): Promise<void> => {
  const words = (catalog: (typeof CATALOGS)[LanguageId]): string[] => {
    const { columns, cupPoints } = catalog.competition;
    const byRound = [1, 2].flatMap((round) => [columns.jump(round), columns.series(round)]);
    return [columns.placeShort, columns.startNumberShort, columns.name, columns.team, columns.jumper, columns.loss]
      .concat([columns.distance, columns.wins, cupPoints])
      .concat(byRound);
  };
  const foreign = words(CATALOGS[language]);
  const pairs = words(CATALOGS.pl).map((polish, at) => [polish, foreign[at] ?? ""] as const);
  return page.locator(".contest-table").evaluateAll(
    (tables, { said, fall }) => {
      const heads = tables.flatMap((table) => [...table.querySelectorAll("thead th, thead th span")]);
      for (const head of heads) {
        const word = said.find(([polish]) => head.childElementCount === 0 && head.textContent === polish);
        if (word !== undefined) head.textContent = word[1];
      }
      const jumps = tables.flatMap((table) => [...table.querySelectorAll(".contest-row:first-child .contest-jump")]);
      for (const jump of jumps) {
        const distance = jump.querySelector(".contest-distance");
        if (distance === null) continue;
        distance.innerHTML = '130,25<span class="contest-unit"> m</span>';
        jump.querySelector(":scope > .contest-fell")?.remove();
        distance.insertAdjacentHTML("afterend", ` <span class="contest-fell">${fall}</span>`);
      }
    },
    { said: pairs, fall: CATALOGS[language].competition.fell },
  );
};

// The Japanese font loads with its language, so its boards have tests of their own beside the competition's.
const LANGUAGES = ["pl", "en", "de", "nb", "sl", "fi", "fr", "cs", "sk"] as const satisfies readonly LanguageId[];

for (const language of LANGUAGES) {
  test(`the tables of two rounds hold their heads and falls on a computer, in ${language}`, async ({
    page,
    traits,
  }) => {
    test.skip(!traits.desktop, "the widths are set by the test");
    const problems: string[] = [];
    const check = async (what: string): Promise<void> => {
      await speakHeads(page, language);
      for (const width of [1100, 1280, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        for (const problem of await layoutProblems(page)) problems.push(`${width} px ${what}: ${problem}`);
      }
    };
    await openMenu(page);
    await startCpuTeamCup(page, traits);
    await check("teams, one round");
    await press(button(page, NEXT_ROUND), traits);
    await expect(page.locator(".contest-team-detail-table")).toHaveClass(/rounds-2/);
    await check("teams, two rounds");
    await openMenu(page);
    await startCpuCup(page, traits);
    await check("jumpers, one round");
    await press(button(page, NEXT_ROUND), traits);
    await expect(page.locator(".contest-table")).toHaveClass(/rounds-2/);
    await check("jumpers, two rounds");
    expect(problems).toEqual([]);
  });
}
