import type { Locator, Page } from "@playwright/test";
import { CPU_LEVEL_SETTINGS } from "../src/game/competition";
import {
  backToMenu,
  builtInHill,
  button,
  keepRecord,
  leaveJumpForHills,
  onEachMenuScreen,
  openCompetitionSetup,
  openHillList,
  openJump,
  openJumpFromStart,
  openMenu,
  openReplays,
  press,
  storedSave,
  TEXT,
} from "./support/app";
import { messages as UI_TEXT } from "../src/text/locales/pl";
import { openTeamEditor, openTeamSetup } from "./support/competition";
import { playCleanJump } from "./support/jump";
import { expect, test } from "./support/fixtures";

// The menu screens share one left edge and one look of a hill's row: headings, choices and notes start where the
// section labels start, and the K point and a record read alike on every list of hills.

const EDGE_SLACK_PX = 1;

/** Where the first line of an element's text starts, or the box or flag that leads it. */
const inkLeft = (locator: Locator): Promise<number> =>
  locator.evaluate((element) => {
    const lead = element.querySelector("input[type='checkbox'], .flag-icon");
    if (lead !== null) return lead.getBoundingClientRect().left;
    const range = document.createRange();
    range.selectNodeContents(element);
    return range.getClientRects()[0]?.left ?? Number.NaN;
  });

const colourOf = (locator: Locator): Promise<string> => locator.evaluate((element) => getComputedStyle(element).color);
/** The colour of a record in the training list: the grey of a second line on a phone, the white of a value on a computer. */
const trainingRecordColour = async (page: Page): Promise<string> =>
  (await page.locator(".training-hill-phone").count()) > 0 ? "rgb(180, 186, 203)" : "rgb(232, 232, 240)";

test("choices and lists start at the edge of the label above them", async ({ page, traits }) => {
  await openMenu(page);
  const menuLabel = page.getByRole("heading", { name: TEXT.menuHeading });
  expect(Math.abs((await inkLeft(button(page, TEXT.challenge))) - (await inkLeft(menuLabel)))).toBeLessThanOrEqual(
    EDGE_SLACK_PX,
  );
  await openHillList(page, traits);
  const ownLabel = page.locator(".training-screen .training-subtitle");
  expect(Math.abs((await inkLeft(builtInHill(page))) - (await inkLeft(ownLabel)))).toBeLessThanOrEqual(EDGE_SLACK_PX);

  await openMenu(page);
  await openCompetitionSetup(page, traits);
  const lead = page.locator(".contest-setup-subtitle");
  const firstBox = page.locator(".contest-hill-group .settings-check").first();
  expect(Math.abs((await inkLeft(firstBox)) - (await inkLeft(lead)))).toBeLessThanOrEqual(EDGE_SLACK_PX);
});

test("the buttons under a team start at the edge of its name on a tablet", async ({ page, traits }) => {
  await page.setViewportSize({ width: 820, height: 1180 });
  await openMenu(page);
  await openTeamSetup(page, traits);
  await openTeamEditor(page, traits, "Finlandia");
  const label = await inkLeft(page.getByText("Nazwa drużyny", { exact: true }));
  expect(Math.abs((await inkLeft(button(page, "Gotowe"))) - label)).toBeLessThanOrEqual(EDGE_SLACK_PX);
});

test("the mark of the next jumper is no larger than the name on a tablet", async ({ page, traits }) => {
  await page.setViewportSize({ width: 820, height: 1180 });
  await openMenu(page);
  await openCompetitionSetup(page, traits);
  await press(button(page, TEXT.contestStart), traits);
  await expect(page.locator(".contest-row .contest-mark")).toBeVisible();
  const sizesOf = (selector: string) =>
    page
      .locator(selector)
      .evaluateAll((elements) =>
        elements.map((element) => Number(getComputedStyle(element).fontSize.replace("px", ""))),
      );
  const marks = await sizesOf(".contest-row .contest-mark");
  expect(marks).toHaveLength(1);
  expect(Math.max(...marks)).toBeLessThanOrEqual(Math.min(...(await sizesOf(".contest-row .contest-name-text"))));
});

test("on a computer the two columns of the menu each start at one edge", async ({ page, viewport }) => {
  test.skip((viewport?.width ?? 0) < 768, "the menu has two columns on a computer only");
  await openMenu(page);
  expect(
    Math.abs((await inkLeft(button(page, TEXT.settings))) - (await inkLeft(button(page, TEXT.outfit)))),
  ).toBeLessThanOrEqual(EDGE_SLACK_PX);
});

test("the K point and a record read alike in training, in the competition setup and in the jump menu", async ({
  page,
  traits,
}) => {
  await openMenu(page);
  await openCompetitionSetup(page, traits);
  // A change writes the save; the record goes into it after that.
  await press(button(page, "Zaznacz wszystkie"), traits);
  await expect.poll(() => storedSave(page)).not.toBeNull();
  await keepRecord(page);

  await openMenu(page);
  await openHillList(page, traits);
  const value = await colourOf(page.locator(".training-hill-k").first());
  expect(value, "the K point reads as a value").toBe("rgb(232, 232, 240)");
  await expect(page.locator(".training-hill-record").first()).toHaveCSS("color", await trainingRecordColour(page));

  await openMenu(page);
  await openCompetitionSetup(page, traits);
  await expect(page.locator(".contest-hill-group .hill-item-k").first()).toHaveCSS("color", value);
  await expect(page.locator(".contest-hill-group .hill-item-record").first()).toHaveCSS("color", value);

  await openMenu(page);
  await openHillList(page, traits);
  await openJump(page, traits);
  await leaveJumpForHills(page, traits);
  const jumpMenu = page.locator(".menu-hills");
  await expect(jumpMenu.locator(".training-hill-k").first()).toHaveCSS("color", value);
  await expect(jumpMenu.locator(".training-hill-record").first()).toHaveCSS("color", await trainingRecordColour(page));
});

// WebKit up to 18 lets the text of a list stick out of its box and widen the page: the menu then scrolled sideways on
// an iPhone, by the name of the language behind the flag. The engines of these tests no longer do, so the style is read.
test("every list to choose from cuts off a text longer than itself", async ({ page, traits }) => {
  const lists: string[] = [];
  const sticking: string[] = [];
  await onEachMenuScreen(page, traits, async (screen) => {
    const found = await page
      .locator("select")
      .evaluateAll((all) => all.map((list) => getComputedStyle(list).overflowX));
    if (found.length > 0) lists.push(screen);
    if (found.includes("visible")) sticking.push(screen);
  });
  expect(lists).toEqual(expect.arrayContaining(["menu", "settings", "competition setup"]));
  expect(sticking).toEqual([]);
});

test("every menu screen sets its title off with a rule, and the link to the original reads as its line", async ({
  page,
  traits,
}) => {
  await onEachMenuScreen(page, traits, async (screen) => {
    const titles = page.locator(".screen-title");
    const count = await titles.count();
    for (let index = 0; index < count; index += 1) {
      await expect(
        titles.nth(index).locator("xpath=(self::*[not(parent::header)] | parent::header)/following-sibling::*[1]"),
        `rule under "${screen}"`,
      ).toHaveClass("rule");
    }
  });
  await openMenu(page);
  const line = page.locator(".menu-homage");
  const color = await line.evaluate((element) => getComputedStyle(element).color);
  await expect(line.getByRole("link", { name: UI_TEXT.menu.homage.original })).toHaveCSS("color", color);
});

// The frame of every menu screen: one content edge on either side at 390 x 844 and 1280 x 800, a frame and a bottom
// bar that stand still while the content scrolls, one cursor frame on the screen, and the colours of the parts.
const FRAME_SIZES = [
  { name: "phone", width: 390, height: 844, edge: 27 },
  { name: "computer", width: 1280, height: 800, edge: 56 },
] as const;

for (const size of FRAME_SIZES) {
  test(`every menu screen stands in the frame at ${size.width} x ${size.height}`, async ({ page, traits }) => {
    await page.setViewportSize({ width: size.width, height: size.height });
    await onEachMenuScreen(page, traits, async (screen) => {
      const layout = await page.evaluate(() => {
        const frame = document.querySelector(".screen-frame");
        const main = document.querySelector(".screen-frame > .screen");
        const rule = main?.querySelector(".rule");
        const bar = document.querySelector(".screen-frame > .screen-bar");
        if (!(frame instanceof HTMLElement) || !(main instanceof HTMLElement) || !(bar instanceof HTMLElement)) {
          return { missing: true };
        }
        const mainStyle = getComputedStyle(main);
        const px = (value: string): number => Number(value.replace("px", ""));
        const mainBox = main.getBoundingClientRect();
        const ruleBox = rule?.getBoundingClientRect();
        const frameStyle = getComputedStyle(frame);
        const barStyle = getComputedStyle(bar);
        const title = main.querySelector(".screen-title, .title");
        return {
          missing: false,
          left: mainBox.left + px(mainStyle.paddingLeft),
          right: mainBox.right - px(mainStyle.paddingRight),
          ruleLeft: ruleBox?.left ?? Number.NaN,
          ruleRight: ruleBox?.right ?? Number.NaN,
          width: window.innerWidth,
          frameBorder: frameStyle.borderTopColor,
          frameBorderWidth: frameStyle.borderTopWidth,
          backdrop: frameStyle.backgroundImage,
          backdropSize: frameStyle.backgroundSize,
          backdropRendering: frameStyle.imageRendering,
          barBorder: barStyle.borderTopColor,
          barBorderWidth: barStyle.borderTopWidth,
          barBackground: barStyle.backgroundColor,
          barHeight: bar.getBoundingClientRect().height,
          titleColor: title === null ? null : getComputedStyle(title).color,
          cursor: Array.from(document.querySelectorAll(".screen-frame *")).filter((element) => {
            const style = getComputedStyle(element);
            const box = element.getBoundingClientRect();
            return (
              box.width > 1 &&
              box.height > 1 &&
              style.visibility !== "hidden" &&
              style.borderTopStyle !== "none" &&
              style.borderTopWidth !== "0px" &&
              style.borderTopColor === "rgb(180, 228, 244)"
            );
          }).length,
        };
      });
      expect(layout.missing, `${screen} has a frame, a main and a bottom bar`).toBe(false);
      const where = `${screen} at ${size.name}`;
      expect(layout.left, `left content edge of ${where}`).toBeCloseTo(size.edge, 1);
      expect(layout.right, `right content edge of ${where}`).toBeCloseTo(size.width - size.edge, 1);
      expect(layout.ruleLeft, `left edge of the rule of ${where}`).toBeCloseTo(size.edge, 1);
      expect(layout.ruleRight, `right edge of the rule of ${where}`).toBeCloseTo(size.width - size.edge, 1);
      expect(layout.cursor, `cursor frames of ${where}`).toBe(1);
      const line = size.width === 390 ? "3px" : "4px";
      expect(layout.frameBorder, `frame colour on ${where}`).toBe("rgb(230, 230, 62)");
      expect(layout.frameBorderWidth, `frame line on ${where}`).toBe(line);
      expect(layout.backdrop, `backdrop on ${where}`).toContain("data:image/png");
      expect(layout.backdropSize, `backdrop size on ${where}`).toBe("cover");
      expect(layout.backdropRendering, `backdrop rendering on ${where}`).toBe("pixelated");
      expect(layout.barBorder, `bottom bar line on ${where}`).toBe("rgb(134, 134, 146)");
      expect(layout.barBorderWidth, `bottom bar line width on ${where}`).toBe(line);
      expect(layout.barBackground, `bottom bar surface on ${where}`).toBe("rgb(16, 16, 24)");
      expect(layout.barHeight, `bottom bar height on ${where}`).toBeGreaterThanOrEqual(size.width === 390 ? 52 : 56);
      expect(layout.titleColor, `title colour on ${where}`).toBe(
        screen === "menu" ? "rgb(230, 230, 62)" : "rgb(244, 182, 44)",
      );

      const before = await page.evaluate(() => {
        const frame = document.querySelector(".screen-frame");
        const bar = document.querySelector(".screen-frame > .screen-bar");
        if (!(frame instanceof HTMLElement) || !(bar instanceof HTMLElement)) throw new TypeError("no frame");
        const frameBox = frame.getBoundingClientRect();
        const barBox = bar.getBoundingClientRect();
        return {
          frame: { x: frameBox.x, y: frameBox.y, width: frameBox.width, height: frameBox.height },
          bar: { x: barBox.x, y: barBox.y, width: barBox.width, height: barBox.height },
        };
      });
      const scrolled = await page.evaluate(() => {
        const scroller = document.querySelector(".screen-frame > .screen");
        if (!(scroller instanceof HTMLElement)) throw new TypeError("no screen");
        if (scroller.scrollHeight <= scroller.clientHeight) {
          const spacer = document.createElement("div");
          spacer.style.height = "1200px";
          scroller.append(spacer);
        }
        scroller.scrollTop = scroller.scrollHeight;
        return { top: scroller.scrollTop, first: scroller.firstElementChild?.getBoundingClientRect().top ?? 0 };
      });
      expect(scrolled.top, `content scrolls on ${where}`).toBeGreaterThan(0);
      const after = await page.evaluate(() => {
        const frame = document.querySelector(".screen-frame");
        const bar = document.querySelector(".screen-frame > .screen-bar");
        if (!(frame instanceof HTMLElement) || !(bar instanceof HTMLElement)) throw new TypeError("no frame");
        const frameBox = frame.getBoundingClientRect();
        const barBox = bar.getBoundingClientRect();
        return {
          frame: { x: frameBox.x, y: frameBox.y, width: frameBox.width, height: frameBox.height },
          bar: { x: barBox.x, y: barBox.y, width: barBox.width, height: barBox.height },
        };
      });
      expect(after.frame, `frame stands still on ${where}`).toEqual(before.frame);
      expect(after.bar, `bottom bar stands still on ${where}`).toEqual(before.bar);

      // A pointer left over a control would turn its letters white as the style says.
      await page.mouse.move(0, 0);
      const colours = await page.evaluate(() => {
        const main = document.querySelector(".screen-frame > .screen");
        if (!(main instanceof HTMLElement)) return { headings: [], fields: [], pressable: [] };
        const color = (element: Element) => getComputedStyle(element).color;
        const headings = Array.from(main.querySelectorAll("h2")).map((element) => ({
          text: element.textContent.trim().slice(0, 30),
          color: color(element),
        }));
        const fields = Array.from(main.querySelectorAll(".settings-select > label, .challenge-name")).map(
          (element) => ({ text: element.textContent.trim().slice(0, 30), color: color(element) }),
        );
        const pressable = Array.from(
          document.querySelectorAll(
            ".screen-frame :is(button, a[href]:not(.menu-homage a), label.file-label, .row-select, .row)",
          ),
        )
          .filter((element) => !(element instanceof HTMLButtonElement && element.disabled))
          .filter((element) => element.getAttribute("aria-disabled") !== "true")
          .filter((element) => !element.matches(".menu-version"))
          .map((element) => ({
            tag: element.tagName,
            text: element.textContent.trim().slice(0, 30),
            color: color(element),
          }));
        return { headings, fields, pressable };
      });
      for (const heading of colours.headings) {
        expect(heading.color, `section heading "${heading.text}" on ${where}`).toBe("rgb(232, 232, 240)");
      }
      for (const field of colours.fields) {
        expect(field.color, `field label "${field.text}" on ${where}`).toBe("rgb(232, 232, 240)");
      }
      for (const item of colours.pressable) {
        expect(item.color, `${item.tag} "${item.text}" on ${where}`).toBe("rgb(230, 230, 62)");
      }
    });
  });
}

// The shared row of parts.css has to let the class of a screen win: otherwise the chosen level of a rival
// loses its frame and the keep button of a replay leaves its row.
test("a screen's own row class wins over the shared row", async ({ page, traits }) => {
  await openMenu(page);
  await openCompetitionSetup(page, traits);
  await press(page.locator("#setup-rival-0"), traits);
  await expect(page.getByRole("heading", { name: "Rywal", level: 1 })).toBeVisible();
  const levels = page.locator(".choice-row");
  await expect(levels).toHaveCount(CPU_LEVEL_SETTINGS.length);
  const chosen = page.locator(".choice-row-chosen");
  await expect(chosen).toHaveCount(1);
  const style = await chosen.evaluate((element) => {
    const computed = getComputedStyle(element);
    return { border: computed.borderTopColor, justify: computed.justifyContent };
  });
  expect(style.border, "frame of the chosen level").toBe("rgb(232, 232, 240)");
  expect(style.justify, "the level's name at the left edge").toMatch(/^(flex-start|flow-start)$/);

  await press(button(page, "Gotowe"), traits);
  await backToMenu(page, traits);
  await openJumpFromStart(page, traits);
  await playCleanJump(page, traits);
  await openReplays(page, traits);
  const toggle = page.getByRole("heading", { level: 2, name: "Ostatnie skoki" }).getByRole("button");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await press(toggle, traits);
  await expect(page.locator(".replay-keep").first()).toBeVisible();
  const geometry = await page.evaluate(() => {
    const row = document.querySelector(".replay-row:has(.replay-keep)");
    const open = row?.querySelector(".replay-open");
    const keep = row?.querySelector(".replay-keep");
    const screen = document.querySelector(".screen.replays-screen");
    if (!(row instanceof HTMLElement) || !(open instanceof HTMLElement) || !(keep instanceof HTMLElement)) return null;
    if (!(screen instanceof HTMLElement)) return null;
    const screenStyle = getComputedStyle(screen);
    const screenBox = screen.getBoundingClientRect();
    const contentRight = screenBox.right - Number(screenStyle.paddingRight.replace("px", ""));
    const openBox = open.getBoundingClientRect();
    const keepBox = keep.getBoundingClientRect();
    const rowBox = row.getBoundingClientRect();
    const textRight = (element: Element): number => {
      const range = document.createRange();
      range.selectNodeContents(element);
      return Math.max(...Array.from(range.getClientRects(), (rect) => rect.right));
    };
    return {
      contentRight,
      openRight: openBox.right,
      keepLeft: keepBox.left,
      keepRight: keepBox.right,
      rowRight: rowBox.right,
      openTextRight: textRight(open),
      keepTextRight: textRight(keep),
    };
  });
  expect(geometry).not.toBeNull();
  expect(geometry?.keepLeft ?? 0, "the keep button clear of the open button").toBeGreaterThanOrEqual(
    (geometry?.openRight ?? 0) - 1,
  );
  expect(geometry?.keepRight ?? 0, "the keep button within the row").toBeLessThanOrEqual((geometry?.rowRight ?? 0) + 1);
  expect(geometry?.openTextRight ?? 0, "the open button's text ends at or before the content edge").toBeLessThanOrEqual(
    (geometry?.contentRight ?? 0) + 1,
  );
  expect(geometry?.keepTextRight ?? 0, "the keep button's text ends at or before the content edge").toBeLessThanOrEqual(
    (geometry?.contentRight ?? 0) + 1,
  );
});

test("a row stays where it is when pressed", async ({ page, traits }) => {
  test.skip(!traits.desktop, "the mouse presses the row");
  await openMenu(page);
  const row = page.locator(".menu .row").first();
  await expect(row).toBeVisible();
  const box = await row.boundingBox();
  expect(box).not.toBeNull();
  const x = (box?.x ?? 0) + (box?.width ?? 0) / 2;
  const y = (box?.y ?? 0) + (box?.height ?? 0) / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  const pressed = await row.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    return { translate: getComputedStyle(element).translate, top: rect.top };
  });
  await page.mouse.move(0, 0);
  await page.mouse.up();
  expect(pressed.translate, "a pressed row sinks not").toBe("none");
  expect(pressed.top, "a pressed row stays in place").toBe(box?.y);
});

test("the version line of the menu is white until a release waits", async ({ page }) => {
  await openMenu(page);
  await expect(page.locator(".menu-version-button")).toHaveCSS("color", "rgb(232, 232, 240)");
});
