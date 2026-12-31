import { writeFile } from "node:fs/promises";
import { AxeBuilder } from "@axe-core/playwright";
import type { Page, TestInfo } from "@playwright/test";
import {
  button,
  loseFocus,
  onEveryScreen,
  openCompetitionSetup,
  openJumpFromStart,
  openMenu,
  openPastChallengeDay,
  press,
  TEXT,
} from "./support/app";
import {
  openTeamEditor,
  openTeamMembers,
  openTeamSetup,
  startCpuCup,
  startCpuTeamCup,
  teamBox,
} from "./support/competition";
import { CATALOGS } from "./support/catalogs";
import { expect, test } from "./support/fixtures";
import { keepTurnsContest, openMultiplayer, turnsContest } from "./support/turns";
import { foldAllGroups, openSeededReplays } from "./support/replays";

const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
/** One desktop and one phone layout: the markup is the same in every engine, the layout differs by pointer. */
const SCANNED_PROJECTS = ["desktop-chromium", "android-portrait"];

// Every screen of the game. The test fails when one is not reached, so a new screen has to be added here
// instead of escaping the scan.
const SCREENS = [
  "menu",
  "outfit",
  "how to jump",
  "more",
  "install",
  "about",
  "privacy",
  "settings",
  "replays",
  "daily challenge",
  "competition setup",
  "competition board",
  "hill list",
  "jump",
  "jump with the controls open",
] as const;
const CUP_SCREENS = ["cup standings", "cup end"] as const;

interface Unverified {
  screen: string;
  rule: string;
  nodes: string[];
}

interface Scan {
  scanned: string[];
  /** Results axe could not decide ("incomplete"): not violations, and not passes either. */
  unverified: Unverified[];
}

async function scan(page: Page, screen: string, into: Scan): Promise<void> {
  const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  const violations = results.violations.map(
    (violation) =>
      `${violation.id} (${violation.impact ?? "no impact"}): ${violation.nodes
        .slice(0, 3)
        .map((node) => node.target.join(" "))
        .join(", ")}`,
  );
  expect(violations, `axe violations on "${screen}"`).toEqual([]);
  into.scanned.push(screen);
  into.unverified.push(
    ...results.incomplete.map((result) => ({
      screen,
      rule: result.id,
      nodes: result.nodes.map((node) => node.target.join(" ")),
    })),
  );
}

/** The undecided results go into the report and into a file of the test's output, to be read after a run. */
async function recordUnverified(testInfo: TestInfo, unverified: Unverified[]): Promise<void> {
  const path = testInfo.outputPath("axe-incomplete.json");
  await writeFile(path, JSON.stringify(unverified, null, 2));
  await testInfo.attach("axe-incomplete", { path, contentType: "application/json" });
}

test.skip(({ traits }) => !SCANNED_PROJECTS.includes(traits.project), `axe runs on ${SCANNED_PROJECTS.join(" and ")}`);

test("every screen passes an axe WCAG 2.2 AA scan", async ({ page, traits }, testInfo) => {
  const result: Scan = { scanned: [], unverified: [] };
  await onEveryScreen(page, traits, (screen) => scan(page, screen, result));
  await recordUnverified(testInfo, result.unverified);
  expect(result.scanned.toSorted()).toEqual([...SCREENS].toSorted());
});

test("the replays screen with its groups, open and folded, passes an axe WCAG 2.2 AA scan", async ({
  page,
  traits,
}, testInfo) => {
  const result: Scan = { scanned: [], unverified: [] };
  await openSeededReplays(page, traits);
  await scan(page, "replays with groups open", result);
  await foldAllGroups(page, traits);
  await scan(page, "replays with groups folded", result);
  await recordUnverified(testInfo, result.unverified);
  expect(result.scanned).toEqual(["replays with groups open", "replays with groups folded"]);
});

test("a past day of the daily challenge, also asking before it deletes, passes an axe WCAG 2.2 AA scan", async ({
  page,
  traits,
}, testInfo) => {
  const result: Scan = { scanned: [], unverified: [] };
  await openPastChallengeDay(page, traits);
  await scan(page, "past day of the challenge", result);
  await press(button(page, /twoje dane/i), traits);
  await press(button(page, "Usuń moje wyniki"), traits);
  await scan(page, "question before deleting the results", result);
  await recordUnverified(testInfo, result.unverified);
  expect(result.scanned).toEqual(["past day of the challenge", "question before deleting the results"]);
});

test("the jump that waits for the player passes an axe WCAG 2.2 AA scan", async ({ page, traits }, testInfo) => {
  const result: Scan = { scanned: [], unverified: [] };
  await openJumpFromStart(page, traits);
  await loseFocus(page);
  await expect(button(page, TEXT.held)).toBeFocused();
  await scan(page, "jump that waits", result);
  await recordUnverified(testInfo, result.unverified);
  expect(result.scanned).toEqual(["jump that waits"]);
});

test("the setup and the board of a team competition pass an axe WCAG 2.2 AA scan", async ({
  page,
  traits,
}, testInfo) => {
  const result: Scan = { scanned: [], unverified: [] };
  await openMenu(page);
  await openTeamSetup(page, traits);
  await scan(page, "team competition setup", result);
  // The name field of the team, its jumpers with one of them a player, and the team's colours.
  await openTeamEditor(page, traits, "Finlandia");
  await expect(page.getByRole("textbox", { name: "Nazwa drużyny" })).toBeVisible();
  await openTeamMembers(page, traits, "Finlandia");
  await expect(page.getByRole("textbox", { name: "Imię zawodnika: Aatu Lehtovaara" })).toBeVisible();
  await page.getByRole("combobox", { name: "Sterowanie: Aatu Lehtovaara" }).selectOption({ label: "gracz" });
  await expect(page.getByRole("group", { name: "Finlandia", exact: true })).toBeVisible();
  await scan(page, "team competition setup with a team's jumpers and colours", result);
  await press(button(page, "Gotowe"), traits);
  for (const team of ["Drużyna 1", "Norwegia", "Austria"]) await press(teamBox(page, team), traits);
  await scan(page, "team competition setup with one team", result);
  await press(button(page, TEXT.contestStart), traits);
  await expect(button(page, TEXT.contestNext)).toBeVisible();
  await scan(page, "team competition board", result);
  await recordUnverified(testInfo, result.unverified);
  expect(result.scanned).toEqual([
    "team competition setup",
    "team competition setup with a team's jumpers and colours",
    "team competition setup with one team",
    "team competition board",
  ]);
});

test("the setup of an individual competition with a jumper's editor open and a list folded passes an axe scan", async ({
  page,
  traits,
}, testInfo) => {
  const result: Scan = { scanned: [], unverified: [] };
  await openMenu(page);
  await openCompetitionSetup(page, traits);
  await press(page.getByRole("button", { name: /^Aatu Lehtovaara/ }), traits);
  await expect(page.getByRole("heading", { name: "Rywal", level: 1 })).toBeVisible();
  await scan(page, "competition setup with a jumper's editor", result);
  await recordUnverified(testInfo, result.unverified);
  expect(result.scanned).toEqual(["competition setup with a jumper's editor"]);
});

test("the screens of turns on one device pass an axe WCAG 2.2 AA scan", async ({ page, traits }, testInfo) => {
  const pl = CATALOGS.pl;
  const result: Scan = { scanned: [], unverified: [] };
  await openMenu(page);
  await openMultiplayer(page, traits);
  await press(page.getByRole("button", { name: pl.rooms.mode.turnsPick, exact: true }), traits);
  await expect(page.locator("#turns-start")).toBeVisible();
  await scan(page, "turns setup", result);
  await press(page.locator("#turns-start"), traits);
  await expect(page.locator(".turns-current")).toBeVisible();
  await scan(page, "turns hand over", result);
  await press(page.getByRole("button", { name: pl.turns.table, exact: true }), traits);
  await expect(page.getByRole("table", { name: pl.competition.startList })).toBeVisible();
  await scan(page, "turns board from the table", result);
  await keepTurnsContest(page, turnsContest("between"));
  await openMultiplayer(page, traits);
  await press(page.getByRole("button", { name: pl.competition.resume, exact: true }), traits);
  await expect(page.getByRole("table", { name: pl.competition.afterRound(1) })).toBeVisible();
  await scan(page, "turns board between rounds", result);
  await keepTurnsContest(page, turnsContest("finished"));
  await openMultiplayer(page, traits);
  await press(page.getByRole("button", { name: pl.competition.resume, exact: true }), traits);
  await expect(page.getByText(pl.turns.finalNote)).toBeVisible();
  await scan(page, "turns result", result);
  await recordUnverified(testInfo, result.unverified);
  expect(result.scanned).toEqual([
    "turns setup",
    "turns hand over",
    "turns board from the table",
    "turns board between rounds",
    "turns result",
  ]);
});

test("the board and the cup standings carry explicit table roles where CSS changes their display", async ({
  page,
  traits,
}) => {
  await openMenu(page);
  await startCpuCup(page, traits);
  await press(button(page, /^Następna seria$/), traits);
  await press(button(page, "Klasyfikacja"), traits);
  await expect(page.getByRole("table", { name: "Klasyfikacja Pucharu" })).toBeVisible();
  const problems = await page.evaluate(() => {
    const found: string[] = [];
    const want = (scope: Element, selector: string, role: string) => {
      for (const element of scope.querySelectorAll(selector)) {
        if (element.getAttribute("role") !== role) found.push(`${selector} lacks role ${role}`);
      }
    };
    for (const table of document.querySelectorAll(".contest-table")) {
      if (table.getAttribute("role") !== "table") found.push("a table lacks its table role");
      want(table, "thead, tbody", "rowgroup");
      want(table, "tr", "row");
      want(table, "th[scope=col]", "columnheader");
      want(table, "th[scope=row]", "rowheader");
      want(table, "td", "cell");
    }
    return found;
  });
  expect(problems).toEqual([]);
});

/** The button that starts the second round of a competition. */
const NEXT_ROUND = /^Następna seria$/;

for (const { cup, title, startCup } of [
  { cup: "a cup", title: "Puchar Świata", startCup: startCpuCup },
  { cup: "a team cup", title: "Puchar Drużynowy", startCup: startCpuTeamCup },
]) {
  test(`the screens between and after the competitions of ${cup} pass an axe WCAG 2.2 AA scan`, async ({
    page,
    traits,
  }, testInfo) => {
    const result: Scan = { scanned: [], unverified: [] };
    await openMenu(page);
    await startCup(page, traits);
    await press(button(page, NEXT_ROUND), traits);
    await press(button(page, "Klasyfikacja"), traits);
    await expect(page.getByRole("heading", { name: title, level: 1 })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Klasyfikacja", level: 2 })).toBeVisible();
    await scan(page, "cup standings", result);
    await press(button(page, "Następny konkurs"), traits);
    await press(button(page, NEXT_ROUND), traits);
    await press(button(page, "Klasyfikacja"), traits);
    await expect(page.getByRole("heading", { name: "Klasyfikacja", level: 2 })).toBeVisible();
    await press(button(page, "Podium"), traits);
    await expect(page.getByRole("list", { name: "Podium" })).toBeVisible();
    await scan(page, "cup end", result);
    await recordUnverified(testInfo, result.unverified);
    expect(result.scanned).toEqual([...CUP_SCREENS]);
  });
}
