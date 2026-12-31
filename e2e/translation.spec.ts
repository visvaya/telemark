// The translation as a player meets it, on a walk through every screen and state (support/crawl.ts): no word left
// untranslated, nothing cut off on a phone, and on request a picture of each state in each language.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "@playwright/test";
import { TEAM_RIVALS, RIVALS } from "../src/game/competition-rivals";
import { LANGUAGE_IDS, LANGUAGE_NAMES, type LanguageId } from "../src/text/language";
import { openMenu, press } from "./support/app";
import { CATALOGS, chooseLanguage } from "./support/catalogs";
import { ROOMS, TEAM_CUP, TOURS, type Tour } from "./support/crawl";
import { expect, test } from "./support/fixtures";
import { clippedChoices, jumpOverlayProblems, layoutProblems } from "./support/layout-audit";
import { foreignWords } from "./support/words";

const LOCALES: Readonly<Record<LanguageId, string>> = {
  pl: "pl-PL",
  en: "en-GB",
  de: "de-DE",
  nb: "nb-NO",
  sl: "sl-SI",
  fi: "fi-FI",
  fr: "fr-FR",
  ja: "ja-JP",
  cs: "cs-CZ",
  sk: "sk-SK",
};
const PHONE = { width: 390, height: 844 };
const NARROWEST = { width: 320, height: 640 };
const TABLET = { width: 820, height: 1180 };
const DESKTOP = { width: 1280, height: 720 };

/** Words that are not translated in any language, each written exactly as it may stand. */
const KEPT = [
  // The game, the one it follows, their makers and the people the screen about the game names.
  "Telemark DSJ DOS Deluxe Ski Jump Mediamond Jussi Kalevi Koskela Piotr V car Wikarek Maciej Budzyński FIS",
  // The codes of the languages and the address of the original game's page.
  "PL EN DE NB SL FI FR JA CS SK mediamond fi",
  // The files of the original and the game's own, and the version 2.10P.
  "Dsj exe dat rpl json zip P",
  // Keys.
  "Esc ESC Ctrl Cmd Enter F L R S W X Z",
  // Browsers, systems and their addresses (edge://apps, brave://apps).
  "iPhone iPad Android Safari Chrome Edge Brave Firefox Opera Windows Microsoft Store Mac macOS Dock Finder",
  "edge brave apps GitHub",
  // The licence, the fonts and the counting of visits.
  "GPL or later Silkscreen Fusion Pixel SIL Open Font License Cloudflare Web Analytics IP",
  // The privacy text: the contact, the companies and the office with their addresses, UTC, and point a of the GDPR's article.
  "visvaya disroot org GDPR a EU Sentry Functional Software Inc Fremont Street San Francisco UTC",
  "https www com io sentry cloudflare legal dpa customer uodo gov pl",
  "Prezes Urzędu Ochrony Danych Osobowych ul Stanisława Moniuszki Warszawa",
  // Units, and the K point of a hill's name.
  "m cm KB MB K",
].flatMap((line) => line.split(" "));

/** The computer jumpers by their names, whole and as an initial before the surname. */
const COMPETITORS = [...RIVALS, ...TEAM_RIVALS].flatMap(({ name }) => [name.charAt(0), ...name.split(" ")]);

/**
 * The only words in Latin letters that a Japanese player is meant to read. Exact words, so that no sentence left in
 * another language passes among them.
 */
const ALLOWED: ReadonlySet<string> = new Set([
  ...KEPT,
  ...COMPETITORS,
  ...Object.values(LANGUAGE_NAMES).flatMap((name) => name.split(" ")),
]);

/** The engines on a computer, and one phone of each engine that has them, with the states only a finger reaches. */
const WORD_PROJECTS = new Set([
  "desktop-chromium",
  "desktop-firefox",
  "desktop-webkit",
  "android-portrait",
  "iphone-portrait",
]);
const PHONE_PROJECTS = new Set(["desktop-firefox", "android-portrait", "iphone-portrait"]);

/** A group of tests for each tour, with the motion sensor it needs. */
function describeTours(body: (tour: Tour) => void, tours: readonly Tour[] = TOURS): void {
  for (const tour of tours) {
    const { name, sensor } = tour;
    test.describe(name, () => {
      if (sensor !== undefined) {
        test.skip(({ traits }) => !traits.touch, "tilt steering exists only on touch screens");
        test.use({ motionSensor: sensor });
      }
      body(tour);
    });
  }
}

test.describe("every word of a screen is translated", () => {
  test.skip(({ traits }) => !WORD_PROJECTS.has(traits.project), "one computer and one phone of each engine");
  test.use({ locale: LOCALES.ja });

  describeTours((tour) => {
    test("holds no word of another language", async ({ page, traits }) => {
      test.slow();
      const leaks = new Set<string>();
      const visit = async (state: string): Promise<void> => {
        for (const word of await foreignWords(page, ALLOWED)) leaks.add(`${state}: ${word}`);
      };
      await tour.walk({ page, traits, language: "ja", visit });
      expect([...leaks]).toEqual([]);
    });
  });
});

/** What does not fit in the state the page is in. */
const misfits = async (page: Page): Promise<string[]> => [
  ...(await layoutProblems(page)),
  ...(await jumpOverlayProblems(page)),
  ...(await clippedChoices(page)),
];

/** German has the longest words, so it also stands at the narrowest phone and at an upright tablet, in one engine. */
const ONE_PROJECT = new Set(["android-portrait"]);
const TIGHT_SIZES = [
  { name: "a phone", viewport: PHONE, language: "de", projects: PHONE_PROJECTS },
  { name: "a phone", viewport: PHONE, language: "fi", projects: PHONE_PROJECTS },
  { name: "the narrowest phone", viewport: NARROWEST, language: "de", projects: ONE_PROJECT },
  { name: "the narrowest phone", viewport: NARROWEST, language: "fi", projects: ONE_PROJECT },
  { name: "the narrowest phone", viewport: NARROWEST, language: "pl", projects: ONE_PROJECT },
  { name: "an upright tablet", viewport: TABLET, language: "de", projects: ONE_PROJECT },
  { name: "an upright tablet", viewport: TABLET, language: "fi", projects: ONE_PROJECT },
] as const;

/** A value in a row of a room is narrow for a word of any language: the rooms stand at 320 px in the others too. */
const ROOM_SIZES = LANGUAGE_IDS.filter(
  (id) => !TIGHT_SIZES.some((size) => size.viewport === NARROWEST && size.language === id),
).map((language) => ({
  name: "the narrowest phone",
  viewport: NARROWEST,
  language,
  projects: ONE_PROJECT,
  tours: [ROOMS],
}));

for (const { name, viewport, language, projects, tours } of [
  ...TIGHT_SIZES.map((size) => ({ ...size, tours: TOURS })),
  ...ROOM_SIZES,
]) {
  test.describe(`on ${name} in ${language}`, () => {
    test.skip(({ traits }) => !projects.has(traits.project), "the projects named for the size");
    test.use({ locale: LOCALES[language], viewport });

    describeTours((tour) => {
      test("fits the screen", async ({ page, traits }) => {
        test.slow();
        const problems = new Set<string>();
        const visit = async (state: string): Promise<void> => {
          for (const problem of await misfits(page)) problems.add(`${state}: ${problem}`);
        };
        await tour.walk({ page, traits, language, visit });
        expect([...problems]).toEqual([]);
      });
    }, tours);
  });
}

// The walks above take two languages of long words. The settings hold the most lists, and a value of any language can be
// too long for its list, so that screen is looked at in all of them.
test.describe("the settings on a phone", () => {
  test.skip(({ traits }) => !PHONE_PROJECTS.has(traits.project), "the phones, and Firefox at their size");
  test.use({ viewport: PHONE });

  test("fit the screen in every language", async ({ page, traits }) => {
    test.slow();
    await openMenu(page);
    await press(page.getByRole("button", { name: CATALOGS.pl.menu.settings, exact: true }), traits);
    const problems: string[] = [];
    let shown: LanguageId = "pl";
    for (const language of LANGUAGE_IDS) {
      await chooseLanguage(page, shown, language);
      shown = language;
      for (const problem of await misfits(page)) problems.push(`${language}: ${problem}`);
    }
    expect(problems).toEqual([]);
  });
});

/** The names of a board that are cut off by the box that holds them. */
const cutNames = (page: Page): Promise<string[]> =>
  page.locator(".contest-who").evaluateAll((names) =>
    names
      .filter((name) => {
        // An inline wrapper has no box of its own; the cell around the name is what can cut it.
        const box = name.closest(".contest-numbered-head, .contest-name, .cup-step-name") ?? name;
        if (getComputedStyle(box).display === "inline") return false;
        return box.scrollWidth > box.clientWidth;
      })
      .map((name) => name.textContent.trim()),
  );

// The longest names of the boards are the computer jumpers'. A place written longer than "1." ("1re", "1位") takes
// from the name beside it on a phone, so the boards of French and Japanese are walked besides the languages above.
for (const language of ["fr", "ja"] as const) {
  test.describe(`the boards of a team cup on a phone in ${language}`, () => {
    test.skip(({ traits }) => !PHONE_PROJECTS.has(traits.project), "the phones, and Firefox at their size");
    test.use({ locale: LOCALES[language], viewport: PHONE });

    test("fit the screen and show every name whole", async ({ page, traits }) => {
      test.slow();
      const problems = new Set<string>();
      const visit = async (state: string): Promise<void> => {
        for (const problem of await misfits(page)) problems.add(`${state}: ${problem}`);
        for (const cut of await cutNames(page)) problems.add(`${state}: the name "${cut}" is cut off`);
      };
      await TEAM_CUP.walk({ page, traits, language, visit });
      expect([...problems]).toEqual([]);
    });
  });
}

// Pictures of every state in every language, for a person who reads the translations beside the screens: taken only
// when a folder for them is named, such as
//   SHOTS_DIR=~/shots pnpm test:browser e2e/translation.spec.ts --project=desktop-chromium -g picture
const SHOTS_DIR = process.env["SHOTS_DIR"];
const SIZES = [
  { size: "phone", use: { viewport: PHONE, hasTouch: true, isMobile: true } },
  { size: "desktop", use: { viewport: DESKTOP, hasTouch: false, isMobile: false } },
];

/** Saves the state the page is in as a picture and notes beside it what does not fit. */
async function picture(page: Page, folder: string, name: string): Promise<void> {
  await page.screenshot({ path: join(folder, `${name}.png`), fullPage: true });
  const problems = await misfits(page);
  if (problems.length > 0) writeFileSync(join(folder, `${name}.misfits.txt`), `${problems.join("\n")}\n`);
}

for (const language of LANGUAGE_IDS) {
  for (const { size, use } of SIZES) {
    test.describe(`pictures in ${language} on a ${size}`, () => {
      test.skip(({ traits }) => SHOTS_DIR === undefined || traits.project !== "desktop-chromium", "on request");
      test.use({ ...use, locale: LOCALES[language] });

      describeTours((tour) => {
        test("is pictured", async ({ page, traits }) => {
          test.slow();
          const folder = join(SHOTS_DIR ?? "", language);
          mkdirSync(folder, { recursive: true });
          let taken = 0;
          const visit = async (state: string): Promise<void> => {
            taken += 1;
            const slug = state.replaceAll(/[^a-z0-9]+/g, "-");
            const at = `${TOURS.indexOf(tour) + 1}-${String(taken).padStart(2, "0")}`;
            await picture(page, folder, `${size}-${at}-${slug}`);
          };
          await tour.walk({ page, traits, language, visit });
          expect(taken).toBeGreaterThan(0);
        });
      });
    });
  }
}
