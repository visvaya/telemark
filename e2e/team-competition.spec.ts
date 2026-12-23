import type { Page } from "@playwright/test";
import { button, jumpCanvas, list, openMenu, press, reloadGame, TEXT } from "./support/app";
import { goOnAfterJump, openTeamSetup, setUp } from "./support/competition";
import { expect, test, type DeviceTraits } from "./support/fixtures";
import { playJump } from "./support/jump";
import { layoutProblems } from "./support/layout-audit";

const TEAMS = ["Drużyna 1", "Finlandia", "Norwegia", "Austria"];
const FINAL = "Klasyfikacja końcowa";
const RESUME = "Wznów zawody";
const NEXT_ROUND = /^Rozpocznij 2\. serię/;
const PLAYER_NEXT = /^Dalej: skacze Gracz 1/;
const SKIP = /^Pomiń/;

/** A team's group of rows on the board, as a screen reader finds it: by the team's name. */
const teamRows = (page: Page, team: string) => page.getByRole("rowgroup", { name: team, exact: true });
const playerRow = (page: Page) => page.getByRole("row", { name: /Gracz 1/ });

/**
 * How far, in pixels, each team's name stands above or below the line of its total, by their baselines; a flag
 * beside the name must not push it down.
 */
const nameOffsets = (page: Page): Promise<number[]> =>
  page.locator(".contest-team").evaluateAll((rows) =>
    rows.map((row) => {
      const baseline = (cell: string): number => {
        const mark = document.createElement("span");
        mark.style.display = "inline-block";
        row.querySelector(cell)?.append(mark);
        const { bottom } = mark.getBoundingClientRect();
        mark.remove();
        return bottom;
      };
      return Math.abs(baseline(".contest-who") - baseline(".contest-total"));
    }),
  );

/** Every team heads its own four jumpers, before anyone has jumped too. */
async function expectTeamBoard(page: Page): Promise<void> {
  for (const team of TEAMS) {
    await expect(teamRows(page, team).getByRole("row")).toHaveCount(5);
    await expect(teamRows(page, team).getByRole("rowheader", { name: team, exact: true })).toBeVisible();
  }
  expect(Math.max(...(await nameOffsets(page)))).toBeLessThanOrEqual(1);
}

/** Reloads the game and goes on with the kept competition. */
async function resume(page: Page, traits: DeviceTraits): Promise<void> {
  await reloadGame(page);
  await expect(page.getByText(/drużynowe · /)).toBeVisible();
  await press(button(page, RESUME), traits);
}

/** The player's jump from the gate, and on to the board, which has its distance. */
async function playerJump(page: Page, traits: DeviceTraits, round: number): Promise<void> {
  await expect(jumpCanvas(page)).toBeVisible();
  await playJump(page, traits);
  await goOnAfterJump(page, traits);
  await expect(
    playerRow(page)
      .locator(".contest-distance")
      .nth(round - 1),
  ).toHaveText(/\d|dyskw/);
}

/** On a phone the board is taller than the screen: the next jumper's row has been brought into view. */
async function expectNextInView(page: Page, traits: DeviceTraits): Promise<void> {
  if (traits.touch) await expect(page.locator(".contest-next")).toBeInViewport();
}

/** The first jump of a competition with watched jumps: the player's is played, a computer jumper's skipped. */
async function firstJump(page: Page, traits: DeviceTraits): Promise<void> {
  const next = button(page, TEXT.contestNext);
  const players = (await next.innerText()).includes("Gracz 1");
  await press(next, traits);
  if (players) {
    await playerJump(page, traits, 1);
    return;
  }
  await expect(jumpCanvas(page)).toBeVisible();
  await expect(page.locator("p[aria-live]")).not.toHaveText("", { timeout: 10_000 });
  await press(button(page, SKIP), traits);
}

test("a team competition with unwatched rivals runs from the setup to the final board, over reloads", async ({
  page,
  traits,
}) => {
  await openMenu(page);
  await openTeamSetup(page, traits);
  for (const team of TEAMS) {
    await expect(page.getByRole("heading", { name: team, exact: true, level: 3 })).toBeVisible();
  }
  await expect(page.getByText("Aatu Lehtovaara · średni")).toBeVisible();
  await expect(button(page, TEXT.contestStart)).toHaveAccessibleDescription("1 konkurs drużynowy");
  await press(button(page, TEXT.contestStart), traits);

  // Round 1: the player leads the first team's jumpers; the computer jumpers before them have jumped already.
  await expectTeamBoard(page);
  await expect(teamRows(page, "Drużyna 1").getByRole("row", { name: /Gracz 1/ })).toContainText("skacze teraz");
  await expectNextInView(page, traits);
  const firstBoard = await page.locator(".contest-table").innerText();
  await resume(page, traits);
  await expectTeamBoard(page);
  expect(await page.locator(".contest-table").innerText()).toBe(firstBoard);
  await press(button(page, PLAYER_NEXT), traits);
  await playerJump(page, traits, 1);

  // Round 2, left either at its board or in the player's jump, which follows at once when their team jumps first.
  await expect(page.getByRole("table", { name: "Wyniki po 1. serii" })).toBeVisible();
  await press(button(page, NEXT_ROUND), traits);
  await expect(button(page, PLAYER_NEXT).or(jumpCanvas(page))).toBeVisible();
  await resume(page, traits);
  await expect(page.getByRole("table", { name: "Wyniki w trakcie 2. serii" })).toBeVisible();
  await press(button(page, PLAYER_NEXT), traits);
  await playerJump(page, traits, 2);

  await expect(page.getByRole("table", { name: FINAL })).toBeVisible();
  await expectTeamBoard(page);
  for (const place of ["1.", "2."]) {
    await expect(page.locator(".contest-team .contest-place").getByText(place).first()).toBeVisible();
  }
  // The end of a single competition: no cup to go on with.
  await expect(button(page, "Powtórz zawody")).toBeVisible();
  await press(button(page, "Menu"), traits);
  await expect(button(page, RESUME)).toHaveCount(0);
});

test("a team competition with watched jumps goes on in the middle of the first round", async ({ page, traits }) => {
  await openMenu(page);
  await openTeamSetup(page, traits);
  await setUp(page, traits, { "Oglądaj skoki komputera": true });
  await press(button(page, TEXT.contestStart), traits);
  await expect(page.getByRole("table", { name: "Lista startowa" })).toBeVisible();
  await expectTeamBoard(page);

  await firstJump(page, traits);
  await expect(page.getByRole("table", { name: "Wyniki w trakcie 1. serii" })).toBeVisible();
  const board = await page.locator(".contest-table").innerText();
  await resume(page, traits);
  await expect(page.getByRole("table", { name: "Wyniki w trakcie 1. serii" })).toBeVisible();
  expect(await page.locator(".contest-table").innerText()).toBe(board);
});

test("a team competition is set up and started with the keyboard", async ({ page, traits }) => {
  test.skip(!traits.desktop, "a phone has no keyboard");
  await openMenu(page);
  await press(page.getByRole("button", { name: TEXT.competition, exact: true }), traits);
  const kind = list(page, "Rodzaj zawodów");
  await kind.focus();
  await page.keyboard.press("d");
  await expect(kind).toHaveValue("team");
  await button(page, TEXT.contestStart).focus();
  await page.keyboard.press("Enter");
  await expect(button(page, TEXT.contestNext)).toBeFocused();
  await expectTeamBoard(page);
  await page.keyboard.press("Enter");
  await expect(jumpCanvas(page)).toBeVisible();
});

test("the setup and the board of a team competition hold at 320 px", async ({ page, traits }) => {
  test.skip(!traits.desktop, "the width is set by the test");
  await page.setViewportSize({ width: 320, height: 640 });
  await openMenu(page);
  await openTeamSetup(page, traits);
  expect(await layoutProblems(page), "setup").toEqual([]);
  await press(button(page, TEXT.contestStart), traits);
  await expectTeamBoard(page);
  expect(await layoutProblems(page), "board").toEqual([]);
});
