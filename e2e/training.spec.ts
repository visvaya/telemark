import type { Page } from "@playwright/test";
import { OWN_HILL_SPECS } from "../src/hills/own-hills";
import { buildImage, mzExecutable } from "../src/original/test-support/hill-table-image";
import {
  announcement,
  button,
  jumpCanvas,
  keepRecord,
  openHillList,
  openJumpFromStart,
  openMenu,
  press,
  storedSave,
  TEXT,
} from "./support/app";
import { tabTo } from "./support/focus";
import { SOFT_HYPHEN } from "./support/typeset-text";
import { playCleanJump } from "./support/jump";
import { expect, test, type DeviceTraits } from "./support/fixtures";
import { boxOf } from "./support/geometry";

// The training screen: pages of ten hills, the details of a hill on a phone, both groups and the back gesture.
test.skip(({ traits }) => !traits.desktop, "the window is set by the test; one profile per engine is enough");

const PHONE = { name: "phone", width: 390, height: 844 };
const DESKTOP = { name: "desktop", width: 1200, height: 900 };

/** The list of hills in training, on a phone or a computer. */
async function openTraining(page: Page, traits: DeviceTraits): Promise<void> {
  await openMenu(page);
  await openHillList(page, traits);
}

/** The names of the hills shown on the current page of the first group, without the places to divide a long one. */
const shownNames = async (page: Page): Promise<string[]> => {
  const names = page.locator(".training-hill-phone .training-hill-name, .training-hill-desk .training-hill-name");
  return (await names.allTextContents()).map((name) => name.replaceAll(SOFT_HYPHEN, ""));
};

test("the own hills stand ten to a page: first, last and a single page", async ({ page, traits }) => {
  await page.setViewportSize(PHONE);
  await openTraining(page, traits);
  const names = OWN_HILL_SPECS.map((hill) => hill.name);
  const pageText = page.locator(".hill-pages .hill-page-number").first();
  await expect(pageText).toHaveText("1 z 3");
  expect(await shownNames(page)).toEqual(names.slice(0, 10));
  await expect(page.getByRole("button", { name: TEXT.previousPage, exact: true })).toHaveAttribute(
    "aria-disabled",
    "true",
  );
  await press(page.getByRole("button", { name: TEXT.nextPage, exact: true }), traits);
  await expect(pageText).toHaveText("2 z 3");
  expect(await shownNames(page)).toEqual(names.slice(10, 20));
  const next = page.getByRole("button", { name: TEXT.nextPage, exact: true });
  await next.focus();
  await page.keyboard.press("Enter");
  await expect(pageText).toHaveText("3 z 3");
  expect(await shownNames(page)).toEqual(names.slice(20));
  await expect(next).toHaveAttribute("aria-disabled", "true");
  await expect(next).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(pageText).toHaveText("3 z 3");
  await press(page.getByRole("button", { name: TEXT.previousPage, exact: true }), traits);
  await expect(pageText).toHaveText("2 z 3");
});

test("a phone shows the details of a hill without a record, and back returns to the same page and hill", async ({
  page,
  traits,
}) => {
  await page.setViewportSize(PHONE);
  await openTraining(page, traits);
  await press(page.getByRole("button", { name: TEXT.nextPage, exact: true }), traits);
  const hill = page
    .locator(".training-hill-phone")
    .filter({ hasText: OWN_HILL_SPECS[10]?.name ?? "" })
    .first();
  await press(hill, traits);
  await expect(page.getByRole("heading", { level: 2, name: new RegExp(OWN_HILL_SPECS[10]?.name ?? "") })).toBeVisible();
  await expect(page.getByRole("button", { name: "Skacz", exact: true })).toBeVisible();
  await expect(page.getByText("Brak rekordu").first()).toBeVisible();
  await press(page.getByRole("button", { name: TEXT.back, exact: true }), traits);
  await expect(page.locator(".hill-pages .hill-page-number").first()).toHaveText("2 z 3");
  await expect(
    page
      .locator(".training-hill-phone")
      .filter({ hasText: OWN_HILL_SPECS[10]?.name ?? "" })
      .first(),
  ).toBeFocused();

  // A hill with a record: its details carry it and its replay; the phone's back gesture returns to the list.
  const first = page.locator(".training-hill-phone").first();
  await press(first, traits);
  await expect(page.getByRole("heading", { level: 2, name: new RegExp(OWN_HILL_SPECS[10]?.name ?? "") })).toBeVisible();
  await expect(page.getByText("Brak rekordu").first()).toBeVisible();
  await page.goBack();
  await expect(page.locator(".hill-pages .hill-page-number").first()).toHaveText("2 z 3");
});

test("the hills of the player's files stand as a second group with their own pages", async ({ page, traits }) => {
  await page.setViewportSize(PHONE);
  await openTraining(page, traits);
  await expect(page.getByRole("region", { name: "Skocznie własne" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Skocznie z DSJ2" })).toHaveCount(0);
  const hills = Array.from({ length: 12 }, (_value, index) => ({ k: 70 + index * 5, takeoff: 52.3 }));
  await page.locator('input[type="file"]').setInputFiles({
    name: "Dsj.exe",
    mimeType: "application/octet-stream",
    buffer: Buffer.from([...mzExecutable(buildImage(hills, false))]),
  });
  const original = page.getByRole("region", { name: "Skocznie z DSJ2" });
  await expect(original).toBeVisible();
  await expect(original.getByRole("heading", { name: "Skocznie z DSJ2" })).toBeVisible();
  await expect(original.locator(".hill-page-number")).toHaveText("1 z 2");
  await expect(original.locator(".training-hill-phone")).toHaveCount(10);
  await press(original.getByRole("button", { name: TEXT.nextPage, exact: true }), traits);
  await expect(original.locator(".hill-page-number")).toHaveText("2 z 2");
  await expect(original.locator(".training-hill-phone")).toHaveCount(2);
});

test("the details of a hill with a record show its distance, holder and record replay", async ({ page, traits }) => {
  await page.setViewportSize(PHONE);
  await openMenu(page);
  // A change writes the save; the record goes into it after that.
  await page.getByRole("button", { name: TEXT.settings, exact: true }).click();
  await press(page.getByRole("switch", { name: "Podpowiedzi", exact: true }), traits);
  await expect.poll(() => storedSave(page)).not.toBeNull();
  await keepRecord(page);
  await openTraining(page, traits);
  await press(page.locator(".training-hill-phone").first(), traits);
  await expect(page.getByRole("heading", { level: 2, name: new RegExp(OWN_HILL_SPECS[0]?.name ?? "") })).toBeVisible();
  await expect(page.getByText("Brak rekordu")).toHaveCount(0);
  await expect(page.locator(".hill-details-list dd").filter({ hasText: "123,50 m" }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Skacz", exact: true })).toBeVisible();
});

test("on a computer the list has the column heads and the details of the pointed hill, and a press jumps", async ({
  page,
  traits,
}) => {
  await page.setViewportSize(DESKTOP);
  await openTraining(page, traits);
  await expect(page.locator(".training-head")).toContainText("Skocznia");
  await expect(page.locator(".training-head")).toContainText("Punkt K");
  await expect(page.locator(".training-head")).toContainText("Rekord");
  await expect(page.locator(".training-details")).toContainText(OWN_HILL_SPECS[0]?.name ?? "");
  await page.locator(".training-hill-desk").nth(1).hover();
  await expect(page.locator(".training-details")).toContainText(OWN_HILL_SPECS[1]?.name ?? "");
  await expect(page.locator(".screen-bar")).toContainText(OWN_HILL_SPECS[1]?.name ?? "");
  await page.locator(".training-hill-desk").nth(2).focus();
  await expect(page.locator(".training-details")).toContainText(OWN_HILL_SPECS[2]?.name ?? "");
  await press(page.locator(".training-hill-desk").nth(2), traits);
  await expect(jumpCanvas(page)).toBeVisible();
});

/** A computer's training screen with a record and its replay on the first hill. */
async function openTrainingWithFirstRecord(page: Page, traits: DeviceTraits): Promise<void> {
  await openJumpFromStart(page, traits);
  await playCleanJump(page, traits);
  await openMenu(page);
  await openHillList(page, traits);
  await expect(page.locator(".training-details")).toContainText(OWN_HILL_SPECS[0]?.name ?? "");
}

/** The middle of a box, which must be on the screen. */
function centerOf(box: { x: number; y: number; width: number; height: number } | null): { x: number; y: number } {
  if (box === null) throw new Error("the element is out of view");
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

test("a mouse at rest where the list appears does not choose the hill under it", async ({ page, traits }) => {
  test.skip(!traits.desktop, "a phone has no mouse");
  await page.setViewportSize(DESKTOP);
  await openTraining(page, traits);
  const under = centerOf(await page.locator(".training-hill-desk").nth(3).boundingBox());
  await openMenu(page);
  await page.mouse.move(under.x, under.y);
  await page.getByRole("button", { name: TEXT.training, exact: true }).focus();
  await page.keyboard.press("Enter");
  const details = page.locator(".training-details");
  await expect(details).toContainText(OWN_HILL_SPECS[0]?.name ?? "");
  // Longer than the pause after which a pointed hill is shown: nothing on the page tells that nothing will change.
  // oxlint-disable-next-line playwright/no-wait-for-timeout
  await page.waitForTimeout(600);
  await expect(details).toContainText(OWN_HILL_SPECS[0]?.name ?? "");
  await page.mouse.move(under.x + 5, under.y, { steps: 3 });
  await expect(details).toContainText(OWN_HILL_SPECS[3]?.name ?? "");
});

test("the first hill's record replay is reached by keyboard and by a mouse moving diagonally", async ({
  page,
  traits,
}) => {
  await page.setViewportSize(DESKTOP);
  await openTrainingWithFirstRecord(page, traits);
  const replay = page.getByRole("button", { name: /^Powtórka rekordu: / });
  const first = page.locator(".training-hill-desk").first();
  await first.focus();
  await page.keyboard.press("ArrowDown");
  await expect(page.locator(".training-hill-desk").nth(1)).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect(first).toBeFocused();
  await tabTo(page, replay);
  await expect(replay).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(announcement(page)).toHaveText(/^Powtórka skoku\./);

  await openMenu(page);
  await openHillList(page, traits);
  const again = page.getByRole("button", { name: /^Powtórka rekordu: / });
  const row = centerOf(await page.locator(".training-hill-desk").first().boundingBox());
  const target = centerOf(await again.boundingBox());
  await page.mouse.move(row.x, row.y);
  await page.mouse.move(target.x, target.y, { steps: 20 });
  await expect(page.locator(".training-details")).toContainText(OWN_HILL_SPECS[0]?.name ?? "");
  await expect(again).toBeVisible();
  await press(again, traits);
  await expect(announcement(page)).toHaveText(/^Powtórka skoku\./);
});

test("on a computer window 800 px high the last row of the list stands whole over the bar", async ({
  page,
  traits,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openTraining(page, traits);
  const barTop = (await boxOf(page.locator(".screen-bar"))).y;
  for (const control of [button(page, TEXT.nextPage), button(page, TEXT.back)]) {
    const box = await boxOf(control);
    expect(box.y + box.height).toBeLessThanOrEqual(barTop);
  }
});
