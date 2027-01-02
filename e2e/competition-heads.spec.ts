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

/** The names divided over lines, and the rows whose words come within 2 px of the lines around them. */
const crowdedRows = (page: Page): Promise<string[]> =>
  page.locator(".contest-table tbody .contest-row").evaluateAll((rows) =>
    rows.flatMap((row) => {
      const name = row.querySelector(".contest-name-text");
      const label = name?.textContent ?? "";
      const divided = (name?.getClientRects().length ?? 0) > 1 ? [`${label} is divided`] : [];
      const touching = [...row.children].some((cell) => {
        const box = cell.getBoundingClientRect();
        const words = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
        for (let word = words.nextNode(); word !== null; word = words.nextNode()) {
          // Words for the screen reader alone are cut out of sight.
          if (word.parentElement?.closest(".sr-only") !== null) continue;
          const range = document.createRange();
          range.selectNodeContents(word);
          for (const line of range.getClientRects()) {
            if (line.top - box.top < 2 || box.bottom - line.bottom < 2) return true;
          }
        }
        return false;
      });
      return touching ? [...divided, `${label} touches a line`] : divided;
    }),
  );

test("falls in the jumps of both rounds leave the names whole and clear of the lines on a computer", async ({
  page,
  traits,
}) => {
  test.skip(!traits.desktop, "the widths are set by the test");
  await openMenu(page);
  await startCpuCup(page, traits);
  await press(button(page, NEXT_ROUND), traits);
  await expect(page.locator(".contest-table")).toHaveClass(/rounds-2/);
  // One fall in each column, so both ask for the room of a fall.
  await page.locator(".contest-table tbody .contest-row").evaluateAll((rows) => {
    for (const [at, row] of rows.slice(0, 2).entries()) {
      const jump = row.querySelectorAll(".contest-jump")[at];
      if (jump === undefined) throw new Error("no jump cell");
      jump.innerHTML =
        '<span class="contest-distance">92,85<span class="contest-unit"> m</span></span> <span class="contest-fell">upadek</span>';
    }
  });
  const problems: string[] = [];
  for (const width of [1100, 1280, 1440, 1600]) {
    await page.setViewportSize({ width, height: 900 });
    for (const problem of await crowdedRows(page)) problems.push(`${width} px: ${problem}`);
  }
  expect(problems).toEqual([]);
  // The last width leaves the columns room, so each word stays beside its distance.
  const beside = await page.locator(".contest-table tbody .contest-jump:has(.contest-fell)").evaluateAll((cells) =>
    cells.map((cell) => {
      const distance = cell.querySelector(".contest-distance")?.getBoundingClientRect();
      const word = cell.querySelector(".contest-fell")?.getBoundingClientRect();
      // Boxes of neighbouring lines overlap in this font, so the tops tell the lines apart.
      return distance !== undefined && word !== undefined && word.top < distance.top + distance.height / 2;
    }),
  );
  expect(beside.length).toBeGreaterThanOrEqual(2);
  expect(beside).not.toContain(false);
});

test("rows of one line in the team table stay low on a computer", async ({ page, traits }) => {
  test.skip(!traits.desktop, "the width is set by the test");
  await page.setViewportSize({ width: 1280, height: 800 });
  await openMenu(page);
  await startCpuTeamCup(page, traits);
  const rows = page.locator(".contest-team-table tbody tr");
  await expect(rows.first()).toBeVisible();
  const heights = await rows.evaluateAll((all) => all.map((row) => row.getBoundingClientRect().height));
  expect(Math.max(...heights)).toBeLessThanOrEqual(46);
});
