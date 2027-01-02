// The ways between the days of the daily challenge: the calendar, its buttons and what they ask the server for.
import type { Page } from "@playwright/test";
import { DAY_MS, dayAt, dayStartMs } from "../src/challenge/challenge-day";
import { playerKeyFrom } from "../src/challenge/challenge-client";
import { LANGUAGE_IDS } from "../src/text/language";
import { memoryApi } from "../src/server/test-support/memory-api";
import { TEXT, button, challengeTableHere, keepChallenge, openMenu, press } from "./support/app";
import { CATALOGS } from "./support/catalogs";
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

/** Whether a value is a plain object this test can read fields from. */
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;

/** Whether a value is an array, kept as unknown items. */
const isUnknownArray = (value: unknown): value is readonly unknown[] => Array.isArray(value);

type ChallengeApi = Awaited<ReturnType<typeof apiWithJumps>>;

/** An API whose first row of a day's table is a fall, as the mocked server answers it. */
function withFallRow(api: ChallengeApi): ChallengeApi {
  const send: ChallengeApi["send"] = api.send;
  const wrappedSend: ChallengeApi["send"] = async (path, init) => {
    const answer = await send(path, init);
    const body: unknown = answer.body;
    if (!isRecord(body)) return answer;
    const tableRows = body["rows"];
    if (!isUnknownArray(tableRows)) return answer;
    const first = tableRows[0];
    if (!isRecord(first)) return answer;
    const changed = tableRows.map((entry, index) =>
      index === 0 ? { ...first, fell: true, distanceM: 22.85, points: 27.42 } : entry,
    );
    return { ...answer, body: { ...body, rows: changed } };
  };
  return { ...api, send: wrappedSend };
}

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
    const all = [...found.left, ...found.right];
    expect(Math.max(...all) - Math.min(...all), `gaps of ${all.join(", ")} px`).toBeLessThan(TOLERANCE_PX);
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
  // A day inside a month: on the second of one the first day has none before it there.
  const nowMs = Date.UTC(2026, 11, 16, 12);
  await page.clock.setFixedTime(nowMs);
  const { net } = await serveChallenge(page, memoryApi(nowMs, dayAt(nowMs - DAY_MS)));
  net.aheadMs = nowMs - Date.now();
  await openMenu(page);
  await openChallengeCalendar(page, traits);
  await expect(calendarDays(page)).toHaveCount(2);
  // The days before the first one stand there too, not to be chosen, and so do the days still to come.
  const firstDate = Number(dayAt(nowMs - DAY_MS).slice(-2));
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

test.describe("the steps of the calendar", () => {
  test.use({ expectedProblems: /ERR_INTERNET_DISCONNECTED/ });

  test("the step that reaches today keeps the focus, also when the table cannot come", async ({ page, traits }) => {
    const { net } = await serveChallenge(page, await apiWithYesterdaysJump());
    await openMenu(page);
    await openChallengeCalendar(page, traits);
    await press(button(page, "Poprzedni"), traits);
    await expect(rows(page)).toContainText("Jussi");
    const next = button(page, "Następny");
    await next.focus();
    await page.keyboard.press("Enter");
    await expect(startButton(page)).toBeVisible();
    await expect(next).toHaveAttribute("aria-disabled", "true");
    await expect(next).toBeFocused();

    await press(button(page, "Poprzedni"), traits);
    await expect(rows(page)).toContainText("Jussi");
    net.down = true;
    await next.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByText("Reszta gry działa bez sieci.")).toBeVisible();
    await expect(next).toBeFocused();
  });
});

test("the four steps of the calendar keep every word whole in every language at 320 px", async ({ page, traits }) => {
  await serveChallenge(page, await apiWithYesterdaysJump());
  await openMenu(page);
  await page.setViewportSize({ width: 320, height: 568 });
  await openChallengeCalendar(page, traits);
  const labels = LANGUAGE_IDS.map((id) => {
    const c = CATALOGS[id].challenge;
    return { id, texts: [c.firstDay, c.previousDay, c.nextDay, c.todayButton] };
  });
  const problems = await page.evaluate((all) => {
    const screen = document.querySelector(".screen.challenge-screen");
    const steps = document.querySelector(".challenge-steps");
    if (!(screen instanceof HTMLElement) || !(steps instanceof HTMLElement)) return ["no calendar steps"];
    const buttons = Array.from(steps.children).filter(
      (child): child is HTMLButtonElement => child.tagName === "BUTTON",
    );
    const brokenWords = (step: HTMLButtonElement): string[] => {
      const broken: string[] = [];
      for (const node of Array.from(step.childNodes)) {
        if (node.nodeType !== Node.TEXT_NODE || node.textContent === null) continue;
        for (const match of node.textContent.matchAll(/\S+/gu)) {
          const range = document.createRange();
          range.setStart(node, match.index);
          range.setEnd(node, match.index + match[0].length);
          if (range.getClientRects().length > 1) broken.push(match[0]);
        }
      }
      return broken;
    };
    const found: string[] = [];
    const screenBox = screen.getBoundingClientRect();
    for (const { id, texts } of all) {
      for (const [index, step] of buttons.entries()) {
        step.textContent = texts[index] ?? "";
      }
      if (screen.scrollWidth > screen.clientWidth + 1) {
        found.push(`${id}: the screen scrolls sideways`);
      }
      for (const step of buttons) {
        const box = step.getBoundingClientRect();
        if (box.left < screenBox.left - 1 || box.right > screenBox.right + 1) {
          found.push(`${id}: "${step.textContent}" sticks out of the screen`);
        }
        for (const word of brokenWords(step)) {
          found.push(`${id}: "${word}" is broken inside the word`);
        }
      }
    }
    return found;
  }, labels);
  expect(problems).toEqual([]);
});

test("every row of the table of the day ends its cells at the same x on a phone and a computer", async ({
  page,
  traits,
}) => {
  const dayMs = dayStartMs(dayAt(Date.now())) ?? 0;
  const other = playerKeyFrom(new Uint8Array(32).fill(8));
  await serveChallenge(
    page,
    await apiWithJumps([
      { key: OTHER_PLAYER_KEY, name: "Jussi", startMs: dayMs },
      { key: other, name: "Ala", startMs: dayMs },
    ]),
  );
  await openMenu(page);
  await openChallenge(page, traits);
  await challengeTableHere(page);
  const problems: string[] = [];
  for (const width of [320, 390, 768]) {
    await page.setViewportSize({ width, height: 900 });
    const found = await page.evaluate(() =>
      Array.from(document.querySelectorAll(".challenge-table")).flatMap((table) => {
        const bodyRows = Array.from(table.querySelectorAll("tbody tr.challenge-row"));
        const ends = bodyRows.map((row) =>
          Array.from(row.children, (cell) => Math.round(cell.getBoundingClientRect().right)),
        );
        const columns = Math.max(0, ...ends.map((row) => row.length));
        return Array.from({ length: columns }, (_, index) => {
          const all = new Set(ends.map((row) => row[index]));
          return all.size <= 1 ? [] : [`cell ${index + 1} ends at ${[...all].join(", ")}`];
        }).flat();
      }),
    );
    problems.push(...found.map((problem) => `${width} px: ${problem}`));
  }
  expect(problems).toEqual([]);
});

test("the table of the day names its table roles for a display changed by CSS", async ({ page, traits }) => {
  await serveChallenge(page, await apiWithYesterdaysJump());
  await openMenu(page);
  await openChallengeCalendar(page, traits);
  await press(button(page, "Poprzedni"), traits);
  await expect(rows(page)).toContainText("Jussi");
  const problems = await page.evaluate(() => {
    const found: string[] = [];
    const want = (scope: Element, selector: string, role: string) => {
      for (const element of scope.querySelectorAll(selector)) {
        if (element.getAttribute("role") !== role) {
          found.push(
            `<${element.tagName.toLowerCase()}> has role "${element.getAttribute("role") ?? ""}", not "${role}"`,
          );
        }
      }
    };
    for (const table of document.querySelectorAll(".challenge-table")) {
      if (table.getAttribute("role") !== "table") found.push("the table is not a table role");
      want(table, "thead, tbody", "rowgroup");
      want(table, "tr", "row");
      want(table, "th[scope=col]", "columnheader");
      want(table, "td", "cell");
    }
    return found;
  });
  expect(problems).toEqual([]);
});

test("on a computer the table head is one line and stands over its columns", async ({ page, traits, viewport }) => {
  test.skip((viewport?.width ?? 0) < 768, "the table has one line only on a computer");
  await serveChallenge(page, await apiWithYesterdaysJump());
  await openMenu(page);
  await openChallengeCalendar(page, traits);
  await press(button(page, "Poprzedni"), traits);
  await expect(rows(page)).toContainText("Jussi");
  const geometry = await page.evaluate(() => {
    const head = Array.from(document.querySelectorAll(".challenge-table thead th"));
    const cells = Array.from(document.querySelectorAll(".challenge-table tbody tr.challenge-row:first-child td"));
    return {
      tops: head.map((th) => Math.round(th.getBoundingClientRect().top)),
      aligned: head.map((th, index) => {
        const cell = cells[index];
        if (cell === undefined) return false;
        const a = th.getBoundingClientRect();
        const b = cell.getBoundingClientRect();
        return Math.abs(a.left - b.left) <= 1 && Math.abs(a.right - b.right) <= 1;
      }),
      align: cells.map((cell) => getComputedStyle(cell).textAlign),
      headAlign: head.map((th) => getComputedStyle(th).textAlign),
    };
  });
  expect(new Set(geometry.tops).size, "head lines").toBe(1);
  expect(geometry.aligned).toEqual([true, true, true, true]);
  expect(geometry.align.slice(2)).toEqual(["right", "right"]);
  expect(geometry.headAlign.slice(2)).toEqual(["right", "right"]);
});

test("on a computer the steps of the calendar stand two to a line", async ({ page, traits, viewport }) => {
  test.skip((viewport?.width ?? 0) < 768, "the computer calendar has the wider columns");
  await serveChallenge(page, await apiWithYesterdaysJump());
  await openMenu(page);
  await openChallengeCalendar(page, traits);
  const lines = await page.evaluate(() => {
    const counts = new Map<number, number>();
    for (const step of document.querySelectorAll(".challenge-steps > button")) {
      const top = Math.round(step.getBoundingClientRect().top);
      counts.set(top, (counts.get(top) ?? 0) + 1);
    }
    return [...counts.values()];
  });
  expect(lines).toEqual([2, 2]);
});

test("the rule under the title stands the same distance from it as on another screen", async ({ page, traits }) => {
  await serveChallenge(page);
  await openMenu(page);
  await openChallenge(page, traits);
  const gap = () =>
    page.evaluate(() => {
      const title = document.querySelector("h1.screen-title");
      const rule = document.querySelector(".screen-frame > .screen > hr.rule");
      if (!(title instanceof HTMLElement) || !(rule instanceof HTMLElement)) throw new TypeError("no title or rule");
      return Math.round(rule.getBoundingClientRect().top - title.getBoundingClientRect().bottom);
    });
  const challengeGap = await gap();
  await press(button(page, TEXT.back), traits);
  await expect(page.getByRole("heading", { name: TEXT.menuHeading })).toBeVisible();
  await press(button(page, TEXT.replays), traits);
  await expect(page.getByRole("heading", { name: TEXT.replays })).toBeVisible();
  expect(challengeGap, "the rule under the title").toBe(await gap());
});

test("a fall in the table of the day stands beside its distance on one line", async ({ page, traits, viewport }) => {
  test.skip((viewport?.width ?? 0) < 768, "the computer table has room for the distance and its fall");
  const day = dayAt(Date.now());
  const api = withFallRow(
    await apiWithJumps([{ key: OTHER_PLAYER_KEY, name: "Jussi", startMs: dayStartMs(day) ?? 0 }]),
  );
  await serveChallenge(page, api);
  await openMenu(page);
  await openChallenge(page, traits);
  await challengeTableHere(page);
  const fall = await page.evaluate(() => {
    const cell = document.querySelector(".challenge-distance");
    if (!(cell instanceof HTMLElement)) return null;
    const range = document.createRange();
    range.selectNodeContents(cell);
    const lines = new Set(Array.from(range.getClientRects()).map((box) => Math.round(box.top)));
    return {
      text: cell.textContent,
      lines: lines.size,
      overflow: cell.scrollWidth - cell.clientWidth,
      fits: cell.getBoundingClientRect().right <= (cell.parentElement?.getBoundingClientRect().right ?? 0) + 1,
    };
  });
  expect(fall?.text, "the fall beside its distance").toContain("(upadek)");
  expect(fall?.lines, "lines of a fall's distance").toBe(1);
  expect(fall?.overflow ?? 1, "width of a fall's distance past its column").toBeLessThanOrEqual(1);
  expect(fall?.fits, "the fall ends inside its row").toBe(true);
});
