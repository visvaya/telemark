import { openMenu } from "./support/app";
import { expect, test } from "./support/fixtures";

// The watch of every test reports a focus lost with its element; here it is set off on purpose.
test.use({ expectedProblems: /^console error: focus lost: <button> "Do usunięcia"/ });

test("the tests' watch reports a focus lost with a removed element, and not a click on the background", async ({
  page,
  pageProblems,
}) => {
  await openMenu(page);
  await page.mouse.click(2, 2);
  // oxlint-disable-next-line playwright/no-wait-for-timeout -- waits past the watch's settle time to see that nothing is reported
  await page.waitForTimeout(500);
  expect(pageProblems).toEqual([]);

  await page.evaluate(() => {
    const button = document.createElement("button");
    button.textContent = "Do usunięcia";
    document.body.append(button);
    button.focus();
    button.remove();
  });
  await expect.poll(() => pageProblems.length).toBe(1);
  expect(pageProblems[0]).toMatch(/focus lost: <button> "Do usunięcia" was removed, hidden or made inert/);
});

test("the tests' watch reports a focus lost with an element made inert", async ({ page, pageProblems }) => {
  await openMenu(page);
  await page.evaluate(() => {
    const button = document.createElement("button");
    button.textContent = "Do usunięcia";
    document.body.append(button);
    button.focus();
    button.inert = true;
  });
  await expect.poll(() => pageProblems.length).toBe(1);
});

test("the tests' watch reports a focus the browser has not yet moved off an inert element", async ({
  page,
  pageProblems,
}) => {
  await openMenu(page);
  await page.evaluate(() => {
    const button = document.createElement("button");
    button.textContent = "Do usunięcia";
    document.body.append(button);
    button.focus();
    // The focus leaves the button with the next frame; here that frame never comes.
    Object.defineProperty(document, "activeElement", { get: () => button });
    button.inert = true;
  });
  await expect.poll(() => pageProblems.length).toBe(1);
});

// The watch judges a loss after its settle time; the end of a test waits for that, so a test that ends with the
// removal fails (here that failure is the expected result).
test.describe("at the end of a test", () => {
  test.use({ expectedProblems: null });

  // oxlint-disable-next-line playwright/expect-expect -- the check is the fixture's, at the end of the test
  test("a focus lost in its last moments is reported too", async ({ page }) => {
    test.fail();
    await openMenu(page);
    await page.evaluate(() => {
      const button = document.createElement("button");
      button.textContent = "Do usunięcia";
      document.body.append(button);
      button.focus();
      button.remove();
    });
  });
});
