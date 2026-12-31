import { messages as pl } from "../src/text/locales/pl";
import {
  BUILT_IN_HILL_ID,
  builtInHill,
  leaveJumpForHills,
  openHillList,
  openJumpFromStart,
  openMenu,
  storedSave,
} from "./support/app";
import { expect, test, type DeviceTraits } from "./support/fixtures";
import { playCleanJump, playJump } from "./support/jump";

/** Longer than the inrun of the built-in hill, about 5 s. */
const STALL_MS = 7000;

declare global {
  /** Every text the jump screen gave the screen reader, in order. */
  var heardAnnouncements: string[] | undefined;
}

/** The training list writes the distance with the record's holder on a phone, without the word "record". */
function trainingName(distance: string, traits: DeviceTraits): RegExp {
  const written = pl.competition.distance(distance);
  return new RegExp(traits.desktop ? `${written}$` : `${written}, Gracz 1 K90$`);
}

test("a whole jump ends in a record that the hill list shows and a reload keeps", async ({ page, traits }) => {
  await openJumpFromStart(page, traits);
  // Every text the screen reader is given, in order, to see what it hears at touchdown and not only at the end.
  await page.evaluate(() => {
    const region = document.querySelector("p[aria-live]");
    if (region === null) throw new Error("The jump screen has no live region");
    const heard: string[] = [];
    globalThis.heardAnnouncements = heard;
    new MutationObserver(() => heard.push(region.textContent)).observe(region, {
      childList: true,
      characterData: true,
      subtree: true,
    });
  });

  const landed = await playCleanJump(page, traits);
  // The announcement reads the notes and the points with a decimal comma, like the distance.
  expect(landed.announcement).toMatch(
    /Noty: (\d+,\d; ){4}\d+,\d\. Wynik: -?\d+,\d\d punktu\. Nowy rekord na tym urządzeniu\./,
  );
  // The record is told together with the distance, while the jumper still slides out, before the notes.
  const heard = await page.evaluate(() => globalThis.heardAnnouncements ?? []);
  expect(heard).toContain(`Lądowanie: ${landed.distance ?? ""} metra. Nowy rekord na tym urządzeniu.`);

  // The list writes the same distance with a decimal point, as the picture does; on a computer without its holder.
  await leaveJumpForHills(page, traits);
  await expect(builtInHill(page)).toContainText(`${landed.distance ?? ""} m`);
  expect(await storedSave(page)).toMatchObject({
    records: { [BUILT_IN_HILL_ID]: { distanceM: expect.any(Number), points: expect.any(Number) } },
  });

  await openMenu(page);
  await openHillList(page, traits);
  await expect(builtInHill(page)).toHaveAccessibleName(trainingName(landed.distance ?? "", traits));
});

// A runner that stalled for seconds after the start let the jumper pass the edge before the press of the takeoff.
test("the presses of a test find the jump at the edge also when they come late", async ({ page, traits }) => {
  await openJumpFromStart(page, traits);
  const jump = await playJump(page, traits, {
    // oxlint-disable-next-line playwright/no-wait-for-timeout -- stands for a stalled test runner, longer than the inrun
    afterStart: () => page.waitForTimeout(STALL_MS),
  });
  expect(jump.kind, jump.announcement).toBe("landed");
});
