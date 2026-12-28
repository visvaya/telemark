import { AxeBuilder } from "@axe-core/playwright";
import type { Locator, Page } from "@playwright/test";
import { ERROR_REPORTS_META } from "../scripts/lib/error-reports.mjs";
import { CONSENT_KEY } from "../src/storage/consent-store";
import { messages as polish } from "../src/text/locales/pl";
import { asSet } from "./support/typeset-text";
import {
  backToMenu,
  button,
  openHillList,
  openJump,
  openJumpControls,
  openMenu,
  press,
  SAVE_KEY,
  settingSwitch,
  storedSave,
  TEXT,
} from "./support/app";
import { expect, test } from "./support/fixtures";
import { boxOf, LAYOUT_SLACK_PX } from "./support/geometry";
import { PUBLISHED, standInForPublished } from "./support/published";

/** A host no name server knows, in place of Sentry's: nothing can leave the machine. */
const INGEST = "reports.invalid";
const DSN = `https://standin@${INGEST}/1`;
const FAILURE = "stand-in failure";
const { consent: asked, settings } = polish;

const bar = (page: Page): Locator => page.getByRole("region", { name: asked.label });
// The catalog marks a no-break space with "~"; the name of a group reads it as a space.
const question = (page: Page, topic: "reports" | "visits"): Locator =>
  page.getByRole("group", { name: asSet(asked[topic].question.replaceAll("~", " ")) });
const answer = (page: Page, topic: "reports" | "visits", words: string): Locator =>
  question(page, topic).getByRole("button", { name: words, exact: true });

/**
 * Stands in for the address of the error reports: writes it into the served page, as the build does, and lets the
 * page's policy allow that host where it allows Sentry's. Gives back the bodies sent there and the addresses of
 * everything asked for that has to do with reports or counting.
 */
async function standInForReports(page: Page, origin: string) {
  const sent: string[] = [];
  const asking: string[] = [];
  await page.context().route(`https://${INGEST}/**`, async (route) => {
    sent.push(route.request().postData() ?? "");
    await route.fulfill({ status: 200, headers: { "access-control-allow-origin": "*" }, body: "{}" });
  });
  page.on("request", (request) => {
    if (/reports\.invalid|sentry|cloudflareinsights/.test(request.url())) asking.push(request.url());
  });
  await page.route(
    (url) => url.origin === origin && url.pathname === "/",
    async (route) => {
      const address = route
        .request()
        .url()
        .replace(PUBLISHED, test.info().project.use.baseURL ?? "");
      const response = await route.fetch({ url: address });
      const headers = response.headers();
      const policy = headers["content-security-policy"] ?? "";
      const meta = `<meta name="${ERROR_REPORTS_META}" content="${DSN}">`;
      const html = (await response.text()).replace(new RegExp(`<meta name="${ERROR_REPORTS_META}"[^>]*>`), "");
      await route.fulfill({
        response,
        headers: {
          ...headers,
          "content-security-policy": policy.replace(/https:\/\/[\w.-]+sentry\.io/, `https://${INGEST}`),
        },
        body: html.replace("</head>", `${meta}</head>`),
      });
    },
  );
  return { sent, asking };
}

/** The published game with reports, as a player's browser gets it. */
async function published(page: Page, baseURL: string | undefined) {
  await standInForPublished(page, baseURL);
  return standInForReports(page, PUBLISHED);
}

/**
 * Makes the game's opening of a screen fail from now on, with a message that quotes a name: the error is thrown
 * through the game's own code, as a defect of it would be.
 */
async function breakOpening(page: Page, what: string): Promise<void> {
  await page.evaluate((message) => {
    history.pushState = () => {
      throw new Error(message);
    };
  }, `${FAILURE} ${what} 'Jan Kowalski'`);
}

const answeredNow = (allowed: boolean) => ({ allowed, dateIso: "2026-05-01T10:00:00.000Z", textVersion: 1 });

/** Puts answers into the storage before the page's scripts, once: a reload keeps what the page stored since. */
async function keptBefore(page: Page, entries: Record<string, string>): Promise<void> {
  await page.addInitScript((kept) => {
    for (const [key, value] of Object.entries(kept)) {
      if (localStorage.getItem(key) === null) localStorage.setItem(key, value);
    }
  }, entries);
}

/**
 * Makes every other window's change reach this one as Chromium and WebKit can bring it: the message about the save
 * first, the storage event, which carries the answers, only a second later.
 */
async function hearsOfTheSaveFirst(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const listen = globalThis.addEventListener.bind(globalThis);
    // The channel of the save, by the name the game gives it.
    const channel = new BroadcastChannel("telemark-save");
    // oxlint-disable-next-line unicorn/require-post-message-target-origin -- a BroadcastChannel has no target origin
    listen("storage", () => channel.postMessage("written"));
    Reflect.set(globalThis, "addEventListener", (type: string, listener: EventListener) => {
      listen(type, type === "storage" ? (event) => setTimeout(() => listener(event), 1000) : listener);
    });
  });
}

/** The event of a report's body: an envelope of a header, an item's header and the item, a line each. */
const eventOf = (body: string): unknown => JSON.parse(body.split("\n")[2] ?? "null");

const keysOf = (value: unknown): string[] => (typeof value === "object" && value !== null ? Object.keys(value) : []);

/** A short time in which a report, had one been due, would have been sent. */
// oxlint-disable-next-line playwright/no-wait-for-timeout -- the point is that nothing is sent in this time
const settle = (page: Page) => page.waitForTimeout(500);

test.describe("the questions about data", () => {
  // The others are what the engines say of the failures that tests cause inside the game's own code.
  test.use({ serviceWorkers: "block", expectedProblems: new RegExp(`${FAILURE}|matches|is not a constructor`) });

  test("nothing is asked for or sent before an answer", async ({ page, baseURL, traits }) => {
    const { sent, asking } = await published(page, baseURL);
    await openMenu(page, `${PUBLISHED}/`);
    await expect(question(page, "reports")).toBeVisible();
    await expect(question(page, "visits")).toBeVisible();
    await expect(page.locator(":focus")).toHaveCount(0);

    await breakOpening(page, "before");
    await press(button(page, TEXT.settings), traits);
    await settle(page);
    expect(asking).toEqual([]);
    expect(sent).toEqual([]);
  });

  test("a yes sends one report of an error, with only what a report may hold", async ({ page, baseURL, traits }) => {
    const { sent, asking } = await published(page, baseURL);
    await openMenu(page, `${PUBLISHED}/?player=Jan+Kowalski`);
    await press(answer(page, "reports", asked.yes), traits);
    await expect(question(page, "reports")).toHaveCount(0);

    await breakOpening(page, "once");
    await press(button(page, TEXT.settings), traits);
    await expect.poll(() => sent.length).toBe(1);
    await press(button(page, TEXT.settings), traits);
    await settle(page);
    expect(sent).toHaveLength(1);

    const event = eventOf(sent[0] ?? "");
    expect(keysOf(event).toSorted()).toEqual(
      ["event_id", "exception", "level", "platform", "release", "request", "sdk", "tags", "timestamp"].toSorted(),
    );
    expect(event).toMatchObject({
      tags: { screen: "menu" },
      request: { headers: { "User-Agent": "Mozilla/5.0 (a player)" } },
      exception: { values: [{ type: "Error", value: `${FAILURE} once '…'` }] },
      sdk: { settings: { infer_ip: "never" } },
    });
    expect(sent[0]).not.toMatch(/Kowalski|player=|breadcrumb|cookie/i);
    // Visits have a question of their own, not answered.
    expect(asking.filter((url) => url.includes("cloudflare"))).toEqual([]);
  });

  test("a no sends nothing, then or later, and is not asked again", async ({ page, baseURL, traits }) => {
    const { sent, asking } = await published(page, baseURL);
    await openMenu(page, `${PUBLISHED}/`);
    await press(answer(page, "reports", asked.no), traits);
    await press(answer(page, "visits", asked.no), traits);
    await expect(bar(page)).toHaveCount(0);

    await breakOpening(page, "refused");
    await press(button(page, TEXT.settings), traits);
    await page.reload();
    await expect(page.getByRole("heading", { name: TEXT.menuHeading })).toBeVisible();
    await expect(bar(page)).toHaveCount(0);
    await settle(page);
    expect(asking).toEqual([]);
    expect(sent).toEqual([]);
  });

  test("a yes taken back in the settings stops the reports at once", async ({ page, baseURL, traits }) => {
    const { sent } = await published(page, baseURL);
    await openMenu(page, `${PUBLISHED}/`);
    await press(answer(page, "reports", asked.yes), traits);
    await press(button(page, TEXT.settings), traits);
    const reports = settingSwitch(page, "Wysyłaj raporty o błędach");
    await expect(reports).toBeChecked();
    await press(reports, traits);
    await expect(reports).not.toBeChecked();

    await breakOpening(page, "withdrawn");
    await backToMenu(page, traits);
    await press(button(page, TEXT.more), traits);
    await settle(page);
    expect(sent).toEqual([]);
  });

  test("visits are counted from the load after a yes", async ({ page, baseURL, traits }) => {
    await published(page, baseURL);
    await openMenu(page, `${PUBLISHED}/`);
    await press(answer(page, "visits", asked.yes), traits);
    await expect(question(page, "visits")).toHaveCount(0);
    await expect(page.locator("script[data-cf-beacon]")).toHaveCount(0);

    await page.reload();
    await expect(page.locator("script[data-cf-beacon]")).toHaveCount(1);
  });

  test("a choice kept by an earlier release is no yes, and its refusal stays", async ({ page, baseURL, traits }) => {
    await page.addInitScript((key) => {
      const save = { schemaVersion: 2, records: {}, settings: { countVisits: false } };
      if (localStorage.getItem(key) === null) localStorage.setItem(key, JSON.stringify(save));
    }, SAVE_KEY);
    const { asking } = await published(page, baseURL);
    await openMenu(page, `${PUBLISHED}/`);
    await expect(question(page, "reports")).toBeVisible();
    await expect(question(page, "visits")).toHaveCount(0);
    await press(button(page, TEXT.settings), traits);
    const visits = settingSwitch(page, settings.labels.visits);
    await expect(visits).not.toBeChecked();
    expect(asking).toEqual([]);

    // A yes given now is written where earlier releases look for it, too.
    await press(visits, traits);
    await expect.poll(() => storedSave(page)).toMatchObject({ settings: { countVisits: true } });
    await page.reload();
    await expect(page.locator("script[data-cf-beacon]")).toHaveCount(1);
  });

  test("a refusal made in an earlier release wins over a yes, and is not written back", async ({ page, baseURL }) => {
    const save = JSON.stringify({ schemaVersion: 2, records: {}, settings: { countVisits: false } });
    await keptBefore(page, { [CONSENT_KEY]: JSON.stringify({ visits: answeredNow(true) }), [SAVE_KEY]: save });
    const { asking } = await published(page, baseURL);
    await openMenu(page, `${PUBLISHED}/`);
    await settle(page);
    expect(asking).toEqual([]);
    expect(await storedSave(page)).toMatchObject({ settings: { countVisits: false } });
  });

  for (const [kind, kept] of [
    ["a refusal the save holds", {}],
    ["an answered no", { [CONSENT_KEY]: JSON.stringify({ visits: answeredNow(false) }) }],
  ] as const) {
    test(`a yes in one window is not turned back by another that had ${kind}`, async ({
      page,
      context,
      baseURL,
      traits,
    }) => {
      const save = JSON.stringify({ schemaVersion: 2, records: {}, settings: { countVisits: false } });
      await keptBefore(page, { ...kept, [SAVE_KEY]: save });
      await published(page, baseURL);
      await openMenu(page, `${PUBLISHED}/`);
      const other = await context.newPage();
      await hearsOfTheSaveFirst(other);
      await published(other, baseURL);
      await openMenu(other, `${PUBLISHED}/`);

      await press(button(page, TEXT.settings), traits);
      await press(settingSwitch(page, settings.labels.visits), traits);
      await expect.poll(() => storedSave(page)).toMatchObject({ settings: { countVisits: true } });
      // Past the late storage event, in the window that hears late: it must have written nothing.
      await other.waitForTimeout(2000);
      expect(await storedSave(page)).toMatchObject({ settings: { countVisits: true } });
    });
  }

  test.describe("screens that fail in the middle of a jump", () => {
    // What the engines say of the null the game then works on, and of the pressed button, which goes with the screens.
    test.use({ expectedProblems: /properties of null|is null|null is not an object|focus lost/ });

    test("bring the question up", async ({ page, baseURL, traits }) => {
      await published(page, baseURL);
      await openMenu(page, `${PUBLISHED}/`);
      await openHillList(page, traits);
      await openJump(page, traits);
      await openJumpControls(page, traits);
      // The list of hills draws its flags as SVG: with none to be had, the game's own code fails as the list opens.
      await page.evaluate(() => {
        Reflect.set(document, "createElementNS", () => null);
      });
      await press(button(page, polish.jumpScreen.changeHill), traits);

      await expect(question(page, "reports")).toBeVisible();
      await expect(page.locator("canvas")).toHaveCount(0);
    });
  });

  test("an error during a jump asks only once the jump is left", async ({ page, baseURL, traits }) => {
    await published(page, baseURL);
    await openMenu(page, `${PUBLISHED}/`);
    await openHillList(page, traits);
    await openJump(page, traits);
    await page.evaluate((message) => {
      globalThis.dispatchEvent(new ErrorEvent("error", { error: new Error(message) }));
    }, `${FAILURE} in a jump`);
    await settle(page);
    // Not under the picture either, where the keyboard would still reach its buttons.
    await expect(page.locator(".consent-bar")).toHaveCount(0);

    await openJumpControls(page, traits);
    await press(button(page, polish.jumpScreen.exit), traits);
    await press(answer(page, "reports", asked.no), traits);
    await press(answer(page, "visits", asked.no), traits);
    // The jump did not pass for failed screens: the answered frame goes.
    await expect(bar(page)).toHaveCount(0);
  });

  test("an error while the screens' modules are read is reported where the player had agreed", async ({
    page,
    baseURL,
  }) => {
    await keptBefore(page, { [CONSENT_KEY]: JSON.stringify({ reports: answeredNow(true) }) });
    const { sent } = await published(page, baseURL);
    // A module of the screens makes a TextEncoder as it is evaluated: the first one asked for is missing.
    await page.addInitScript(() => {
      const real = globalThis.TextEncoder;
      let read = false;
      Object.defineProperty(globalThis, "TextEncoder", {
        configurable: true,
        get: () => {
          const found = read ? real : undefined;
          read = true;
          return found;
        },
      });
    });
    await page.goto(`${PUBLISHED}/`);

    await expect.poll(() => sent.length).toBe(1);
    expect(eventOf(sent[0] ?? "")).toMatchObject({ exception: { values: [{ type: "TypeError" }] } });
  });

  // As no release writes them, so that any write would show.
  for (const [kind, save] of [
    ["a refusal", JSON.stringify({ schemaVersion: 2, records: {}, settings: { countVisits: false } }, null, 1)],
    ["broken text", "{"],
    ["a newer save", JSON.stringify({ schemaVersion: 99, records: {}, settings: {} })],
  ] as const) {
    test(`opening the game leaves ${kind} in the save as it was, after a no to visits`, async ({ page }) => {
      await keptBefore(page, { [CONSENT_KEY]: JSON.stringify({ visits: answeredNow(false) }), [SAVE_KEY]: save });
      // Blocked, it would answer the game with a registration that gives nothing.
      await page.addInitScript(() => Reflect.deleteProperty(Navigator.prototype, "serviceWorker"));
      await openMenu(page);
      await settle(page);
      expect(await page.evaluate((key) => localStorage.getItem(key), SAVE_KEY)).toBe(save);
    });
  }

  test("an error at the start brings the question up, though the screens failed", async ({ page, baseURL, traits }) => {
    const { sent } = await published(page, baseURL);
    // The game's own code fails on what it gets. An error thrown by a script of the test would reach WebKit's
    // listeners as "Script error." with nothing in it.
    await page.addInitScript(() => {
      Reflect.set(globalThis, "matchMedia", () => null);
    });
    await page.goto(`${PUBLISHED}/`);

    await expect(question(page, "reports")).toBeVisible();
    await expect(page.getByRole("heading", { name: TEXT.menuHeading })).toHaveCount(0);
    await press(answer(page, "reports", asked.yes), traits);
    await expect.poll(() => sent.length).toBe(1);
    expect(eventOf(sent[0] ?? "")).toMatchObject({ exception: { values: [{ type: "TypeError" }] } });
    // The other question stays; after it the text does, as nothing else is left on the page.
    await press(answer(page, "visits", asked.no), traits);
    await expect(question(page, "visits")).toHaveCount(0);
    await expect(bar(page).locator("summary")).toBeFocused();
  });

  test("the question is answered by keyboard, and the focus goes on", async ({ page, baseURL, traits }) => {
    test.skip(!traits.desktop, "keyboard");
    await published(page, baseURL);
    await openMenu(page, `${PUBLISHED}/`);
    await answer(page, "reports", asked.no).focus();
    await page.keyboard.press("Enter");
    await expect(answer(page, "visits", asked.yes)).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(answer(page, "visits", asked.no)).toBeFocused();
    await page.keyboard.press("Space");
    await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
    await expect(bar(page)).toHaveCount(0);
  });

  test("the menu with the question passes an axe WCAG 2.2 AA scan, its text open too", async ({ page, baseURL }) => {
    await published(page, baseURL);
    await openMenu(page, `${PUBLISHED}/`);
    await bar(page).locator("summary").click();
    await expect(bar(page)).toContainText("visvaya@disroot.org");
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(results.violations).toEqual([]);
  });

  test("the questions come and go without moving the rows of the menu", async ({ page, baseURL, traits }) => {
    await published(page, baseURL);
    await openMenu(page, `${PUBLISHED}/`);
    await expect(question(page, "reports")).toBeVisible();
    const rows = () => page.locator(".menu .menu-row");
    const before = await Promise.all([0, 1, 5].map(async (at) => boxOf(rows().nth(at))));
    await press(answer(page, "reports", asked.no), traits);
    await press(answer(page, "visits", asked.no), traits);
    await expect(bar(page)).toHaveCount(0);
    const after = await Promise.all([0, 1, 5].map(async (at) => boxOf(rows().nth(at))));
    for (const [at, first] of before.entries()) {
      expect(after[at], `row ${at} still there`).toBeDefined();
      const second = after[at] ?? first;
      expect(Math.abs(first.y - second.y), `row ${at} moved`).toBeLessThanOrEqual(LAYOUT_SLACK_PX);
      expect(Math.abs(first.height - second.height), `row ${at} changed height`).toBeLessThanOrEqual(LAYOUT_SLACK_PX);
    }
  });

  test("the question and the whole text fit a screen 320 px wide", async ({ page, baseURL }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await published(page, baseURL);
    await openMenu(page, `${PUBLISHED}/`);
    await bar(page).locator("summary").click();
    const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(await overflow()).toBeLessThanOrEqual(0);
    const heights = await bar(page)
      .getByRole("button")
      .evaluateAll((buttons) => buttons.map((target) => target.getBoundingClientRect().height));
    expect(heights).toHaveLength(4);
    expect(Math.min(...heights)).toBeGreaterThanOrEqual(44);
  });

  test.describe("away from the published address", () => {
    // The game's own worker, not blocked: nothing here needs the stand-in for the published host.
    test.use({ serviceWorkers: "allow" });

    test("an address that is not the published one never asks nor sends", async ({ page, baseURL, traits }) => {
      await page.addInitScript((key) => {
        const yes = { allowed: true, dateIso: "2026-05-01T10:00:00.000Z", textVersion: 1 };
        localStorage.setItem(key, JSON.stringify({ reports: yes, visits: yes }));
      }, CONSENT_KEY);
      const { sent, asking } = await standInForReports(page, new URL(baseURL ?? "").origin);
      await openMenu(page);
      await expect(bar(page)).toHaveCount(0);
      await breakOpening(page, "elsewhere");
      await press(button(page, TEXT.settings), traits);
      await settle(page);
      expect(asking).toEqual([]);
      expect(sent).toEqual([]);
    });
  });
});
