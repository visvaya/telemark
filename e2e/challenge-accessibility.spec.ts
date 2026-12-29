import { dayAt, dayStartMs } from "../src/challenge/challenge-day";
import { playerKeyFrom } from "../src/challenge/challenge-client";
import { button, openMenu, press } from "./support/app";
import { startAttempt, goOn } from "./support/challenge-jump";
import { heading, nameField, openChallenge, openChallengeCalendar, rows, said } from "./support/challenge-screen";
import { apiWithJumps, apiWithYesterdaysJump, serveChallenge } from "./support/challenge-server";
import { expect, test } from "./support/fixtures";
import { playJump } from "./support/jump";

// The server here is the page's router, which a service worker would answer past: blocked, and hidden from the page,
// which otherwise meets a registration that gives nothing.
test.use({ serviceWorkers: "block" });
test.beforeEach(({ page }) => page.addInitScript(() => Reflect.deleteProperty(Navigator.prototype, "serviceWorker")));

test("the calendar names weekdays in full and marks today apart from the chosen day", async ({ page, traits }) => {
  await serveChallenge(page, await apiWithYesterdaysJump());
  await openMenu(page);
  await openChallengeCalendar(page, traits);
  const weekday = page.locator(".challenge-calendar-table thead th").first();
  await expect(weekday).toHaveAccessibleName("poniedziałek");
  await expect(weekday.locator('[aria-hidden="true"]')).toHaveText("P");
  await press(button(page, "Poprzedni"), traits);
  await expect(rows(page)).toContainText("Jussi");
  const marks = await page.evaluate(() => {
    const read = (selector: string) => {
      const element = document.querySelector(selector);
      if (element === null) return null;
      const style = getComputedStyle(element);
      return {
        topWidth: style.borderTopWidth,
        topColor: style.borderTopColor,
        bottomWidth: style.borderBottomWidth,
        bottomColor: style.borderBottomColor,
      };
    };
    return { today: read(".calendar-day[aria-current='date']"), chosen: read(".calendar-day-chosen") };
  });
  expect(marks.chosen?.topWidth).toBe("3px");
  expect(marks.chosen?.topColor).toBe(marks.chosen?.bottomColor);
  expect(marks.today?.topWidth).toBe("0px");
  expect(marks.today?.bottomWidth).toBe("3px");
  expect(marks.today?.bottomColor).not.toBe("rgba(0, 0, 0, 0)");
});

test("with forced colours the calendar still marks today apart from the chosen day", async ({
  page,
  traits,
  browserName,
}) => {
  test.skip(browserName === "webkit", "forced colours are imitated in WebKit by a style element the policy refuses");
  await page.emulateMedia({ forcedColors: "active" });
  await serveChallenge(page, await apiWithYesterdaysJump());
  await openMenu(page);
  const forced = await page.evaluate(() => matchMedia("(forced-colors: active)").matches);
  test.skip(!forced, "this engine does not emulate forced colours");
  await openChallengeCalendar(page, traits);
  await press(button(page, "Poprzedni"), traits);
  await expect(rows(page)).toContainText("Jussi");
  const marks = () =>
    page.evaluate(() => {
      const read = (selector: string) => {
        const element = document.querySelector(selector);
        if (element === null) return null;
        const style = getComputedStyle(element);
        return {
          topWidth: style.borderTopWidth,
          topColor: style.borderTopColor,
          bottomColor: style.borderBottomColor,
        };
      };
      return { today: read(".calendar-day[aria-current='date']"), chosen: read(".calendar-day-chosen") };
    });
  await expect.poll(async () => (await marks()).chosen?.topWidth).toBe("3px");
  const colours = await marks();
  expect(colours.chosen?.topColor).toBe(colours.chosen?.bottomColor);
  expect(colours.today?.topColor).not.toBe(colours.today?.bottomColor);
});

test("the table buttons move the focus to the player's row and to the heading", async ({ page, traits }) => {
  const dayMs = dayStartMs(dayAt(Date.now())) ?? 0;
  const others = Array.from({ length: 9 }, (_, index) => ({
    key: playerKeyFrom(new Uint8Array(32).fill(index + 1)),
    name: `Gracz ${index + 1}`,
    startMs: dayMs + (index + 1) * 60_000,
  }));
  await serveChallenge(page, await apiWithJumps(others));
  await openMenu(page);
  await openChallenge(page, traits);
  await nameField(page).fill("Ala");
  await startAttempt(page, traits);
  await playJump(page, traits);
  await goOn(page, traits);
  await expect(said(page, /^Miejsce w tabeli: /)).toBeVisible();
  await press(button(page, "Tabela dnia"), traits);
  const own = page.locator("tr.challenge-own-row");
  await expect(own).toContainText("Ala");
  await press(button(page, "Moje miejsce"), traits);
  await expect(own).toBeFocused();
  await expect(own).toHaveAttribute("tabindex", "-1");
  await press(button(page, "Od początku"), traits);
  await expect(heading(page)).toBeFocused();
});
