import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OWN_HILLS, type HillChoice } from "../game/hill-choice";
import type { HillRecord } from "../storage/save-data";
import { UI_TEXT } from "../text/ui-text";
import { formatDistance } from "./number-text";
import { HillDetailsScreen, TrainingScreen, type TrainingFiles } from "./training-screen";
import { clampPage, pageCount, pageHills, shownHill } from "./training-hills";

const BASE = OWN_HILLS[0];
if (BASE === undefined) throw new Error("the game has no own hill");
const hill = (id: string, source: HillChoice["source"], name = `Hill ${id}`, kPointM = 90): HillChoice => ({
  ...BASE,
  id,
  source,
  name,
  kPointM,
  country: "PL",
});

const HILLS = Array.from({ length: 23 }, (_, index) =>
  hill(`own-${index + 1}`, "own", `Hill ${index + 1}`, 50 + index * 5),
);
const ORIGINAL = Array.from({ length: 12 }, (_, index) =>
  hill(`original-${index + 1}`, "original", `Original ${index + 1}`, 70 + index * 5),
);

const FILES: TrainingFiles = {
  gameFiles: {},
  originalCount: 0,
  filesRemembered: true,
  onChooseFiles: () => Promise.resolve(null),
  onForgetFiles: () => Promise.resolve(true),
};

const RECORD: HillRecord = { distanceM: 96.5, points: 120, dateIso: "2026-10-20T08:00:00.000Z", holder: 1 };

/** The training screen with the given width: a phone below 768 px, a computer with a keyboard from 768 px. */
function listScreen({
  hills = HILLS,
  records = {},
  pages = { own: 0, original: 0 },
  lastHillId = null,
  desk = false,
  recordIds = new Set<string>(),
}: {
  hills?: readonly HillChoice[];
  records?: Readonly<Record<string, HillRecord>>;
  pages?: { own: number; original: number };
  lastHillId?: string | null;
  desk?: boolean;
  recordIds?: ReadonlySet<string>;
} = {}): string {
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: desk && query.includes("min-width") }));
  return renderToStaticMarkup(
    createElement(TrainingScreen, {
      hills,
      records,
      onPick: () => undefined,
      recordReplays: { hillIds: recordIds, onWatch: () => null },
      onBack: () => undefined,
      focusOnEntry: false,
      pages,
      onPage: () => undefined,
      lastHillId,
      onLastHill: () => undefined,
      focusHillId: null,
      onFocusHillDone: () => undefined,
      onOpenHill: () => undefined,
      files: FILES,
    }),
  );
}

function detailScreen(record: HillRecord | undefined, recordIds: ReadonlySet<string> = new Set()): string {
  return renderToStaticMarkup(
    createElement(HillDetailsScreen, {
      hill: HILLS[0] ?? hill("own-1", "own"),
      record,
      recordReplays: { hillIds: recordIds, onWatch: () => null },
      onPick: () => undefined,
      onBack: () => undefined,
      focusOnEntry: false,
    }),
  );
}

describe("the pages of the training list", () => {
  it("hold ten hills each: first, middle and last page", () => {
    expect(pageCount(23)).toBe(3);
    expect(pageHills(HILLS, 0).map((h) => h.id)).toEqual(HILLS.slice(0, 10).map((h) => h.id));
    expect(pageHills(HILLS, 1).map((h) => h.id)).toEqual(HILLS.slice(10, 20).map((h) => h.id));
    expect(pageHills(HILLS, 2).map((h) => h.id)).toEqual(HILLS.slice(20).map((h) => h.id));
    expect(clampPage(9, 23)).toBe(2);
    expect(clampPage(-1, 23)).toBe(0);
  });

  it("take one page when the group has at most ten hills", () => {
    const few = HILLS.slice(0, 7);
    expect(pageCount(few.length)).toBe(1);
    expect(pageHills(few, 0)).toEqual(few);
    expect(pageHills(few, 5)).toEqual(few);
    const shown = listScreen({ hills: few });
    expect(shown).toContain(UI_TEXT.screenBar.event(1, 1));
    expect(shown).toContain(
      `<button type="button" class="hill-page-button" aria-disabled="true">${UI_TEXT.hills.previous}`,
    );
    expect(shown).toContain(
      `<button type="button" class="hill-page-button" aria-disabled="true">${UI_TEXT.hills.next}`,
    );
  });

  it("show the first page with its ten hills and the last with the remainder", () => {
    const first = listScreen();
    expect(first).toContain("Hill 1");
    expect(first).toContain("Hill 10");
    expect(first).not.toContain(">Hill 11<");
    expect(first).toContain(UI_TEXT.screenBar.event(1, 3));
    const last = listScreen({ pages: { own: 2, original: 0 } });
    expect(last).toContain("Hill 21");
    expect(last).toContain("Hill 23");
    expect(last).not.toContain(">Hill 20<");
    expect(last).toContain(UI_TEXT.screenBar.event(3, 3));
  });
});

describe("the details of a hill", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("show the K point, the record, the jumper and the jump, with the record's replay when there is one", () => {
    const shown = detailScreen(RECORD, new Set([HILLS[0]?.id ?? ""]));
    expect(shown).toContain(UI_TEXT.hills.kPointLabel);
    expect(shown).toContain("50\u00a0m");
    expect(shown).toContain(UI_TEXT.screenBar.record);
    expect(shown).toContain(UI_TEXT.competition.distance(formatDistance(96.5, false)));
    expect(shown).toContain(UI_TEXT.competition.playerName(1));
    expect(shown).toContain(UI_TEXT.challenge.jump);
    expect(shown).toContain(UI_TEXT.hills.recordReplay);
    expect(shown).toContain(UI_TEXT.back);
  });

  it("say there is no record, and offer no replay of one", () => {
    const shown = detailScreen(undefined);
    expect(shown).toContain(UI_TEXT.hills.noRecord);
    expect(shown).not.toContain(UI_TEXT.hills.recordReplay);
    expect(shown).toContain(UI_TEXT.challenge.jump);
  });
});

describe("the status of the files picker", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("stays mounted while it has nothing to say, on the list and on a computer", () => {
    for (const desk of [false, true]) {
      expect(listScreen({ desk })).toContain('<p class="note" role="status"></p>');
    }
  });
});

describe("the groups of hills", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("show the hills of DSJ2 as a second group with its own heading and pages", () => {
    const shown = listScreen({ hills: [...HILLS, ...ORIGINAL], pages: { own: 0, original: 1 } });
    expect(shown).toContain(`<section class="hill-group" aria-label="${UI_TEXT.hills.own}">`);
    expect(shown).toContain(`<section class="hill-group" aria-label="${UI_TEXT.hills.original}">`);
    expect(shown).toContain(`<h2 class="hill-group-title">${UI_TEXT.hills.original}</h2>`);
    expect(shown).toContain(UI_TEXT.screenBar.event(1, 3));
    expect(shown).toContain(UI_TEXT.screenBar.event(2, 2));
    expect(shown).toContain("Original 11");
    expect(shown).toContain("Original 12");
    expect(shown).not.toContain(">Original 10<");
  });

  it("pick the last hill when it stands on the page, else the first, for the computer's details", () => {
    expect(shownHill(HILLS.slice(0, 10), "own-5")?.id).toBe("own-5");
    expect(shownHill(HILLS.slice(0, 10), "own-20")?.id).toBe("own-1");
    const desk = listScreen({ desk: true, hills: [...HILLS, ...ORIGINAL], lastHillId: "original-3" });
    expect(desk).toContain(UI_TEXT.hills.columnHill);
    expect(desk).toContain(UI_TEXT.hills.kPointLabel);
    expect(desk).toContain(UI_TEXT.screenBar.record);
    expect(desk).toContain(UI_TEXT.hills.selected);
    expect(desk).toContain("Original 3");
    expect(desk).toContain(UI_TEXT.back);
  });
});

describe("the computer's first hill", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("has the only row of the Tab key and the details beside it", () => {
    const shown = listScreen({
      desk: true,
      records: { [HILLS[0]?.id ?? ""]: RECORD },
      recordIds: new Set([HILLS[0]?.id ?? ""]),
    });
    expect(shown).toMatch(/<button[^>]*class="[^"]*training-hill-desk[^"]*"[^>]*tabindex="0"[^>]*>.*?Hill 1/su);
    expect(shown).toMatch(/<button[^>]*class="[^"]*training-hill-desk[^"]*"[^>]*tabindex="-1"[^>]*>.*?Hill 2/su);
    expect(shown).toContain(UI_TEXT.hills.recordReplay);
  });

  it("shows in the bottom bar the record of the selected hill, with its name", () => {
    const second = HILLS[1];
    if (second === undefined) throw new Error("no second hill");
    const called = { ...RECORD, distanceM: 88.5, holder: "Ala" };
    const shown = listScreen({
      desk: true,
      records: { [second.id]: called },
      lastHillId: second.id,
    });
    expect(shown).toContain('<span class="screen-bar-value">Hill 2 K55, 88,50\u00a0m, Ala</span>');
  });
});
