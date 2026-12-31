import type { Page } from "@playwright/test";
import { textWidth } from "../src/render/pixel-font";
import { button, jumpCanvas, openJumpFromStart, storedSave, TEXT } from "./support/app";
import { expect, test } from "./support/fixtures";
import { boxOf, LAYOUT_SLACK_PX, overlap, receivesPointer } from "./support/geometry";
import { centerOf, inFlight, nearTheEdge, startWithTouch, stopNearTheEdge } from "./support/jump";
import { letGo } from "./support/frame-gate";
import { jumpOverlayProblems, layoutProblems } from "./support/layout-audit";

const TILT_OFF = "Pochylanie: palec";
const TILT_ON = "Pochylanie: przechył";
const LEFT_HALF = /^Lewa połowa ekranu/;
const RIGHT_HALF = /^Prawa połowa ekranu/;
test.skip(({ traits }) => !traits.touch, "tilt steering exists only on touch screens");

const TILT_REFUSED = "Brak zgody na czujnik ruchu: skoczka pochylasz palcem.";
const NO_READINGS = "Telefon nie podaje przechyłu: tym razem pochylasz palcem.";
const QUESTION = /^Pochylać skoczka, przechylając telefon\?/;
const TURN_PHONE = "Gdy obrócisz telefon poziomo, będzie więcej miejsca na skok.";

/** Switches the steering from the pause menu, from `from` to the other way. */
async function switchSteering(page: Page, from: string): Promise<void> {
  await button(page, TEXT.pause).tap();
  await button(page, from).tap();
  await expect(button(page, from === TILT_ON ? TILT_OFF : TILT_ON)).toBeVisible();
  await button(page, TEXT.resume).tap();
  await expect(button(page, TEXT.resume)).toBeHidden();
}

/** Waits until the saved settings lean with the finger. */
async function expectFingerSaved(page: Page): Promise<void> {
  await expect.poll(() => storedSave(page)).toMatchObject({ settings: { leanControl: "drag" } });
}

/** A finger that stays down, sent as the pointer events a browser sends for it. */
function finger(target: ReturnType<typeof button>, pointerId: number) {
  let isDown = false;
  const send = (type: string, at: { x: number; y: number }) =>
    target.dispatchEvent(type, { pointerId, pointerType: "touch", clientX: at.x, clientY: at.y });
  const lift = (type: string) => (at: { x: number; y: number }) => {
    isDown = false;
    return send(type, at);
  };
  return {
    down: (at: { x: number; y: number }) => {
      if (isDown) throw new Error(`Finger ${pointerId} is down already`);
      isDown = true;
      return send("pointerdown", at);
    },
    up: lift("pointerup"),
  };
}

/** Starts on the halves, takes off with both thumbs and lets the jump run without landing. */
async function takeOffOnHalves(page: Page): Promise<void> {
  const left = await centerOf(button(page, LEFT_HALF));
  const right = await centerOf(button(page, RIGHT_HALF));
  await stopNearTheEdge(page, "touch");
  await startWithTouch(page, right);
  expect(await nearTheEdge(page, "touch"), "the jumper reaches the edge").not.toBeNull();
  const first = finger(button(page, LEFT_HALF), 11);
  const second = finger(button(page, RIGHT_HALF), 90);
  await first.down(left);
  await second.down(right);
  await second.up(right);
  await first.up(left);
  expect(await inFlight(page), "the jumper flies").not.toBeNull();
  await letGo(page);
}

/** The after-jump buttons show without covering anything. */
async function expectAfterJumpActions(page: Page): Promise<void> {
  await expect(page.locator(".after-jump-hints")).toBeVisible({ timeout: 40_000 });
  await expect(button(page, "Jeszcze raz")).toBeVisible();
  await expect(button(page, "Powtórka")).toBeVisible();
  await expect(button(page, TEXT.toHills)).toBeVisible();
  expect(await layoutProblems(page), "layout problems after the jump").toEqual([]);
  expect(await jumpOverlayProblems(page), "overlaps after the jump").toEqual([]);
}

test.describe("with a motion sensor", () => {
  test.use({ motionSensor: "steady" });

  test("tilt steering is the default: the zones are gone and the two halves of the screen are the buttons", async ({
    page,
    traits,
    viewport,
  }) => {
    await openJumpFromStart(page, traits);
    const screen = viewport ?? { width: 0, height: 0 };
    await expect(button(page, TEXT.leftPad)).toHaveCount(0);
    await expect(button(page, LEFT_HALF)).toBeVisible();
    // The name of the picture describes what the player has in hand.
    await expect(jumpCanvas(page)).toHaveAccessibleName(/przechylanie telefonu/);
    const left = await boxOf(button(page, LEFT_HALF));
    const right = await boxOf(button(page, RIGHT_HALF));
    expect(left.x).toBeCloseTo(0, 0);
    expect(left.y).toBeCloseTo(0, 0);
    expect(left.width).toBeCloseTo(screen.width / 2, 0);
    expect(left.height).toBeCloseTo(screen.height, 0);
    expect(right.x).toBeCloseTo(screen.width / 2, 0);
    expect(right.width).toBeCloseTo(screen.width / 2, 0);
    expect(right.height).toBeCloseTo(screen.height, 0);

    // The picture has the room the zones take: wider beside them, never smaller.
    const picture = await boxOf(jumpCanvas(page));
    await switchSteering(page, TILT_ON);
    await expect(button(page, TEXT.leftPad)).toBeVisible();
    await expect(jumpCanvas(page)).toHaveAccessibleName(/pola L i P/);
    const pictureWithZones = await boxOf(jumpCanvas(page));
    expect(picture.width).toBeGreaterThanOrEqual(pictureWithZones.width - LAYOUT_SLACK_PX);
    await expectFingerSaved(page);
    await switchSteering(page, TILT_OFF);
    await expect(button(page, TEXT.leftPad)).toHaveCount(0);

    // The pause button is above the halves and inside the screen.
    const pause = button(page, TEXT.pause);
    await expect(pause).toBeInViewport({ ratio: 1 });
    expect(await receivesPointer(pause)).toBe(true);

    // The first thumb is the left button whichever half it touches: a tap on the right half starts the jump.
    await startWithTouch(page, { x: right.x + right.width / 2, y: right.y + right.height * 0.75 });
  });

  test("after a jump with tilt steering the after-jump buttons show without covering anything", async ({
    page,
    traits,
  }) => {
    await openJumpFromStart(page, traits);
    await expect(button(page, LEFT_HALF)).toBeVisible();
    await takeOffOnHalves(page);
    await expectAfterJumpActions(page);
  });

  test("held sideways, the zones lie over the picture without changing its size", async ({ page, traits }) => {
    test.skip(!traits.landscape, "the zones sit below the picture when the phone is upright");
    await openJumpFromStart(page, traits);
    const picture = await boxOf(jumpCanvas(page));
    await switchSteering(page, TILT_ON);
    await expect(button(page, TEXT.leftPad)).toBeVisible();
    expect((await boxOf(jumpCanvas(page))).width).toBeCloseTo(picture.width, 0);
  });
});

test.describe("with a sensor that gives no readings", () => {
  test.use({ motionSensor: "silent" });

  test("the finger takes over for the visit after a moment and says why; tilting stays the choice", async ({
    page,
    traits,
  }) => {
    await openJumpFromStart(page, traits);
    await expect(page.getByRole("status").filter({ hasText: NO_READINGS })).toBeVisible();
    await expect(button(page, TEXT.leftPad)).toBeVisible();
    expect(JSON.stringify((await storedSave(page)) ?? {})).not.toContain('"leanControl":"drag"');
  });
});

for (const size of [
  { width: 844, height: 390 },
  { width: 667, height: 375 },
  { width: 932, height: 500 },
]) {
  test.describe(`with a silent sensor on a phone held sideways, ${size.width} x ${size.height}`, () => {
    test.use({ motionSensor: "silent" });

    test("the note stands clear of the name of the hill, the pause button, the wind and the start light", async ({
      page,
      traits,
    }) => {
      test.skip(!traits.landscape, "the note over the picture of a phone held sideways");
      await page.setViewportSize(size);
      await openJumpFromStart(page, traits);
      const note = page.getByRole("status").filter({ hasText: NO_READINGS });
      await expect(note).toBeVisible();
      const picture = await boxOf(jumpCanvas(page));
      const box = await boxOf(note);
      // The name, the wind box and the start light are drawn into the picture, in its top 30 rows of 200.
      expect(box.y).toBeGreaterThanOrEqual(picture.y + (picture.height * 30) / 200);
      expect(overlap(box, await boxOf(button(page, TEXT.pause)))).toBe(false);
      for (const pad of [TEXT.leftPad, TEXT.rightPad]) {
        expect(overlap(box, await boxOf(button(page, pad)))).toBe(false);
      }
      // A competition shows the points to lead on a plate under the name, drawn into the picture: right of the
      // pause button, as wide as its longest line and the plate's padding.
      const scale = picture.height / 200;
      const pause = await boxOf(button(page, TEXT.pause));
      const plateLeft = Math.ceil((pause.x + pause.width - picture.x) / scale) + 3 - 4;
      const plateRight = picture.x + (plateLeft + textWidth("245,3 pkt (= 123 m)") + 8) * scale;
      expect(box.x, "the note beside the competition's plate").toBeGreaterThanOrEqual(plateRight);
      // A jump that waits shows its box in the middle of the screen; the note must not lie on it.
      await page.evaluate(() => globalThis.dispatchEvent(new Event("blur")));
      await expect(button(page, TEXT.held)).toBeVisible();
      const waiting = await boxOf(page.locator(".held-veil .held-note"));
      const hidden = await note.evaluate((element) => getComputedStyle(element).opacity === "0");
      expect(hidden || !overlap(await boxOf(note), waiting), "the note clear of the waiting box").toBe(true);
    });
  });
}

test.describe("with a browser that asks first", () => {
  test.use({ motionSensor: "asks-grant" });

  test("the jump waits for the answer, and yes switches tilting on", async ({ page, traits }) => {
    await openJumpFromStart(page, traits);
    await expect(page.getByText(QUESTION)).toBeVisible();
    // The question heads the menu, where the pause button shows through at the top left: no line of it lies on it.
    const lines = await page.getByText(QUESTION).evaluate((question) => {
      const range = document.createRange();
      range.selectNodeContents(question);
      return Array.from(range.getClientRects(), ({ x, y, width, height }) => ({ x, y, width, height }));
    });
    const pause = await boxOf(page.locator(".pause-button"));
    expect(lines.filter((line) => overlap(line, pause))).toEqual([]);
    await button(page, "Tak, przechylaniem").tap();
    await expect(page.getByText(QUESTION)).toBeHidden();
    await expect(button(page, LEFT_HALF)).toBeVisible();
    await expect(button(page, TEXT.leftPad)).toHaveCount(0);
  });

  test("no keeps the finger, and the game does not ask again", async ({ page, traits }) => {
    await openJumpFromStart(page, traits);
    await button(page, "Nie, palcem").tap();
    await expect(button(page, TEXT.leftPad)).toBeVisible();
    await expectFingerSaved(page);
    // A new visit: the game starts at its menu, and the jump screen no longer asks.
    await openJumpFromStart(page, traits);
    await expect(button(page, TEXT.leftPad)).toBeVisible();
    await expect(page.getByText(QUESTION)).toHaveCount(0);
  });
});

test.describe("with a browser that asks and is refused", () => {
  test.use({ motionSensor: "asks-deny" });

  test("a refusal keeps the finger and says so", async ({ page, traits }) => {
    await openJumpFromStart(page, traits);
    await button(page, "Tak, przechylaniem").tap();
    await expect(page.getByRole("status").filter({ hasText: TILT_REFUSED })).toBeVisible();
    await expect(button(page, TEXT.leftPad)).toBeVisible();
    await expectFingerSaved(page);
  });
});

test("after a jump with whole-screen steering the after-jump buttons show without covering anything", async ({
  page,
  traits,
}) => {
  await openJumpFromStart(page, traits);
  await button(page, TEXT.pause).tap();
  await button(page, "Dotyk: dwa pola").tap();
  await expect(button(page, "Dotyk: cały ekran")).toBeVisible();
  await button(page, TEXT.resume).tap();
  await expect(button(page, TEXT.resume)).toBeHidden();
  await expect(button(page, LEFT_HALF)).toBeVisible();
  await takeOffOnHalves(page);
  await expectAfterJumpActions(page);
});

test("held upright, the jump screen suggests turning the phone, and plays on", async ({ page, traits }) => {
  test.skip(traits.landscape, "the suggestion is for a phone held upright");
  await openJumpFromStart(page, traits);
  await expect(page.getByRole("status").filter({ hasText: TURN_PHONE })).toBeVisible();
  await expect(button(page, TEXT.leftPad)).toBeVisible();
});
