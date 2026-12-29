import { readFile } from "node:fs/promises";
import type { Locator, Page } from "@playwright/test";
import {
  backToMenu,
  button,
  contestRow,
  jumpCanvas,
  keptLines,
  openSetupAcrossKept,
  openCompetitionSetup,
  openMenu,
  press,
  reloadGame,
  TEXT,
} from "./support/app";
import {
  closeTeamEditor,
  chooseHills,
  endsDrawn,
  goOnAfterJump,
  openTeamEditor,
  openTeamSetup,
  setUp,
  startCpuCup,
  startCpuTeamCup,
  teamBox,
  teamCountry,
  teamGroup,
  twoOwnHills,
} from "./support/competition";
import { expect, test, type DeviceTraits } from "./support/fixtures";
import { playCleanJump, playJump } from "./support/jump";
import { layoutProblems, targetProblems } from "./support/layout-audit";

const TEAMS = ["Drużyna 1", "Finlandia", "Norwegia", "Austria"];
const NEXT_ROUND = /^Następna seria$/;
const PLAYER_NEXT = /^Dalej: skacze Gracz 1/;
const SKIP = /^Pomiń/;
const CUP_TITLE = "Puchar Drużynowy";
const TO_STANDINGS = "Klasyfikacja";
const TO_END = "Podium";
const SECOND_HILL = "Następny konkurs";
const AFTER_ONE_HILL = "Klasyfikacja drużyn";
const LAST_TEAM = "W zawodach musi startować co najmniej jedna drużyna.";
const TEAM_NAME = "Nazwa drużyny";
const MEMBER_NAME = (who: string) => `Imię zawodnika: ${who}`;
const LEAVE_KEPT = /^Wyjdź zawody/;
const LEAVE_END = /^Zakończ zawody/;

/** The list that says who controls a jumper, or the one of a computer jumper's level. */
const control = (page: Page, who: string) => page.getByRole("combobox", { name: `Sterowanie: ${who}`, exact: true });
const level = (page: Page, name: string) => page.getByRole("combobox", { name: `Poziom: ${name}`, exact: true });
const memberRow = (scope: Page | Locator, name: string) =>
  scope.getByRole("button", { name: new RegExp(`^${name}( |$)`) });

const playerRow = (page: Page) => page.getByRole("row", { name: /Gracz 1/ });

/** The team table, its jumpers' table, and the button that opens a team's jumpers. */
const summaryTable = (page: Page) =>
  page.getByRole("table", { name: /^(Lista startowa|Wyniki w trakcie|Wyniki po|Wyniki końcowe)/ });
const detailTable = (page: Page) => page.getByRole("table", { name: "Skoki drużyny", exact: true });
const teamToggle = (page: Page, team: string) =>
  summaryTable(page).getByRole("button", {
    name: new RegExp(`${team.replaceAll(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`)}$`),
  });

/** Opens a team's jumpers in the table below the teams. */
async function showTeam(page: Page, traits: DeviceTraits, team: string): Promise<Locator> {
  const toggle = teamToggle(page, team);
  if ((await toggle.getAttribute("aria-expanded")) !== "true") await press(toggle, traits);
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  return detailTable(page);
}

/** The text of every table on the board, team table and jumpers' table together. */
const boardText = async (page: Page): Promise<string> =>
  (await page.locator(".contest-table").allInnerTexts()).join("\n");

/** The competition's place in the cup, written in the bottom bar. */
const expectEvent = (page: Page, n: number, of: number) =>
  expect(page.locator(".screen-bar-value")).toHaveText(`${n} z ${of}`);

/** Every team has a row in the team table, and the selected team's jumpers are under it. */
async function expectTeamBoard(page: Page, teams: readonly string[] = TEAMS): Promise<void> {
  const table = summaryTable(page);
  await expect(table).toBeVisible();
  await expect(table.locator("tbody tr")).toHaveCount(teams.length);
  for (const team of teams) await expect(teamToggle(page, team)).toBeVisible();
  await expect(detailTable(page)).toBeVisible();
  await expect(detailTable(page).locator("tbody tr")).toHaveCount(4);
}

/** Goes on with the kept team competition from the menu, through its resume screen. */
async function openKept(page: Page, traits: DeviceTraits): Promise<void> {
  await press(contestRow(page, "team"), traits);
  await press(button(page, /^Wznów/), traits);
}

/** Reloads the game and goes on with the kept competition. */
async function resume(page: Page, traits: DeviceTraits): Promise<void> {
  await reloadGame(page);
  await expect(page.getByText(/^(drużynowe, |Puchar Drużynowy, )/)).toBeVisible();
  await openKept(page, traits);
}

/** Expands one jumper of a team editor and returns the team's group. */
async function expandMember(page: Page, traits: DeviceTraits, team: string, name: string): Promise<Locator> {
  const group = teamGroup(page, team);
  const row = memberRow(group, name);
  if ((await row.getAttribute("aria-expanded")) !== "true") await press(row, traits);
  await expect(row).toHaveAttribute("aria-expanded", "true");
  return group;
}

/** The player's jump from the gate, and on to the board, which has its distance. */
async function playerJump(page: Page, traits: DeviceTraits, round: number): Promise<void> {
  await expect(jumpCanvas(page)).toBeVisible();
  await playJump(page, traits);
  await goOnAfterJump(page, traits);
  // The board opens the next jumper's team; the player's own row is under its team's button.
  await showTeam(page, traits, "Drużyna 1");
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
    await expect(page.getByRole("checkbox", { name: `${team} startuje` })).toBeVisible();
  }
  await expect(button(page, TEXT.contestStart)).toHaveAccessibleDescription("1 konkurs");
  await press(button(page, TEXT.contestStart), traits);

  // Round 1: the player leads the first team's jumpers; the computer jumpers before them have jumped already.
  await expectTeamBoard(page);
  await expect((await showTeam(page, traits, "Drużyna 1")).getByRole("row", { name: /Gracz 1/ })).toContainText(
    "skacze teraz",
  );
  await expectNextInView(page, traits);
  const firstBoard = await boardText(page);
  await resume(page, traits);
  await expectTeamBoard(page);
  expect(await boardText(page)).toBe(firstBoard);
  await press(button(page, PLAYER_NEXT), traits);
  await playerJump(page, traits, 1);
  await expect(page.getByRole("table", { name: "Wyniki po 1. serii", exact: true })).toBeVisible();

  // Round 2, left either at its board or in the player's jump, which follows at once when their team jumps first.
  await expect(summaryTable(page)).toBeVisible();
  await press(button(page, NEXT_ROUND), traits);
  await expect(button(page, PLAYER_NEXT).or(jumpCanvas(page))).toBeVisible();
  await resume(page, traits);
  await expect(summaryTable(page)).toBeVisible();
  await expect(page.getByText(/^Po 2\. serii, rekord/)).toBeVisible();
  await press(button(page, PLAYER_NEXT), traits);
  await playerJump(page, traits, 2);

  await expect(summaryTable(page)).toBeVisible();
  await expectTeamBoard(page);
  // Teams level on points share a place.
  const totals = await page.locator(".contest-team .contest-total-value").allInnerTexts();
  expect(totals).toHaveLength(4);
  const places = totals.map((total) => `${totals.indexOf(total) + 1}.`);
  await expect(page.locator(".contest-team .contest-place")).toHaveText(places);
  // The end of a single competition: no cup to go on with.
  await expect(button(page, "Powtórz zawody")).toBeVisible();
  await expect(page.getByRole("table", { name: "Wyniki po 2. serii", exact: true })).toBeVisible();
  await press(button(page, "Menu główne"), traits);
  await press(page.getByRole("button", { name: LEAVE_END }), traits);
  await expect(keptLines(page)).toHaveCount(0);
});

test("a team competition with watched jumps goes on in the middle of the first round", async ({ page, traits }) => {
  await openMenu(page);
  await openTeamSetup(page, traits);
  await setUp(page, traits, { "Oglądaj skoki komputera": true });
  await press(button(page, TEXT.contestStart), traits);
  await expect(page.getByRole("table", { name: "Lista startowa", exact: true })).toBeVisible();
  await expectTeamBoard(page);

  await firstJump(page, traits);
  await expect(summaryTable(page)).toBeVisible();
  // The board opens the next jumper's team; the same team shows the same rows after a reload.
  await showTeam(page, traits, "Drużyna 1");
  const board = await boardText(page);
  await resume(page, traits);
  await expect(summaryTable(page)).toBeVisible();
  await showTeam(page, traits, "Drużyna 1");
  expect(await boardText(page)).toBe(board);
});

test("a team competition is set up and started with the keyboard", async ({ page, traits }) => {
  test.skip(!traits.desktop, "a phone has no keyboard");
  await openMenu(page);
  await openTeamSetup(page, traits);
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

  // The names start on one line, and every total ends at the table's right edge.
  const { nameOffsets, totalProblems } = await page.evaluate(() => {
    const offsets = Array.from(
      document.querySelectorAll(
        ".contest-team-table .contest-name-text, .contest-team-detail-table .contest-name-text",
      ),
      (name) => Math.round(name.getBoundingClientRect().left * 10) / 10,
    );
    const problems = Array.from(document.querySelectorAll(".contest-team-table .contest-total")).flatMap((cell) => {
      const box = cell.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(cell);
      const rects = Array.from(range.getClientRects());
      const right = Math.max(...rects.map((rect) => rect.right));
      return right > box.right + 1 || right < box.right - 1
        ? [`"${cell.textContent.trim()}" ends at ${Math.round(right)}, cell ${Math.round(box.right)}`]
        : [];
    });
    return { nameOffsets: offsets, totalProblems: problems };
  });
  expect(nameOffsets.length, "names on the team board").toBeGreaterThan(0);
  expect(new Set(nameOffsets).size, "the names of the team board start on one line").toBe(1);
  expect(totalProblems, "the totals of the team board stay at its right edge").toEqual([]);
});

/**
 * What reaches past the screen's right margin, or scrolls the page sideways. The window's edge alone is not enough:
 * a field too wide by less than the margin shows as broken and only starts to scroll on a narrower screen.
 */
const pastRightMargin = (page: Page): Promise<string[]> =>
  page.locator("main.screen").evaluate((screen) => {
    const root = document.documentElement;
    const edge = screen.getBoundingClientRect().right - Number(getComputedStyle(screen).paddingRight.replace("px", ""));
    const past = [...screen.querySelectorAll("*:not(.sr-only)")]
      // A choice row's cursor frame stands 12 px outside the content edge on purpose.
      .filter((element) => {
        const outset = element.closest(".row, .settings-check") !== null ? 12 : 0;
        return element.getBoundingClientRect().right > edge + outset + 1;
      })
      .map((element) => `<${element.tagName.toLowerCase()} class="${element.getAttribute("class") ?? ""}">`);
    return root.scrollWidth > root.clientWidth ? [`the page scrolls sideways`, ...past] : past;
  });

/** A phone set to larger text, as its browser shows it: every font size of the page as it is, times `factor`. */
const enlargeText = (page: Page, factor: number): Promise<void> =>
  page.evaluate((by) => {
    const elements = [...document.querySelectorAll<HTMLElement>("body *")];
    const sizes = elements.map((element) => Number(getComputedStyle(element).fontSize.replace("px", "")));
    elements.forEach((element, i) => element.style.setProperty("font-size", `${(sizes[i] ?? 0) * by}px`));
  }, factor);

test("a team's jumpers show their points once with one round and beside each jump with two", async ({
  page,
  traits,
}) => {
  await openMenu(page);
  await startCpuTeamCup(page, traits);
  const detail = detailTable(page);
  await expect(detail).toHaveClass(/rounds-1/);
  const cells = () =>
    detail.locator("tbody tr").evaluateAll((rows) =>
      rows.map((row) => ({
        jumpPoints: row.querySelectorAll(".contest-jump-points").length,
        total: row.querySelector(".contest-total")?.textContent ?? "",
      })),
    );
  const oneRound = await cells();
  expect(oneRound.length).toBeGreaterThan(0);
  expect(oneRound.every((row) => row.jumpPoints === 0)).toBe(true);
  expect(oneRound.every((row) => /^\d+,\d{2}$/.test(row.total))).toBe(true);
  await press(button(page, NEXT_ROUND), traits);
  await expect(detail).toHaveClass(/rounds-2/);
  const twoRounds = await cells();
  expect(twoRounds.length).toBeGreaterThan(0);
  expect(twoRounds.every((row) => row.jumpPoints === 2)).toBe(true);
  expect(twoRounds.every((row) => /^\d+,\d{2}$/.test(row.total))).toBe(true);
});

test("the setup of a team competition, all of it open, keeps to the margins of a phone", async ({ page, traits }) => {
  test.skip(!traits.desktop, "the width is set by the test");
  await openMenu(page);
  await openTeamSetup(page, traits);
  await openTeamEditor(page, traits, "Finlandia");
  await expandMember(page, traits, "Finlandia", "Aatu Lehtovaara");
  for (const field of await page.getByRole("textbox").all()) await field.fill("W".repeat(16));

  const expectWithinMargins = async (widths: readonly number[], text: string): Promise<void> => {
    for (const width of widths) {
      await page.setViewportSize({ width, height: 700 });
      expect(await pastRightMargin(page), `${width} px, ${text}`).toEqual([]);
    }
  };
  // 280: a small phone set to show everything larger.
  await expectWithinMargins([280, 320, 360, 390, 430], "text as designed");
  await enlargeText(page, 1.3);
  await expectWithinMargins([320, 360, 390, 430], "text a third larger");
});

test("the last team stays on, one team runs alone, and the setup is kept over a reload", async ({ page, traits }) => {
  await openMenu(page);
  await openTeamSetup(page, traits);
  for (const team of ["Finlandia", "Norwegia", "Austria"]) await press(teamBox(page, team), traits);
  const last = teamBox(page, "Drużyna 1");
  await expect(last).toHaveAttribute("aria-disabled", "true");
  await expect(last).toHaveAccessibleDescription(LAST_TEAM);
  await last.focus();
  await page.keyboard.press("Space");
  await expect(last).toBeChecked();

  await reloadGame(page);
  await openTeamSetup(page, traits);
  await expect(last).toBeChecked();
  await expect(teamBox(page, "Finlandia")).not.toBeChecked();
  // A team switched on again takes the lock off the first one.
  await press(teamBox(page, "Austria"), traits);
  await expect(last).not.toHaveAttribute("aria-disabled");
  await expect(page.getByText(LAST_TEAM)).toHaveCount(0);
  // By the keyboard: WebKit on a phone can land a second tap right after the page changed height on a neighbour.
  await teamBox(page, "Austria").focus();
  await page.keyboard.press("Space");
  await expect(teamBox(page, "Austria")).not.toBeChecked();

  await press(button(page, TEXT.contestStart), traits);
  await expect(summaryTable(page).locator("tbody tr")).toHaveCount(1);
  await expect(detailTable(page).locator("tbody tr")).toHaveCount(4);
  await press(button(page, PLAYER_NEXT), traits);
  await playerJump(page, traits, 1);
  await press(button(page, NEXT_ROUND), traits);
  // The player's team is alone, so its jump follows at once.
  await playerJump(page, traits, 2);
  await expect(summaryTable(page)).toBeVisible();
});

test("a mixed team keeps its choices over a reload, and a started competition keeps its teams", async ({
  page,
  traits,
}) => {
  await openMenu(page);
  await openTeamSetup(page, traits);
  await openTeamEditor(page, traits, "Finlandia");
  await expandMember(page, traits, "Finlandia", "Aatu Lehtovaara");
  await control(page, "Aatu Lehtovaara").selectOption({ label: "gracz" });
  await expect(teamGroup(page, "Finlandia").getByRole("button", { name: /^Gracz 2/ })).toContainText("gracz");
  await expect(level(page, "Aatu Lehtovaara")).toHaveCount(0);
  await expect(teamGroup(page, "Finlandia").getByRole("combobox", { name: "Cała drużyna" })).toHaveValue("mixed");
  await expandMember(page, traits, "Finlandia", "Eero Nurmikallio");
  await level(page, "Eero Nurmikallio").selectOption({ label: "super" });
  await expandMember(page, traits, "Finlandia", "Veikko Saarenheimo");
  await level(page, "Veikko Saarenheimo").selectOption({ label: "losowo" });
  await closeTeamEditor(page, traits);
  await press(teamBox(page, "Norwegia"), traits);

  await reloadGame(page);
  await openTeamSetup(page, traits);
  await openTeamEditor(page, traits, "Finlandia");
  await expandMember(page, traits, "Finlandia", "Gracz 2");
  await expect(control(page, "Gracz 2")).toHaveValue("player");
  await expandMember(page, traits, "Finlandia", "Eero Nurmikallio");
  await expect(level(page, "Eero Nurmikallio")).toHaveValue("4");
  await expandMember(page, traits, "Finlandia", "Veikko Saarenheimo");
  await expect(level(page, "Veikko Saarenheimo")).toHaveValue("5");
  await closeTeamEditor(page, traits);
  await expect(teamBox(page, "Norwegia")).not.toBeChecked();

  await press(button(page, TEXT.contestStart), traits);
  await expect(summaryTable(page).locator("tbody tr")).toHaveCount(3);
  await expect(teamToggle(page, "Norwegia")).toHaveCount(0);
  await expect((await showTeam(page, traits, "Finlandia")).getByRole("row", { name: /Gracz 2/ })).toBeVisible();

  // The setup changes after the start; the kept competition goes on with the teams it started with.
  await press(button(page, "Wyjdź z zawodów"), traits);
  await press(page.getByRole("button", { name: LEAVE_KEPT }), traits);
  await expect(keptLines(page)).toBeVisible();
  await openSetupAcrossKept(page, traits, "team");
  await press(teamBox(page, "Norwegia"), traits);
  await openTeamEditor(page, traits, "Finlandia");
  await teamGroup(page, "Finlandia")
    .getByRole("combobox", { name: "Cała drużyna" })
    .selectOption({ label: "komputer" });
  await closeTeamEditor(page, traits);
  await backToMenu(page, traits);
  await openKept(page, traits);
  await expect(summaryTable(page).locator("tbody tr")).toHaveCount(3);
  await expect((await showTeam(page, traits, "Finlandia")).getByRole("row", { name: /Gracz 2/ })).toBeVisible();
});

test("sixteen players take their turns team after team", async ({ page, traits }) => {
  await openMenu(page);
  await openTeamSetup(page, traits);
  for (const team of TEAMS) {
    await openTeamEditor(page, traits, team);
    await teamGroup(page, team).getByRole("combobox", { name: "Cała drużyna" }).selectOption({ label: "gracze" });
    await closeTeamEditor(page, traits);
  }
  await openTeamEditor(page, traits, "Finlandia");
  await expandMember(page, traits, "Finlandia", "Gracz 5");
  await expect(control(page, "Gracz 5")).toHaveValue("player");
  await closeTeamEditor(page, traits);
  await openTeamEditor(page, traits, "Austria");
  await expandMember(page, traits, "Austria", "Gracz 16");
  await expect(control(page, "Gracz 16")).toHaveValue("player");
  await closeTeamEditor(page, traits);

  await press(button(page, TEXT.contestStart), traits);
  await expect(summaryTable(page).locator("tbody tr")).toHaveCount(4);
  const next = () => button(page, /^Dalej: skacze /);
  const names: string[] = [];
  for (let turn = 0; turn < 2; turn++) {
    await expect(next()).toBeVisible();
    const label = await next().innerText();
    const name = label.replace(/^Dalej: skacze /, "").replace(/ \(.*$/, "");
    names.push(name);
    await press(next(), traits);
    await expect(jumpCanvas(page)).toBeVisible();
    await playCleanJump(page, traits);
    await goOnAfterJump(page, traits);
    await expect(summaryTable(page)).toBeVisible();
  }
  expect(new Set(names).size).toBe(2);
  await expect(page.getByText(/rekord /i)).toBeVisible();

  await reloadGame(page);
  await openKept(page, traits);
  await expect(next()).toBeVisible();
});

test("the teams are set up with the keyboard", async ({ page, traits }) => {
  test.skip(!traits.desktop, "a phone has no keyboard");
  await openMenu(page);
  await openTeamSetup(page, traits);
  await teamBox(page, "Norwegia").focus();
  await page.keyboard.press("Space");
  await expect(teamBox(page, "Norwegia")).not.toBeChecked();
  await openTeamEditor(page, traits, "Finlandia");
  const members = teamGroup(page, "Finlandia").getByRole("button", { name: /^Aatu Lehtovaara/ });
  await members.focus();
  await page.keyboard.press("Enter");
  await expect(members).toHaveAttribute("aria-expanded", "true");
  await control(page, "Aatu Lehtovaara").focus();
  await page.keyboard.press("g");
  await expect(control(page, "Gracz 2")).toBeFocused();
  await expect(control(page, "Gracz 2")).toHaveValue("player");
  // The list of countries takes the first letter of a name, and keeps the focus under the team's new name.
  await teamCountry(page, "Finlandia").focus();
  await page.keyboard.press("p");
  await expect(teamCountry(page, "Polska")).toHaveValue("PL");
  await expect(teamCountry(page, "Polska")).toBeFocused();
});

test("a team takes the country chosen for it, or none, on the board and over a reload", async ({ page, traits }) => {
  await openMenu(page);
  await openTeamSetup(page, traits);
  await openTeamEditor(page, traits, "Drużyna 1");
  await expect(teamCountry(page, "Drużyna 1")).toHaveValue("none");
  await press(button(page, "Gotowe"), traits);
  await openTeamEditor(page, traits, "Finlandia");
  await expect(teamCountry(page, "Finlandia")).toHaveValue("FI");
  await teamCountry(page, "Finlandia").selectOption({ label: "Japonia" });
  await closeTeamEditor(page, traits);
  await openTeamEditor(page, traits, "Drużyna 1");
  await teamCountry(page, "Drużyna 1").selectOption({ label: "Polska" });
  await closeTeamEditor(page, traits);
  await openTeamEditor(page, traits, "Norwegia");
  await page.getByRole("textbox", { name: TEAM_NAME }).fill("Orły");
  await teamCountry(page, "Orły").selectOption({ label: "brak" });
  await closeTeamEditor(page, traits);

  await reloadGame(page);
  await openTeamSetup(page, traits);
  await openTeamEditor(page, traits, "Japonia");
  await expect(teamCountry(page, "Japonia")).toHaveValue("JP");
  await closeTeamEditor(page, traits);
  await openTeamEditor(page, traits, "Polska");
  await expect(teamCountry(page, "Polska")).toHaveValue("PL");
  await closeTeamEditor(page, traits);
  await openTeamEditor(page, traits, "Orły");
  await expect(teamCountry(page, "Orły")).toHaveValue("none");
  await closeTeamEditor(page, traits);
  await press(button(page, TEXT.contestStart), traits);

  // One flag on the team and one of each jumper.
  for (const team of ["Japonia", "Polska", "Austria"]) {
    const detail = await showTeam(page, traits, team);
    await expect(detail.locator(`.flag-icon[aria-label="${team}"]`)).toHaveCount(4);
    await expect(
      summaryTable(page)
        .getByRole("row", { name: new RegExp(team) })
        .locator(`.flag-icon[aria-label="${team}"]`),
    ).toHaveCount(1);
  }
  const none = await showTeam(page, traits, "Orły");
  await expect(none.locator(".flag-icon")).toHaveCount(0);
});

test("a chosen country flies in the standings of a team cup", async ({ page, traits }) => {
  await openMenu(page);
  await openTeamSetup(page, traits);
  await openTeamEditor(page, traits, "Finlandia");
  await teamCountry(page, "Finlandia").selectOption({ label: "Japonia" });
  await closeTeamEditor(page, traits);
  await openTeamEditor(page, traits, "Austria");
  await page.getByRole("textbox", { name: TEAM_NAME }).fill("Orły");
  await teamCountry(page, "Orły").selectOption({ label: "Polska" });
  await closeTeamEditor(page, traits);
  await openTeamEditor(page, traits, "Drużyna 1");
  await teamGroup(page, "Drużyna 1")
    .getByRole("combobox", { name: "Cała drużyna" })
    .selectOption({ label: "komputer" });
  await closeTeamEditor(page, traits);
  await chooseHills(page, traits, twoOwnHills());
  await press(button(page, TEXT.contestStart), traits);
  await press(button(page, NEXT_ROUND), traits);
  await press(button(page, TO_STANDINGS), traits);
  // Read from the flag itself: a narrow screen does not show it here, and under a default name it is not read out.
  const flagOf = (name: RegExp) => page.getByRole("row", { name }).locator(".flag-icon");
  await expect(flagOf(/Japonia/)).toHaveAttribute("aria-label", "Japonia");
  await expect(flagOf(/Orły/)).toHaveAttribute("aria-label", "Polska");
});

const NO_LETTERS = "Gra nie ma takich liter ani znaków: możesz pisać łacińskimi literami.";

/** Puts text in a field as an input method does while it is still composing it. */
const composing = (field: Locator, text: string) =>
  field.evaluate((input, value) => {
    // Past React's own record of the value, as a browser writes it.
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, value);
    input.dispatchEvent(new InputEvent("input", { bubbles: true, isComposing: true }));
  }, text);

test("a name field turns letters into the game's own and says what it has none of", async ({ page, traits }) => {
  await openMenu(page);
  await openTeamSetup(page, traits);
  await openTeamEditor(page, traits, "Finlandia");
  const name = page.getByRole("textbox", { name: TEAM_NAME });
  await name.fill("Шевченко");
  await expect(name).toHaveValue("Shevchenko");
  await expect(page.getByText(NO_LETTERS)).toHaveCount(0);

  await name.fill("Ola さ");
  await expect(name).toHaveValue("Ola ");
  await expect(page.getByRole("status").filter({ hasText: NO_LETTERS })).toBeVisible();
  await expect(name).toHaveAccessibleDescription(NO_LETTERS);
  await name.pressSequentially("Ng");
  await expect(page.getByText(NO_LETTERS)).toHaveCount(0);
  await expect(name).toHaveAccessibleDescription("");

  // A letter that becomes four stays behind the caret.
  await name.fill("Ab");
  await name.evaluate((input: HTMLInputElement) => input.setSelectionRange(1, 1));
  await name.pressSequentially("щx");
  await expect(name).toHaveValue("Ashchxb");

  await composing(name, "Ωさ");
  await expect(name).toHaveValue("Ωさ");
  await expect(page.getByText(NO_LETTERS)).toHaveCount(0);
  await name.dispatchEvent("compositionend");
  await expect(name).toHaveValue("O");
  await expect(page.getByText(NO_LETTERS)).toBeVisible();
  expect(await layoutProblems(page)).toEqual([]);
  await name.press("Tab");
  await expect(page.getByRole("heading", { name: "O", exact: true, level: 1 })).toBeVisible();
});

test("a team's name, jumpers and colours are edited, shown on the board and kept over a reload", async ({
  page,
  traits,
}) => {
  await openMenu(page);
  await openTeamSetup(page, traits);
  await openTeamEditor(page, traits, "Finlandia");
  const teamNameField = page.getByRole("textbox", { name: TEAM_NAME });
  // A proper name: no spelling check, no autocorrection, no suggestions from other forms.
  await expect(teamNameField).toHaveAttribute("spellcheck", "false");
  await expect(teamNameField).toHaveAttribute("autocorrect", "off");
  await expect(teamNameField).toHaveAttribute("autocomplete", "off");
  await expect(teamNameField).toHaveAttribute("autocapitalize", "words");
  await teamNameField.fill("Or@ły");
  await teamNameField.press("Tab");
  await expect(teamNameField).toHaveValue("Orły");
  await expect(page.getByRole("heading", { name: "Orły", exact: true, level: 1 })).toBeVisible();
  const renamed = await expandMember(page, traits, "Orły", "Aatu Lehtovaara");
  const jumper = renamed.getByRole("textbox", { name: MEMBER_NAME("Aatu Lehtovaara") });
  await jumper.fill("Bolek");
  await jumper.press("Tab");
  await expect(renamed.getByRole("button", { name: /^Bolek/ })).toContainText("komputer");
  await closeTeamEditor(page, traits);

  await openTeamEditor(page, traits, "Drużyna 1");
  await page.getByRole("textbox", { name: TEAM_NAME }).fill("Domowi");
  await page.getByRole("textbox", { name: TEAM_NAME }).press("Tab");
  const own = await expandMember(page, traits, "Domowi", "Gracz 1");
  const player = own.getByRole("textbox", { name: MEMBER_NAME("Gracz 1") });
  await player.fill("Ala");
  await player.press("Tab");
  await closeTeamEditor(page, traits);

  await openTeamEditor(page, traits, "Orły");
  const colours = teamGroup(page, "Orły");
  const redSwatch = colours.getByRole("radio", { name: "Orły, Spodnie: czerwony" }).locator("xpath=ancestor::label");
  await press(redSwatch, traits);
  await expect(colours.getByRole("radio", { name: "Orły, Spodnie: czerwony" })).toBeChecked();
  await expect(page.getByRole("img", { name: "Podgląd skoczka w wybranym stroju: Orły" })).toBeVisible();
  await closeTeamEditor(page, traits);

  await openTeamEditor(page, traits, "Domowi");
  const ownColours = teamGroup(page, "Domowi");
  await press(
    ownColours.getByRole("radio", { name: "Domowi, Spodnie: czerwony" }).locator("xpath=ancestor::label"),
    traits,
  );
  await press(ownColours.getByRole("button", { name: "Barwy domyślne" }), traits);
  await expect(ownColours.getByRole("radio", { name: "Domowi, Spodnie: czerwony" })).not.toBeChecked();
  await closeTeamEditor(page, traits);

  await reloadGame(page);
  await openTeamSetup(page, traits);
  await openTeamEditor(page, traits, "Orły");
  await expect(page.getByRole("textbox", { name: TEAM_NAME })).toHaveValue("Orły");
  await expandMember(page, traits, "Orły", "Bolek");
  await expect(page.getByRole("textbox", { name: MEMBER_NAME("Aatu Lehtovaara") })).toHaveValue("Bolek");
  await expect(teamGroup(page, "Orły").getByRole("radio", { name: "Orły, Spodnie: czerwony" })).toBeChecked();
  await closeTeamEditor(page, traits);
  await openTeamEditor(page, traits, "Domowi");
  await expect(page.getByRole("textbox", { name: TEAM_NAME })).toHaveValue("Domowi");
  await closeTeamEditor(page, traits);

  await press(button(page, TEXT.contestStart), traits);
  await expect((await showTeam(page, traits, "Orły")).getByRole("row", { name: /Bolek/ })).toBeVisible();
  await expect((await showTeam(page, traits, "Domowi")).getByRole("row", { name: /Ala/ })).toBeVisible();
  await resume(page, traits);
  await expect((await showTeam(page, traits, "Orły")).getByRole("row", { name: /Bolek/ })).toBeVisible();
  await expect((await showTeam(page, traits, "Domowi")).getByRole("row", { name: /Ala/ })).toBeVisible();

  // Editing the setup afterwards does not change the started competition.
  await press(button(page, "Wyjdź z zawodów"), traits);
  await press(page.getByRole("button", { name: LEAVE_KEPT }), traits);
  await expect(keptLines(page)).toBeVisible();
  await openSetupAcrossKept(page, traits, "team");
  await openTeamEditor(page, traits, "Orły");
  await page.getByRole("textbox", { name: TEAM_NAME }).fill("Zmiana");
  await page.getByRole("textbox", { name: TEAM_NAME }).press("Tab");
  await closeTeamEditor(page, traits);
  await backToMenu(page, traits);
  await openKept(page, traits);
  await expect((await showTeam(page, traits, "Orły")).getByRole("row", { name: /Bolek/ })).toBeVisible();
});

test("the settings of the teams hold at 320 px", async ({ page, traits }) => {
  test.skip(!traits.desktop, "the width is set by the test");
  await page.setViewportSize({ width: 320, height: 640 });
  await openMenu(page);
  await openTeamSetup(page, traits);
  expect(await layoutProblems(page), "setup").toEqual([]);
  await openTeamEditor(page, traits, "Finlandia");
  await expandMember(page, traits, "Finlandia", "Aatu Lehtovaara");
  await control(page, "Aatu Lehtovaara").selectOption({ label: "gracz" });
  await expandMember(page, traits, "Finlandia", "Eero Nurmikallio");
  await level(page, "Eero Nurmikallio").selectOption({ label: "najsłabszy" });
  expect(await layoutProblems(page), "team editor").toEqual([]);
  expect(await targetProblems(page), "targets").toEqual([]);
  await closeTeamEditor(page, traits);
  for (const team of TEAMS) {
    await openTeamEditor(page, traits, team);
    await teamGroup(page, team).getByRole("combobox", { name: "Cała drużyna" }).selectOption({ label: "gracze" });
    expect(await layoutProblems(page), `${team} as players`).toEqual([]);
    await closeTeamEditor(page, traits);
  }
  for (const team of ["Finlandia", "Norwegia", "Austria"]) await press(teamBox(page, team), traits);
  expect(await layoutProblems(page), "one team").toEqual([]);
  await openTeamEditor(page, traits, "Drużyna 1");
  expect(await layoutProblems(page), "team colours").toEqual([]);
});

/** From the board after the first round to the player's second jump, which follows at once when their team is first. */
async function playSecondRound(page: Page, traits: DeviceTraits): Promise<void> {
  await press(button(page, NEXT_ROUND), traits);
  await expect(button(page, PLAYER_NEXT).or(jumpCanvas(page))).toBeVisible();
  if (await button(page, PLAYER_NEXT).isVisible()) await press(button(page, PLAYER_NEXT), traits);
  await playerJump(page, traits, 2);
}

/** The player's two jumps of one competition. */
async function playCompetition(page: Page, traits: DeviceTraits): Promise<void> {
  await press(button(page, PLAYER_NEXT), traits);
  await playerJump(page, traits, 1);
  await playSecondRound(page, traits);
}

/** The standings after the first of two hills: every team once, by name, the leader on top and marked. */
async function expectTeamStandings(page: Page): Promise<void> {
  await expect(page.getByRole("heading", { name: CUP_TITLE, level: 1 })).toBeVisible();
  const table = page.getByRole("table", { name: AFTER_ONE_HILL });
  await expect(table.getByRole("columnheader", { name: "Drużyna", exact: true })).toBeVisible();
  for (const team of TEAMS) {
    // The flag beside a name is not read out: the name says the country.
    await expect(table.getByRole("rowheader", { name: new RegExp(`^${team}( lider)?$`) })).toBeVisible();
  }
  await expect(table.getByRole("row").nth(1)).toContainText("lider");
  await expect(table.getByRole("row").nth(1)).toContainText("+200");
}

/** The end of a team cup: the three teams of the podium and the fourth under it. */
async function expectTeamPodium(page: Page): Promise<void> {
  await expect(page.getByRole("heading", { name: CUP_TITLE, level: 1 })).toBeVisible();
  const podium = page.getByRole("list", { name: "Podium" });
  await expect(podium.getByText(new RegExp(`^1\\. miejsce: (${TEAMS.join("|")}), \\d+ pkt, `))).toBeAttached();
  await expect(podium.getByText(/^\d\. miejsce: /)).toHaveCount(3);
  await expect(page.getByRole("button", { name: "Cała klasyfikacja" })).toBeVisible();
  await expect(page.locator(".screen-bar-name")).toHaveText(/^(Wygrywa|Miejsce \d+\.)$/);
}

test("two teams of one country show their long names whole on a phone", async ({ page, traits }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openMenu(page);
  await openTeamSetup(page, traits);
  await openTeamEditor(page, traits, "Drużyna 1");
  await teamCountry(page, "Drużyna 1").selectOption({ label: "Wielka Brytania" });
  await closeTeamEditor(page, traits);
  await openTeamEditor(page, traits, "Finlandia");
  await teamCountry(page, "Finlandia").selectOption({ label: "Wielka Brytania" });
  await closeTeamEditor(page, traits);
  await openTeamEditor(page, traits, "Wielka Brytania 1");
  await teamGroup(page, "Wielka Brytania 1")
    .getByRole("combobox", { name: "Cała drużyna" })
    .selectOption({ label: "komputer" });
  await closeTeamEditor(page, traits);
  await chooseHills(page, traits, twoOwnHills());
  await press(button(page, TEXT.contestStart), traits);
  await press(button(page, NEXT_ROUND), traits);
  await press(button(page, TO_STANDINGS), traits);
  const names = page.locator(".contest-who, .cup-step-name").filter({ hasText: /^Wielka Brytania [12]$/ });
  await expect(page.getByRole("table", { name: AFTER_ONE_HILL })).toBeVisible();
  await expect(names).toHaveCount(2);
  expect(await endsDrawn(names), "standings").toEqual([true, true]);
  await press(button(page, SECOND_HILL), traits);
  await press(button(page, NEXT_ROUND), traits);
  await press(button(page, TO_STANDINGS), traits);
  await press(button(page, TO_END), traits);
  await expect(page.getByRole("list", { name: "Podium" })).toBeVisible();
  const onPodium = page.locator(".cup-step-name");
  await expect(onPodium.first()).toBeVisible();
  expect((await endsDrawn(onPodium)).every(Boolean), "podium").toBe(true);
  expect(await names.count(), "a country's team on the podium").toBeGreaterThan(0);
  expect(await layoutProblems(page)).toEqual([]);
});

test("a team cup of two hills runs to its podium, over reloads at the standings and in a competition", async ({
  page,
  traits,
}) => {
  await openMenu(page);
  await openTeamSetup(page, traits);
  await chooseHills(page, traits, twoOwnHills());
  await expect(button(page, TEXT.contestStart)).toHaveAccessibleDescription("2 konkursy");
  await press(button(page, TEXT.contestStart), traits);
  await expectEvent(page, 1, 2);
  await playCompetition(page, traits);

  await press(button(page, TO_STANDINGS), traits);
  await expectTeamStandings(page);
  const standings = await boardText(page);
  await reloadGame(page);
  await expect(page.getByText(`${CUP_TITLE}, klasyfikacja po 1 z 2`)).toBeVisible();
  await openKept(page, traits);
  await expectTeamStandings(page);
  expect(await boardText(page)).toBe(standings);

  await press(button(page, SECOND_HILL), traits);
  await expectEvent(page, 2, 2);
  await press(button(page, PLAYER_NEXT), traits);
  await playerJump(page, traits, 1);
  await expect(summaryTable(page)).toBeVisible();
  const board = await boardText(page);
  await reloadGame(page);
  await expect(page.getByText(`${CUP_TITLE}, 2/2`)).toBeVisible();
  await openKept(page, traits);
  expect(await boardText(page)).toBe(board);
  await playSecondRound(page, traits);

  await press(button(page, TO_STANDINGS), traits);
  await press(button(page, TO_END), traits);
  await expectTeamPodium(page);
  await press(button(page, "Menu główne"), traits);
  await press(page.getByRole("button", { name: LEAVE_END }), traits);
  await expect(keptLines(page)).toHaveCount(0);
});

test("a double team cup on one hill goes on from a file saved at its standings", async ({ page, traits }) => {
  // The file comes as a download on every device, so the test can take it.
  await page.addInitScript(() => Object.defineProperty(navigator, "canShare", { value: undefined }));
  await openMenu(page);
  await openTeamSetup(page, traits);
  await openTeamEditor(page, traits, "Drużyna 1");
  await teamGroup(page, "Drużyna 1")
    .getByRole("combobox", { name: "Cała drużyna" })
    .selectOption({ label: "komputer" });
  await closeTeamEditor(page, traits);
  await setUp(page, traits, { "Podwójny Puchar": true });
  await expect(button(page, TEXT.contestStart)).toHaveAccessibleDescription("2 konkursy");
  await press(button(page, TEXT.contestStart), traits);
  await press(button(page, NEXT_ROUND), traits);
  await press(button(page, TO_STANDINGS), traits);
  await expectTeamStandings(page);
  const standings = await boardText(page);
  const [download] = await Promise.all([page.waitForEvent("download"), press(button(page, "Zapisz do pliku"), traits)]);
  const buffer = await readFile(await download.path());

  await press(button(page, "Wyjdź z zawodów"), traits);
  await press(page.getByRole("button", { name: LEAVE_END }), traits);
  await openCompetitionSetup(page, traits);
  const file = { name: download.suggestedFilename(), mimeType: "application/json", buffer };
  await page.getByLabel("Wczytaj z pliku").setInputFiles(file);
  await expectTeamStandings(page);
  expect(await boardText(page)).toBe(standings);
  await press(button(page, SECOND_HILL), traits);
  await press(button(page, NEXT_ROUND), traits);
  await press(button(page, TO_STANDINGS), traits);
  await press(button(page, TO_END), traits);
  await expectTeamPodium(page);
});

test("a team cup goes on with Enter alone, and its standings and end hold at 320 px", async ({ page, traits }) => {
  test.skip(!traits.desktop, "the width is set by the test, and a phone has no keyboard");
  await page.setViewportSize({ width: 320, height: 640 });
  await openMenu(page);
  await startCpuTeamCup(page, traits);
  for (const way of [NEXT_ROUND, TO_STANDINGS]) {
    await expect(button(page, way)).toBeFocused();
    await page.keyboard.press("Enter");
  }
  await expectTeamStandings(page);
  expect(await layoutProblems(page), "standings").toEqual([]);
  for (const way of [SECOND_HILL, NEXT_ROUND, TO_STANDINGS, TO_END]) {
    await expect(button(page, way)).toBeFocused();
    await page.keyboard.press("Enter");
  }
  await expectTeamPodium(page);
  await expect(page.getByRole("heading", { name: CUP_TITLE, level: 1 })).toBeFocused();
  expect(await layoutProblems(page), "end").toEqual([]);
});

test("an individual and a team competition are kept side by side, each replaced by its own kind alone", async ({
  page,
  traits,
}) => {
  await openMenu(page);
  await startCpuCup(page, traits);
  await press(button(page, TEXT.contestAbandon), traits);
  await press(page.getByRole("button", { name: LEAVE_KEPT }), traits);
  await reloadGame(page);
  await expect(contestRow(page, "individual")).toHaveAccessibleName(/^Indywidualne Puchar Świata, 1\/2$/);
  // The kept individual cup is not in the way of a team competition: no question.
  await press(contestRow(page, "team"), traits);
  await expect(page.getByRole("heading", { name: TEXT.team, exact: true })).toBeVisible();
  await chooseHills(page, traits, twoOwnHills());
  await press(button(page, TEXT.contestStart), traits);
  await expectTeamBoard(page);
  await press(button(page, TEXT.contestAbandon), traits);
  await press(page.getByRole("button", { name: LEAVE_KEPT }), traits);

  await reloadGame(page);
  await expect(contestRow(page, "individual")).toHaveAccessibleName(/^Indywidualne Puchar Świata, 1\/2$/);
  await expect(contestRow(page, "team")).toHaveAccessibleName(/^Drużynowe /);
  await press(contestRow(page, "team"), traits);
  await expect(page.getByRole("heading", { name: TEXT.team, exact: true })).toBeVisible();
  await press(button(page, /^Wznów/), traits);
  await expectTeamBoard(page);
  // Starting a new individual competition still asks before replacing its own kind.
  await press(button(page, TEXT.contestAbandon), traits);
  await press(page.getByRole("button", { name: LEAVE_KEPT }), traits);
  await press(contestRow(page, "individual"), traits);
  await press(page.getByRole("button", { name: /^Nowe zawody/ }), traits);
  await press(button(page, TEXT.contestStart), traits);
  await expect(page.getByText(/^Zapisane zawody: Puchar Świata/)).toBeVisible();
  await expect(page.getByRole("button", { name: /^Wróć do zapisanych/ })).toBeFocused();
});
