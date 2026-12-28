import { readFile } from "node:fs/promises";
import type { Locator, Page } from "@playwright/test";
import {
  backToMenu,
  button,
  contestRow,
  jumpCanvas,
  keptLines,
  openSetupAcrossKept,
  list,
  openCompetitionSetup,
  openMenu,
  press,
  reloadGame,
  TEXT,
} from "./support/app";
import {
  endsDrawn,
  chooseHills,
  goOnAfterJump,
  openTeamMembers,
  openTeamSetup,
  setUp,
  startCpuCup,
  startCpuTeamCup,
  teamBox,
  teamControl,
  teamCountry,
  teamGroup,
  twoOwnHills,
} from "./support/competition";
import { expect, test, type DeviceTraits } from "./support/fixtures";
import { playCleanJump, playJump } from "./support/jump";
import { layoutProblems, targetProblems } from "./support/layout-audit";

const TEAMS = ["Drużyna 1", "Finlandia", "Norwegia", "Austria"];
const FINAL = "Klasyfikacja końcowa";
const NEXT_ROUND = /^Rozpocznij 2\. serię/;
const PLAYER_NEXT = /^Dalej: skacze Gracz 1/;
const SKIP = /^Pomiń/;
const CUP_TITLE = "Puchar Drużynowy";
const TO_STANDINGS = "Dalej: klasyfikacja Pucharu";
const TO_END = "Wyniki końcowe";
const SECOND_HILL = /\(konkurs 2 z 2\)$/;
const AFTER_ONE_HILL = "Klasyfikacja po 1 z 2 konkursów";
const LAST_TEAM = "W zawodach musi startować co najmniej jedna drużyna.";
const TEAM_NAME = (team: string) => `Nazwa drużyny: ${team}`;
const MEMBER_NAME = (who: string) => `Imię zawodnika: ${who}`;

/** The list that says who controls a jumper, or the one of a computer jumper's level. */
const control = (page: Page, who: string) => page.getByRole("combobox", { name: `Sterowanie: ${who}`, exact: true });
const level = (page: Page, name: string) => page.getByRole("combobox", { name: `Poziom: ${name}`, exact: true });

/** The names of the jumpers on the board of a team competition, team by team as the board lists them. */
const boardNames = (page: Page): Promise<string[][]> =>
  page
    .locator(".contest-table tbody")
    .evaluateAll((teams) =>
      teams.map((team) =>
        Array.from(team.querySelectorAll("tr:not(.contest-team) .contest-who"), (who) => who.textContent),
      ),
    );

/** A team's group of rows on the board, as a screen reader finds it: by the team's name. */
const teamRows = (page: Page, team: string) => page.getByRole("rowgroup", { name: team, exact: true });
/** A renamed team keeps its flag, which a screen reader then reads with the name. */
const RENAMED = "Finlandia Orły";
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
  await expect(page.getByText(/^(drużynowe, |Puchar Drużynowy, )/)).toBeVisible();
  await press(contestRow(page, "team"), traits);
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
  // Teams level on points share a place.
  const totals = await page.locator(".contest-team .contest-total-value").allInnerTexts();
  expect(totals).toHaveLength(4);
  const places = totals.map((total) => `${totals.indexOf(total) + 1}.`);
  await expect(page.locator(".contest-team .contest-place")).toHaveText(places);
  // The end of a single competition: no cup to go on with.
  await expect(button(page, "Powtórz zawody")).toBeVisible();
  await press(button(page, "Menu"), traits);
  await expect(keptLines(page)).toHaveCount(0);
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
  await press(page.getByRole("button", { name: new RegExp(`^${TEXT.individual}`) }), traits);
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

test("the setup of a team competition, all of it open, keeps to the margins of a phone", async ({ page, traits }) => {
  test.skip(!traits.desktop, "the width is set by the test");
  await openMenu(page);
  await openTeamSetup(page, traits);
  for (const team of TEAMS) {
    await openTeamMembers(page, traits, team);
    await press(button(page, `Edycja kolorów drużyny: ${team}`), traits);
  }
  // The longest names, of the widest letter and without a space to break at.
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
  await expect(teamRows(page, "Drużyna 1").getByRole("row")).toHaveCount(5);
  await expect(page.locator(".contest-table tbody")).toHaveCount(1);
  await press(button(page, PLAYER_NEXT), traits);
  await playerJump(page, traits, 1);
  await press(button(page, NEXT_ROUND), traits);
  // The player's team is alone, so its jump follows at once.
  await playerJump(page, traits, 2);
  await expect(page.getByRole("table", { name: FINAL })).toBeVisible();
});

test("a mixed team keeps its choices over a reload, and a started competition keeps its teams", async ({
  page,
  traits,
}) => {
  await openMenu(page);
  await openTeamSetup(page, traits);
  await openTeamMembers(page, traits, "Finlandia");
  await control(page, "Aatu Lehtovaara").selectOption({ label: "gracz" });
  await expect(teamGroup(page, "Finlandia").getByText("Gracz 2 · gracz")).toBeVisible();
  await expect(level(page, "Aatu Lehtovaara")).toHaveCount(0);
  await expect(teamControl(page, "Finlandia")).toHaveValue("mixed");
  await level(page, "Eero Nurmikallio").selectOption({ label: "super" });
  await level(page, "Veikko Saarenheimo").selectOption({ label: "losowo" });
  await press(teamBox(page, "Norwegia"), traits);

  await reloadGame(page);
  await openTeamSetup(page, traits);
  await openTeamMembers(page, traits, "Finlandia");
  await expect(control(page, "Gracz 2")).toHaveValue("player");
  await expect(level(page, "Eero Nurmikallio")).toHaveValue("4");
  await expect(level(page, "Veikko Saarenheimo")).toHaveValue("5");
  await expect(teamBox(page, "Norwegia")).not.toBeChecked();

  await press(button(page, TEXT.contestStart), traits);
  await expect(page.locator(".contest-table tbody")).toHaveCount(3);
  await expect(teamRows(page, "Norwegia")).toHaveCount(0);
  await expect(teamRows(page, "Finlandia").getByRole("row", { name: /Gracz 2/ })).toBeVisible();

  // The setup changes after the start; the kept competition goes on with the teams it started with.
  await press(button(page, "Przerwij zawody"), traits);
  await press(button(page, "Wyjdź do menu (zawody zostaną zapisane)"), traits);
  await expect(keptLines(page)).toBeVisible();
  await openSetupAcrossKept(page, traits, "team");
  await press(teamBox(page, "Norwegia"), traits);
  await teamControl(page, "Finlandia").selectOption({ label: "komputer" });
  await backToMenu(page, traits);
  await press(contestRow(page, "team"), traits);
  await expect(page.locator(".contest-table tbody")).toHaveCount(3);
  await expect(teamRows(page, "Finlandia").getByRole("row", { name: /Gracz 2/ })).toBeVisible();
});

test("sixteen players take their turns team after team", async ({ page, traits }) => {
  await openMenu(page);
  await openTeamSetup(page, traits);
  for (const team of TEAMS) await teamControl(page, team).selectOption({ label: "gracze" });
  await expect(teamGroup(page, "Finlandia").getByText("Gracz 5 · gracz")).toBeVisible();
  await openTeamMembers(page, traits, "Austria");
  await expect(control(page, "Gracz 16")).toHaveValue("player");

  await press(button(page, TEXT.contestStart), traits);
  await expect(page.getByRole("row", { name: /Gracz \d+/ })).toHaveCount(16);
  // Before anyone has jumped, the board lists the teams in the drawn order, which is the order they jump in.
  const firsts = (await boardNames(page)).map(([first]) => first ?? "");
  const next = (turn: number) => button(page, `Dalej: skacze ${firsts[turn] ?? ""}`);
  for (const turn of [0, 1]) {
    await press(next(turn), traits);
    await expect(jumpCanvas(page)).toBeVisible();
    await playCleanJump(page, traits);
    await goOnAfterJump(page, traits);
    await expect(page.getByRole("row", { name: new RegExp(`${firsts[turn] ?? ""}(\\D|$)`) })).toContainText(
      /\d,\d+\s*m/,
    );
  }
  await expect(
    page.getByText(new RegExp(`^Rekord na tym urządzeniu: .* · (${firsts.slice(0, 2).join("|")})$`)),
  ).toBeVisible();

  await reloadGame(page);
  await press(contestRow(page, "team"), traits);
  await expect(next(2)).toBeVisible();
});

test("the teams are set up with the keyboard", async ({ page, traits }) => {
  test.skip(!traits.desktop, "a phone has no keyboard");
  await openMenu(page);
  await openTeamSetup(page, traits);
  await teamBox(page, "Norwegia").focus();
  await page.keyboard.press("Space");
  await expect(teamBox(page, "Norwegia")).not.toBeChecked();
  const members = page.getByRole("button", { name: "Ustaw zawodników: Finlandia" });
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
  await expect(teamCountry(page, "Drużyna 1")).toHaveValue("none");
  await expect(teamCountry(page, "Finlandia")).toHaveValue("FI");
  await teamCountry(page, "Finlandia").selectOption({ label: "Japonia" });
  await teamCountry(page, "Drużyna 1").selectOption({ label: "Polska" });
  await page.getByRole("textbox", { name: "Nazwa drużyny: Norwegia" }).fill("Orły");
  await teamCountry(page, "Norwegia Orły").selectOption({ label: "brak" });

  await reloadGame(page);
  await openTeamSetup(page, traits);
  await expect(teamCountry(page, "Japonia")).toHaveValue("JP");
  await expect(teamCountry(page, "Polska")).toHaveValue("PL");
  await expect(teamCountry(page, "Orły")).toHaveValue("none");
  await press(button(page, TEXT.contestStart), traits);

  // One of the team and one of each jumper, which a narrow screen does not show.
  for (const team of ["Japonia", "Polska", "Austria"]) {
    await expect(teamRows(page, team).locator(`.flag-icon[aria-label="${team}"]`)).toHaveCount(5);
  }
  await expect(teamRows(page, "Orły").locator(".flag-icon")).toHaveCount(0);
});

test("a chosen country flies in the standings of a team cup", async ({ page, traits }) => {
  await openMenu(page);
  await openTeamSetup(page, traits);
  await teamCountry(page, "Finlandia").selectOption({ label: "Japonia" });
  await page.getByRole("textbox", { name: "Nazwa drużyny: Austria" }).fill("Orły");
  await teamCountry(page, "Austria Orły").selectOption({ label: "Polska" });
  await teamControl(page, "Drużyna 1").selectOption({ label: "komputer" });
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
  const name = page.getByRole("textbox", { name: TEAM_NAME("Finlandia") });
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
  await expect(page.getByRole("heading", { name: "Finlandia O", exact: true, level: 3 })).toBeVisible();
});

test("a team's name, jumpers and colours are edited, shown on the board and kept over a reload", async ({
  page,
  traits,
}) => {
  await openMenu(page);
  await openTeamSetup(page, traits);
  const teamName = page.getByRole("textbox", { name: TEAM_NAME("Finlandia") });
  // A proper name: no spelling check, no autocorrection, no suggestions from other forms.
  await expect(teamName).toHaveAttribute("spellcheck", "false");
  await expect(teamName).toHaveAttribute("autocorrect", "off");
  await expect(teamName).toHaveAttribute("autocomplete", "off");
  await expect(teamName).toHaveAttribute("autocapitalize", "words");
  await teamName.fill("Or@ły");
  await teamName.press("Tab");
  await expect(teamName).toHaveValue("Orły");
  await expect(page.getByRole("heading", { name: RENAMED, exact: true, level: 3 })).toBeVisible();
  await openTeamMembers(page, traits, "Orły");
  const jumper = teamGroup(page, RENAMED).getByRole("textbox", { name: MEMBER_NAME("Aatu Lehtovaara") });
  await jumper.fill("Bolek");
  await jumper.press("Tab");
  await expect(teamGroup(page, RENAMED).getByText("Bolek · średni")).toBeVisible();

  const ownName = page.getByRole("textbox", { name: TEAM_NAME("Drużyna 1") });
  await ownName.fill("Domowi");
  await ownName.press("Tab");
  await openTeamMembers(page, traits, "Domowi");
  const player = teamGroup(page, "Domowi").getByRole("textbox", { name: MEMBER_NAME("Gracz 1") });
  await player.fill("Ala");
  await player.press("Tab");

  await press(teamGroup(page, RENAMED).getByRole("button", { name: "Edycja kolorów drużyny: Orły" }), traits);
  const colours = page.getByRole("group", { name: "Kolory drużyny: Orły" });
  const redSwatch = colours.getByRole("radio", { name: "Orły, Spodnie: czerwony" }).locator("xpath=ancestor::label");
  await press(redSwatch, traits);
  await expect(colours.getByRole("radio", { name: "Orły, Spodnie: czerwony" })).toBeChecked();
  await expect(page.getByRole("img", { name: "Podgląd skoczka w wybranym stroju: Orły" })).toBeVisible();

  // The reset takes its own button away: the focus goes back to the button that opened the colours.
  await teamGroup(page, "Domowi").getByRole("button", { name: "Edycja kolorów drużyny: Domowi" }).press("Enter");
  const own = page.getByRole("group", { name: "Kolory drużyny: Domowi" });
  await press(own.getByRole("radio", { name: "Domowi, Spodnie: czerwony" }).locator("xpath=ancestor::label"), traits);
  await own.getByRole("button", { name: "Barwy domyślne: Domowi" }).press("Enter");
  await expect(own.getByRole("button", { name: "Barwy domyślne: Domowi" })).toHaveCount(0);
  await expect(own.getByRole("radio", { name: "Domowi, Spodnie: czerwony" })).not.toBeChecked();
  await expect(teamGroup(page, "Domowi").getByRole("button", { name: "Edycja kolorów drużyny: Domowi" })).toBeFocused();

  await reloadGame(page);
  await openTeamSetup(page, traits);
  await expect(teamGroup(page, RENAMED).getByRole("textbox", { name: TEAM_NAME("Finlandia") })).toHaveValue("Orły");
  await expect(teamGroup(page, "Domowi").getByRole("textbox", { name: TEAM_NAME("Drużyna 1") })).toHaveValue("Domowi");
  await openTeamMembers(page, traits, "Orły");
  await expect(teamGroup(page, RENAMED).getByRole("textbox", { name: MEMBER_NAME("Aatu Lehtovaara") })).toHaveValue(
    "Bolek",
  );
  await press(teamGroup(page, RENAMED).getByRole("button", { name: "Edycja kolorów drużyny: Orły" }), traits);
  await expect(
    page.getByRole("group", { name: "Kolory drużyny: Orły" }).getByRole("radio", { name: "Orły, Spodnie: czerwony" }),
  ).toBeChecked();

  await press(button(page, TEXT.contestStart), traits);
  await expect(teamRows(page, RENAMED).getByRole("row", { name: /Bolek/ })).toBeVisible();
  await expect(teamRows(page, "Domowi").getByRole("row", { name: /Ala/ })).toBeVisible();
  await resume(page, traits);
  await expect(teamRows(page, RENAMED).getByRole("row", { name: /Bolek/ })).toBeVisible();
  await expect(teamRows(page, "Domowi").getByRole("row", { name: /Ala/ })).toBeVisible();

  // Editing the setup afterwards does not change the started competition.
  await press(button(page, "Przerwij zawody"), traits);
  await press(button(page, "Wyjdź do menu (zawody zostaną zapisane)"), traits);
  await expect(keptLines(page)).toBeVisible();
  await openSetupAcrossKept(page, traits, "team");
  const renamed = page.getByRole("textbox", { name: TEAM_NAME("Finlandia") });
  await renamed.fill("Zmiana");
  await renamed.press("Tab");
  await backToMenu(page, traits);
  await press(contestRow(page, "team"), traits);
  await expect(teamRows(page, RENAMED).getByRole("row", { name: /Bolek/ })).toBeVisible();
});

test("the settings of the teams hold at 320 px", async ({ page, traits }) => {
  test.skip(!traits.desktop, "the width is set by the test");
  await page.setViewportSize({ width: 320, height: 640 });
  await openMenu(page);
  await openTeamSetup(page, traits);
  for (const team of TEAMS) await openTeamMembers(page, traits, team);
  await control(page, "Aatu Lehtovaara").selectOption({ label: "gracz" });
  await level(page, "Eero Nurmikallio").selectOption({ label: "najsłabszy" });
  expect(await layoutProblems(page), "mixed team").toEqual([]);
  expect(await targetProblems(page), "targets").toEqual([]);
  for (const team of TEAMS) await teamControl(page, team).selectOption({ label: "gracze" });
  expect(await layoutProblems(page), "sixteen players").toEqual([]);
  for (const team of ["Finlandia", "Norwegia", "Austria"]) await press(teamBox(page, team), traits);
  expect(await layoutProblems(page), "one team").toEqual([]);
  await press(teamGroup(page, "Drużyna 1").getByRole("button", { name: "Edycja kolorów drużyny: Drużyna 1" }), traits);
  await expect(page.getByRole("group", { name: "Kolory drużyny: Drużyna 1" })).toBeVisible();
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
  await expect(page.locator(".contest-row")).toHaveCount(1);
}

test("two teams of one country keep their numbers where the cup cuts their names on a phone", async ({
  page,
  traits,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openMenu(page);
  await openTeamSetup(page, traits);
  await teamCountry(page, "Drużyna 1").selectOption({ label: "Wielka Brytania" });
  await teamCountry(page, "Finlandia").selectOption({ label: "Wielka Brytania" });
  await teamControl(page, "Wielka Brytania 1").selectOption({ label: "komputer" });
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
  await press(button(page, TO_END), traits);
  await expect(page.getByRole("list", { name: "Podium" })).toBeVisible();
  await expect(names).toHaveCount(2);
  expect(await endsDrawn(names), "podium").toEqual([true, true]);
  const cut = await names.evaluateAll((elements) =>
    elements.some((element) =>
      Array.from(element.querySelectorAll("*")).some((part) => part.scrollWidth > part.clientWidth),
    ),
  );
  expect(cut, "a step of the podium is too narrow for the whole name").toBe(true);
  expect(await layoutProblems(page)).toEqual([]);
});

test("a team cup of two hills runs to its podium, over reloads at the standings and in a competition", async ({
  page,
  traits,
}) => {
  await openMenu(page);
  await openTeamSetup(page, traits);
  await chooseHills(page, traits, twoOwnHills());
  await expect(button(page, TEXT.contestStart)).toHaveAccessibleDescription(`${CUP_TITLE}: 2 konkursy`);
  await press(button(page, TEXT.contestStart), traits);
  await expect(page.getByText("Konkurs 1 z 2")).toBeVisible();
  await playCompetition(page, traits);

  await press(button(page, TO_STANDINGS), traits);
  await expectTeamStandings(page);
  const standings = await page.locator(".contest-table").innerText();
  await reloadGame(page);
  await expect(page.getByText(`${CUP_TITLE}, klasyfikacja po 1 z 2`)).toBeVisible();
  await press(contestRow(page, "team"), traits);
  await expectTeamStandings(page);
  expect(await page.locator(".contest-table").innerText()).toBe(standings);

  await press(button(page, SECOND_HILL), traits);
  await expect(page.getByText("Konkurs 2 z 2")).toBeVisible();
  await press(button(page, PLAYER_NEXT), traits);
  await playerJump(page, traits, 1);
  await expect(page.getByRole("table", { name: "Wyniki po 1. serii" })).toBeVisible();
  const board = await page.locator(".contest-table").innerText();
  await reloadGame(page);
  await expect(page.getByText(`${CUP_TITLE}, 2/2`)).toBeVisible();
  await press(contestRow(page, "team"), traits);
  expect(await page.locator(".contest-table").innerText()).toBe(board);
  await playSecondRound(page, traits);

  await press(button(page, TO_END), traits);
  await expectTeamPodium(page);
  await press(button(page, "Menu"), traits);
  await expect(keptLines(page)).toHaveCount(0);
});

test("a double team cup on one hill goes on from a file saved at its standings", async ({ page, traits }) => {
  // The file comes as a download on every device, so the test can take it.
  await page.addInitScript(() => Object.defineProperty(navigator, "canShare", { value: undefined }));
  await openMenu(page);
  await openTeamSetup(page, traits);
  await teamControl(page, "Drużyna 1").selectOption({ label: "komputer" });
  await setUp(page, traits, { "Podwójny Puchar": true });
  await expect(button(page, TEXT.contestStart)).toHaveAccessibleDescription(`${CUP_TITLE}: 2 konkursy`);
  await press(button(page, TEXT.contestStart), traits);
  await press(button(page, NEXT_ROUND), traits);
  await press(button(page, TO_STANDINGS), traits);
  await expectTeamStandings(page);
  const standings = await page.locator(".contest-table").innerText();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    press(button(page, "Zapisz zawody do pliku"), traits),
  ]);
  const buffer = await readFile(await download.path());

  await press(button(page, "Przerwij zawody"), traits);
  await press(button(page, "Zakończ zawody (zapis zostanie usunięty)"), traits);
  await openCompetitionSetup(page, traits);
  const file = { name: download.suggestedFilename(), mimeType: "application/json", buffer };
  await page.getByLabel("Wczytaj zawody z pliku").setInputFiles(file);
  await expectTeamStandings(page);
  expect(await page.locator(".contest-table").innerText()).toBe(standings);
  await press(button(page, SECOND_HILL), traits);
  await press(button(page, NEXT_ROUND), traits);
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
  for (const way of [SECOND_HILL, NEXT_ROUND, TO_END]) {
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
  await reloadGame(page);
  await expect(contestRow(page, "individual")).toHaveAccessibleName(/^Indywidualne Puchar Świata, 1\/2$/);
  // The kept individual cup is not in the way of a team competition: no question.
  await press(contestRow(page, "team"), traits);
  await expect(page.getByRole("heading", { name: TEXT.competition, exact: true })).toBeVisible();
  await page.getByRole("combobox", { name: "Rodzaj zawodów" }).selectOption({ label: "Indywidualne" });
  await press(button(page, TEXT.contestStart), traits);
  await expect(page.getByText("Masz zapisane zawody (Puchar Świata · konkurs 1 z 2", { exact: false })).toBeVisible();
  await press(button(page, "Nie, wróć"), traits);
  await page.getByRole("combobox", { name: "Rodzaj zawodów" }).selectOption({ label: "Drużynowe" });
  await press(button(page, TEXT.contestStart), traits);
  await expectTeamBoard(page);

  await reloadGame(page);
  await expect(contestRow(page, "individual")).toHaveAccessibleName(/^Indywidualne Puchar Świata, 1\/2$/);
  await expect(contestRow(page, "team")).toHaveAccessibleName(/^Drużynowe drużynowe, /);
  await press(contestRow(page, "team"), traits);
  await expectTeamBoard(page);
});
