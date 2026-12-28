import { button, onEveryScreen, openHillList, openMenu, openMore, press, TEXT } from "./support/app";
import { CATALOGS } from "./support/catalogs";
import { expect, test } from "./support/fixtures";
import { boxOf, LAYOUT_SLACK_PX } from "./support/geometry";

const TITLES: Readonly<Record<string, string>> = {
  menu: "Telemark",
  outfit: "Strój · Telemark",
  "how to jump": "Jak skakać · Telemark",
  more: "Więcej · Telemark",
  install: "Gra jako aplikacja · Telemark",
  about: "O grze · Telemark",
  privacy: "Prywatność · Telemark",
  settings: "Ustawienia · Telemark",
  replays: "Powtórki · Telemark",
  "daily challenge": "Wyzwanie dnia · Telemark",
  "hill list": "Wybór skoczni · Telemark",
  jump: "Skok: Ćwiczebna K90 · Telemark",
  "competition setup": "Indywidualne · Telemark",
  "competition board": "Zawody: Ćwiczebna K90 · Telemark",
  // Opening the controls of the jump screen does not change where the player is.
  "jump with the controls open": "Skok: Ćwiczebna K90 · Telemark",
};
const TRANSPARENT = "rgba(0, 0, 0, 0)";

test("each screen has its own title and the page background is set on the root element", async ({ page, traits }) => {
  const titles = new Map<string, string>();
  await onEveryScreen(page, traits, async (screen) => {
    await expect(page, `title of "${screen}"`).toHaveTitle(TITLES[screen] ?? "");
    titles.set(screen, await page.title());

    // The background painted beside the picture in landscape and behind an overscroll is the root's: it must
    // be a real colour and the same one the page content sits on, or a band of another colour shows.
    const colours = await page.evaluate(() => ({
      root: getComputedStyle(document.documentElement).backgroundColor,
      body: getComputedStyle(document.body).backgroundColor,
    }));
    expect(colours.root, `root background on "${screen}"`).not.toBe(TRANSPARENT);
    expect(colours.root).toBe(colours.body);
  });
  expect(
    new Set([
      titles.get("menu"),
      titles.get("outfit"),
      titles.get("how to jump"),
      titles.get("more"),
      titles.get("install"),
      titles.get("about"),
      titles.get("privacy"),
      titles.get("settings"),
      titles.get("hill list"),
      titles.get("jump"),
      titles.get("competition setup"),
      titles.get("competition board"),
    ]).size,
  ).toBe(12);
});

// A window too short for the menu and for the hill list, so that both scroll on every device profile. The hill
// list with its one built-in hill is about 270 pixels high on a narrow phone, so 300 would not do there.
const SHORT_WINDOW_HEIGHT_PX = 200;

test("a screen opens at its top, whatever the scroll position of the one before", async ({
  page,
  traits,
  viewport,
}) => {
  await page.setViewportSize({ width: (viewport ?? { width: 0 }).width, height: SHORT_WINDOW_HEIGHT_PX });
  const scrolledBy = (): Promise<number> =>
    page.evaluate(() => document.querySelector(".screen-frame .screen")?.scrollTop ?? 0);
  const scrollToEnd = (): Promise<void> =>
    page.evaluate(() => {
      const screen = document.querySelector(".screen-frame .screen");
      if (screen) screen.scrollTop = screen.scrollHeight;
    });
  const title = page.getByRole("heading", { name: "Telemark" });

  await openMenu(page);
  const titleAtFirst = await boxOf(title);
  await scrollToEnd();
  expect(await scrolledBy(), "the menu scrolls in a short window").toBeGreaterThan(0);

  await openHillList(page, traits);
  expect(await scrolledBy(), "scroll position of the hill list when it opens").toBe(0);
  await scrollToEnd();
  expect(await scrolledBy(), "the hill list scrolls in a short window").toBeGreaterThan(0);

  await press(button(page, TEXT.back), traits);
  await expect(page.getByRole("heading", { name: TEXT.menuHeading })).toBeVisible();
  expect(await scrolledBy(), "scroll position of the menu when it opens again").toBe(0);
  expect(Math.abs((await boxOf(title)).y - titleAtFirst.y), "the title is where it was").toBeLessThanOrEqual(
    LAYOUT_SLACK_PX,
  );
});

test("the screen More links to the source code in a new tab", async ({ page, traits }) => {
  await openMenu(page);
  await openMore(page, traits);
  // The new tab is said in the link's own name.
  const link = page.getByRole("link", {
    name: "Kod źródłowy GitHub: Kod źródłowy na GitHubie, otwiera się w przeglądarce",
  });
  await expect(link).toHaveAttribute("href", "https://github.com/visvaya/telemark");
  // A new tab, which gets neither this page's window nor its address.
  await expect(link).toHaveAttribute("target", "_blank");
  await expect(link).toHaveAttribute("rel", "noopener noreferrer");
  const site = page.getByRole("link", {
    name: "DSJ2 mediamond.fi: Deluxe Ski Jump 2, strona Mediamond, otwiera się w przeglądarce",
  });
  await expect(site).toHaveAttribute("href", "https://www.mediamond.fi/dsj2/");
  await expect(site).toHaveAttribute("target", "_blank");
  await expect(site).toHaveAttribute("rel", "noopener noreferrer");
});

test("the screen about the application tells the room the game takes and how to remove it", async ({
  page,
  traits,
}) => {
  await openMenu(page);
  await openMore(page, traits);
  await press(button(page, TEXT.install), traits);
  await expect(page.getByRole("heading", { name: "Miejsce na urządzeniu" })).toBeVisible();
  // Every engine of the matrix either counts the bytes or says it does not; the count never stays pending.
  await expect(page.getByText(/zajmuje teraz około \d+,\d (KB|MB)|nie podaje, ile miejsca/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Usunięcie gry" })).toBeVisible();
});

test.describe("without scripts", () => {
  test.use({ javaScriptEnabled: false });

  test("the page says the game needs scripts, and not that it is loading", async ({ page }) => {
    await page.goto("/");
    // Playwright's text selectors skip the content of a noscript element, so it is found by its tag.
    await expect(page.locator("noscript > p")).toContainText("Telemark potrzebuje JavaScriptu");
    await expect(page.locator("noscript > p")).toBeVisible();
    // Without scripts no language can be picked, so the note is there in all ten.
    const lines = page.locator("noscript > p > span[lang]");
    await expect(lines).toHaveCount(10);
    for (const line of await lines.all()) await expect(line).toBeVisible();
    // The note of a game that is still loading shows after 1.5 s: it is not to show here at all.
    // oxlint-disable-next-line playwright/no-wait-for-timeout -- waits past the 1.5 s after which the note would show
    await page.waitForTimeout(2000);
    await expect(page.locator("#root .boot-note")).toBeHidden();
  });
});

test("the menu names the hill of the day and More tells what the screen is", async ({ page, traits }) => {
  await openMenu(page);
  const bar = page.locator(".screen-bar");
  await expect(bar).toContainText("Skocznia dnia");
  await expect(bar).toContainText(/K\d+/);
  await openMore(page, traits);
  await expect(page.locator(".screen-bar")).toContainText("Wersja");
  await expect(page.locator(".screen-bar")).toContainText(/\d+\.\d+\.\d+/);
  const { more } = CATALOGS.pl;
  await expect(page.getByText(more.filesHelp)).toBeVisible();
  await expect(page.getByText(more.homage)).toBeVisible();
});
