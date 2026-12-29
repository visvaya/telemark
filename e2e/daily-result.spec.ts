import type { Page } from "@playwright/test";
import { DAY_MS, dayAt } from "../src/challenge/challenge-day";
import { CHALLENGE_KEY } from "../src/storage/save-store";
import { button, jumpCanvas, openMenu, press, storedSave } from "./support/app";
import { attemptsLeft, goOn, keepAJump, startAttempt } from "./support/challenge-jump";
import { hold, refuse, serveChallenge, tablesAsked } from "./support/challenge-server";
import { nameField, openChallenge, said, startButton } from "./support/challenge-screen";
import { expect, test } from "./support/fixtures";
import { playJump } from "./support/jump";

const BACK_TO_CHALLENGE = "Wróć do wyzwania dnia";

test.use({ serviceWorkers: "block" });
test.beforeEach(({ page }) => page.addInitScript(() => Reflect.deleteProperty(Navigator.prototype, "serviceWorker")));

/** The key the device keeps for the daily challenge. */
async function playerKey(page: Page): Promise<string> {
  const stored = await storedSave(page, CHALLENGE_KEY);
  const key: unknown = typeof stored === "object" && stored !== null ? Reflect.get(stored, "key") : null;
  if (typeof key !== "string") throw new TypeError("The save has no player key");
  return key;
}

test("the replay and the table of the result lead back to it", async ({ page, traits }) => {
  await serveChallenge(page);
  await openMenu(page);
  await openChallenge(page, traits);
  await nameField(page).fill("Ala");
  await startAttempt(page, traits);
  await playJump(page, traits);
  await goOn(page, traits);
  await expect(said(page, "Miejsce w tabeli: 1.")).toBeVisible();
  await expect(page.locator(".challenge-best-distance")).toBeVisible();
  await press(button(page, "Powtórka"), traits);
  await expect(jumpCanvas(page)).toBeVisible();
  await press(page.locator(".replay-controls").getByRole("button", { name: BACK_TO_CHALLENGE }), traits);
  await expect(page.locator(".challenge-best-distance")).toBeVisible();
  await expect(page.locator(".challenge-attempts")).toBeVisible();
  await expect(button(page, "Kopiuj wynik")).toBeVisible();
  await press(button(page, "Tabela dnia"), traits);
  await press(button(page, "Wstecz"), traits);
  await expect(page.locator(".challenge-best-distance")).toBeVisible();
  await expect(page.locator(".challenge-attempts")).toBeVisible();
  await expect(button(page, "Kopiuj wynik")).toBeVisible();
});

test.describe("without the server", () => {
  test.use({ expectedProblems: /ERR_INTERNET_DISCONNECTED|status of 410/ });

  test("the note after copying stands in a status region and the next action clears it", async ({ page, traits }) => {
    await page.addInitScript(() => {
      Object.defineProperty(Navigator.prototype, "clipboard", {
        configurable: true,
        get: () => ({ writeText: () => Promise.resolve() }),
      });
    });
    const net = await keepAJump(page, traits);
    const note = page.locator(".challenge-result-actions p[role=status]");
    await expect(note).toHaveText("");
    await press(button(page, "Kopiuj wynik"), traits);
    await expect(note).toHaveText("Wynik jest skopiowany.");
    const release = await hold(page, "jump");
    await press(button(page, "Wyślij ponownie"), traits);
    await expect(note).toHaveText("");
    release();
    await expect(said(page, "Miejsce w tabeli: 1.")).toBeVisible();
    expect(net.posts.filter((post) => post.action === "jump")).not.toHaveLength(0);
  });

  test("of the kept jump on the result, the focus goes to the status line that says so", async ({ page, traits }) => {
    await keepAJump(page, traits);
    await refuse(page, "jump", "expired");
    await press(button(page, "Wyślij ponownie"), traits);
    const status = said(page, "Skoku nie dało się zapisać: od startu próby minęło ponad 15 minut.");
    await expect(status).toBeVisible();
    await expect(status).toBeFocused();
  });

  test("on a computer the actions under the attempts start at the content edge", async ({ page, traits, viewport }) => {
    test.skip((viewport?.width ?? 0) < 768, "the computer lays the actions in lines");
    await keepAJump(page, traits);
    const layout = await page.evaluate(() => {
      const screen = document.querySelector(".screen.challenge-screen");
      if (!(screen instanceof HTMLElement)) return null;
      const style = getComputedStyle(screen);
      const contentLeft = screen.getBoundingClientRect().left + Number(style.paddingLeft.replace("px", ""));
      const outset = Number(style.getPropertyValue("--row-outset").replace("px", ""));
      const actions = Array.from(document.querySelectorAll(".challenge-result-actions > .row"));
      // A line ends where the next action starts below it; the actions of one line may differ in height.
      const firsts = actions.filter((action, i) => {
        const before = actions[i - 1];
        return before === undefined || action.getBoundingClientRect().top >= before.getBoundingClientRect().bottom;
      });
      return firsts.map((action) => {
        const range = document.createRange();
        range.selectNodeContents(action);
        return {
          boxLeft: action.getBoundingClientRect().left,
          textLeft: range.getBoundingClientRect().left,
          expectedBox: contentLeft - outset,
          contentLeft,
        };
      });
    });
    expect(layout?.length ?? 0).toBeGreaterThan(0);
    for (const line of layout ?? []) {
      expect(
        Math.abs(line.boxLeft - line.expectedBox),
        "the cursor frame stands outside the content",
      ).toBeLessThanOrEqual(1);
      expect(
        Math.abs(line.textLeft - line.contentLeft),
        "the action's text starts at the content edge",
      ).toBeLessThanOrEqual(1);
    }
  });
});

test.describe("when the server refuses", () => {
  test.use({ expectedProblems: /status of (404|409|500|503)/ });

  test("a start from the result with no attempt left asks the table again and stops offering one", async ({
    page,
    traits,
  }) => {
    const { api } = await serveChallenge(page);
    await openMenu(page);
    await openChallenge(page, traits);
    await nameField(page).fill("Ala");
    await startAttempt(page, traits);
    await playJump(page, traits);
    await goOn(page, traits);
    await expect(attemptsLeft(page, 2)).toBeVisible();
    const key = await playerKey(page);
    // Used up meanwhile, as from another tab.
    const day = dayAt(Date.now());
    api.state.nowMs = Date.now();
    for (const n of [2, 3]) {
      const attempt = `00000000-0000-4000-8000-00000000001${n}`;
      await api.start(key, day, attempt);
      await api.post("use", key, { day, attempt });
    }
    const asked = tablesAsked(page);
    await press(startButton(page), traits);
    await expect(button(page, /^Skacz/)).toHaveCount(0);
    await expect(page.getByText(/dzisiejsze próby są już wykorzystane/)).toBeVisible();
    await expect(page.locator(".challenge-result-actions .main-action")).toHaveText("Tabela dnia");
    expect(asked).toContain("/api/challenge/today");
  });

  test("a start from the result after the day changed asks the table again and shows the new day", async ({
    page,
    traits,
  }) => {
    const { net } = await serveChallenge(page);
    await openMenu(page);
    await openChallenge(page, traits);
    await nameField(page).fill("Ala");
    await startAttempt(page, traits);
    await playJump(page, traits);
    await goOn(page, traits);
    await expect(attemptsLeft(page, 2)).toBeVisible();
    const asked = tablesAsked(page);
    net.aheadMs = DAY_MS;
    await press(startButton(page), traits);
    await expect(said(page, "Tamten dzień się skończył: poniżej jest nowa skocznia.")).toBeVisible();
    await expect(startButton(page)).toBeVisible();
    expect(asked).toContain("/api/challenge/today");
  });
});
