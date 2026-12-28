// The ways between the days of the daily challenge: the calendar, its buttons and what they ask the server for.
import type { Page } from "@playwright/test";
import { DAY_MS, dayAt, dayStartMs } from "../src/challenge/challenge-day";
import { memoryApi } from "../src/server/test-support/memory-api";
import { button, challengeTableHere, keepChallenge, openMenu, press } from "./support/app";
import {
  calendarDays,
  nameField,
  openChallenge,
  openChallengeCalendar,
  rows,
  startButton,
} from "./support/challenge-screen";
import {
  apiWithJumps,
  apiWithYesterdaysJump,
  hold,
  OTHER_PLAYER_KEY,
  serveChallenge,
  tablesAsked,
} from "./support/challenge-server";
import { expect, test } from "./support/fixtures";

// The server here is the page's router, as in daily-challenge.spec.ts.
test.use({ serviceWorkers: "block" });
test.beforeEach(({ page }) => page.addInitScript(() => Reflect.deleteProperty(Navigator.prototype, "serviceWorker")));

test("the calendar and the buttons go straight to a day, to the first one and back to today", async ({
  page,
  traits,
}) => {
  await serveChallenge(page, await apiWithYesterdaysJump());
  await openMenu(page);
  await openChallengeCalendar(page, traits);
  const days = calendarDays(page);
  // Today and the 30 days the server keeps.
  await expect(days).toHaveCount(31);
  await expect(days.last()).toBeChecked();
  await expect(button(page, "Dzisiaj")).toHaveAttribute("aria-disabled", "true");

  await press(button(page, "Pierwszy"), traits);
  await expect(days.first()).toBeChecked();
  // Today's table, empty too, stays until the first day's is here and moves the calendar under the next press.
  await expect(startButton(page)).toHaveCount(0);
  await expect(page.getByText("Tabela jest jeszcze pusta.")).toBeVisible();
  await expect(button(page, "Pierwszy")).toHaveAttribute("aria-disabled", "true");
  await expect(button(page, "Poprzedni")).toHaveAttribute("aria-disabled", "true");

  await press(page.locator(".calendar-day:not(.calendar-day-off)").nth(-2), traits);
  await expect(days.nth(-2)).toBeChecked();
  await expect(rows(page)).toContainText("Jussi");
  await expect(days.nth(-2)).toHaveAccessibleName(await page.getByRole("heading", { level: 2 }).first().innerText());

  await press(button(page, "Dzisiaj"), traits);
  await expect(startButton(page)).toBeVisible();
  await expect(days.last()).toBeChecked();
  await days.last().focus();
  await page.keyboard.press("ArrowLeft");
  await expect(days.nth(-2)).toBeFocused();
  await expect(rows(page)).toContainText("Jussi");
});

test("the sections stand equally far from each other", async ({ page, traits }) => {
  /** The heights of the letters and lines of text differ by less. */
  const TOLERANCE_PX = 12;
  /** The space between what is seen of one section and of the next: its text, its fields and its framed buttons. */
  const gaps = async (selectors: readonly string[]): Promise<number[]> =>
    page.evaluate((list) => {
      const boxes = (section: Element) => {
        const framed = Array.from(section.querySelectorAll("input, button, .row, .calendar-day"));
        const texts = document.createTreeWalker(section, NodeFilter.SHOW_TEXT);
        const rects = framed.map((el) => el.getBoundingClientRect());
        for (let text = texts.nextNode(); text !== null; text = texts.nextNode()) {
          if (text.parentElement?.closest(".sr-only") !== null) continue;
          const range = document.createRange();
          range.selectNodeContents(text);
          rects.push(range.getBoundingClientRect());
        }
        const drawn = rects.filter((box) => box.height > 0);
        if (drawn.length === 0) return null;
        return { top: Math.min(...drawn.map((b) => b.top)), bottom: Math.max(...drawn.map((b) => b.bottom)) };
      };
      const seen = list.map((selector) => {
        const found = document.querySelector(selector);
        if (found === null) throw new Error(`no section for ${selector}`);
        const measured = boxes(found);
        if (measured === null) throw new Error(`nothing to measure in ${selector}`);
        return measured;
      });
      return seen.slice(1).map((section, i) => Math.round(section.top - (seen[i]?.bottom ?? 0)));
    }, selectors);
  const INTRO = ".challenge-start-col:first-child > div:first-child";
  const START = ".challenge-start-col:first-child > .challenge-start-actions";
  const BACK = ".challenge-start-col:first-child > .challenge-actions";
  const TABLE = ".challenge-start-col:first-child > .challenge-section";
  const RIGHT = [
    ".challenge-start-col:last-child > .challenge-section:first-child",
    ".challenge-start-col:last-child > .challenge-section:last-child",
  ];
  await serveChallenge(page, await apiWithYesterdaysJump());
  await openMenu(page);
  await openChallengeCalendar(page, traits);
  await expect(startButton(page)).toBeVisible();
  const today = { left: await gaps([INTRO, START, BACK, TABLE]), right: await gaps(RIGHT) };
  await press(button(page, "Poprzedni"), traits);
  await expect(rows(page)).toContainText("Jussi");
  const past = { left: await gaps([INTRO, BACK, TABLE]), right: await gaps(RIGHT) };
  await press(button(page, "Kalendarz"), traits);
  await press(button(page, "Tabela 1"), traits);
  await expect(rows(page)).toHaveCount(0);
  const folded = { left: await gaps([INTRO, BACK, TABLE]), right: await gaps(RIGHT) };
  for (const found of [today, past, folded]) {
    for (const side of [found.left, found.right]) {
      expect(Math.max(...side) - Math.min(...side), `gaps of ${side.join(", ")} px`).toBeLessThan(TOLERANCE_PX);
    }
  }
});

test("the calendar starts open and stays as left until the game is closed", async ({ page, traits }) => {
  await serveChallenge(page);
  await openMenu(page);
  await openChallenge(page, traits);
  const fold = button(page, "Kalendarz");
  await expect(fold).toHaveAttribute("aria-expanded", "true");
  await expect(calendarDays(page)).toHaveCount(31);
  await expect(button(page, "Poprzedni")).toBeVisible();

  await press(fold, traits);
  await expect(fold).toHaveAttribute("aria-expanded", "false");
  await expect(calendarDays(page)).toHaveCount(0);
  await challengeTableHere(page);
  await press(button(page, "Wstecz"), traits);
  await openChallenge(page, traits);
  await expect(fold).toHaveAttribute("aria-expanded", "false");
  await press(fold, traits);
  await expect(calendarDays(page)).toHaveCount(31);

  await press(button(page, "Wstecz"), traits);
  await openChallenge(page, traits);
  await expect(calendarDays(page)).toHaveCount(31);
});

test("no day before the challenge began is offered", async ({ page, traits }) => {
  await serveChallenge(page, memoryApi(Date.now(), dayAt(Date.now() - DAY_MS)));
  await openMenu(page);
  await openChallengeCalendar(page, traits);
  await expect(calendarDays(page)).toHaveCount(2);
  // The days before the first one stand there too, not to be chosen, and so do the days still to come.
  const firstDate = Number(dayAt(Date.now() - DAY_MS).slice(-2));
  const off = page.locator(".calendar-day-off");
  await expect(off.first()).toHaveText("1");
  await expect(off.nth(firstDate - 2)).toHaveText(String(firstDate - 1));
  await press(button(page, "Pierwszy"), traits);
  await expect(calendarDays(page).first()).toBeChecked();
  await expect(button(page, "Poprzedni")).toHaveAttribute("aria-disabled", "true");
});

/** Chooses a day while the page's clock stands still, which a click of the pointer would wait for. */
const choose = (page: Page, at: number) =>
  calendarDays(page)
    .nth(at)
    .evaluate((day: HTMLElement) => (day.focus(), day.click()));

test("days passed quickly in the calendar are not asked for", async ({ page, traits }) => {
  await serveChallenge(page);
  await page.clock.install();
  await openMenu(page);
  await openChallengeCalendar(page, traits);
  await expect(calendarDays(page)).toHaveCount(31);
  const asked = tablesAsked(page);
  await page.clock.pauseAt(Date.now() + 1000);
  // Also over today, whose table is on the screen, as a held arrow key goes round.
  for (const at of [-2, -1, 0, -1, -2, -1, 24]) {
    await choose(page, at);
    await page.clock.runFor(50);
  }
  await page.clock.resume();
  await expect.poll(() => asked).toEqual([`/api/challenge/${dayAt(Date.now() - 6 * DAY_MS)}`]);
});

test("a day just chosen is waited for also when a new name reaches the table meanwhile", async ({ page, traits }) => {
  const dayMs = dayStartMs(dayAt(Date.now())) ?? 0;
  await serveChallenge(page, await apiWithJumps([{ key: OTHER_PLAYER_KEY, name: "Jussi", startMs: dayMs }]));
  await page.clock.install();
  await openMenu(page);
  await keepChallenge(page, { key: OTHER_PLAYER_KEY, name: "Jussi", days: [dayAt(dayMs)], pending: null });
  await openChallengeCalendar(page, traits);
  await nameField(page).fill("Ala");
  const release = await hold(page, "name");
  await press(button(page, "Zmień imię"), traits);
  const asked = tablesAsked(page);
  // The page's timers stand still from here on, well before the one that gives the request up.
  await page.clock.pauseAt(Date.now() + 1000);
  await choose(page, -2);
  const renamed = page.waitForResponse("**/api/challenge/name");
  release();
  await (await renamed).finished();
  // A round trip of the page, after which it has followed the answer, and after its timers one more.
  const settle = () => page.evaluate(() => fetch("/release.json").then((answer) => answer.ok));
  await settle();
  await page.clock.runFor(100);
  await settle();
  expect(asked).toEqual([]);
  await page.clock.runFor(200);
  await expect.poll(() => asked).toEqual([`/api/challenge/${dayAt(dayMs - DAY_MS)}`]);
  // The checks after a test wait for the page's timers.
  await page.clock.resume();
});
