import { createElement, createRef } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { entryBytes, type ShelfEntry, type ShelfKind } from "../storage/replay-shelf";
import { formatDistance, formatSize } from "./number-text";
import { ReplayList, replayName } from "./replay-list";
import { ReplayDeleteScreen } from "./replays-screen";
import { UI_TEXT } from "../text/ui-text";

const ORIGINAL_TZ = process.env["TZ"];

const entry = (id: string, dateIso: string, fell = false): ShelfEntry => ({
  id,
  kind: "recent",
  hill: { id: "own-3", name: "Practice", kPointM: 90 },
  dateIso,
  result: { distanceM: 96.5, points: 118.5, fell },
  newRecord: false,
  engineRevision: 1,
  replay: { kind: "own", seed: 7, inputs: "" },
});

const list = (entries: readonly ShelfEntry[]): string =>
  renderToStaticMarkup(
    createElement(ReplayList, {
      shelf: entries,
      selected: new Set<string>(),
      note: null,
      folded: new Set<ShelfKind>(),
      onFold: () => undefined,
      onToggle: () => undefined,
      onWatch: () => undefined,
      onKeep: () => undefined,
    }),
  );

describe("a replay's row", () => {
  afterEach(() => {
    process.env["TZ"] = ORIGINAL_TZ;
  });

  it("shows its day and time and its size, so two jumps of one session look apart", () => {
    process.env["TZ"] = "UTC";
    const early = entry("one", "2026-10-20T08:05:00.000Z");
    const late = entry("two", "2026-10-20T08:06:00.000Z");
    const shown = list([early, late]);
    expect(shown).toContain("20.10.2026\u00a008:05");
    expect(shown).toContain("20.10.2026\u00a008:06");
    expect(shown).toContain(formatSize(entryBytes(early)));
    expect(shown).not.toEqual(list([early, early]));
  });
});

describe("the question before deleting a replay", () => {
  it("says that the jump was a fall", () => {
    const fallen = entry("fallen", "2026-10-20T08:05:00.000Z", true);
    const shown = renderToStaticMarkup(
      createElement(ReplayDeleteScreen, {
        entries: [fallen],
        used: "1,0\u00a0KB",
        budget: "5,0\u00a0MB",
        headingRef: createRef<HTMLHeadingElement>(),
        onConfirm: () => undefined,
        onCancel: () => undefined,
      }),
    );
    expect(shown).toContain(UI_TEXT.replays.distance(formatDistance(96.5, false), true));
    expect(shown).toContain("upadek");
  });

  it("is a group named by its heading and described by its warning", () => {
    const shown = renderToStaticMarkup(
      createElement(ReplayDeleteScreen, {
        entries: [entry("one", "2026-10-20T08:05:00.000Z")],
        used: "1,0\u00a0KB",
        budget: "5,0\u00a0MB",
        headingRef: createRef<HTMLHeadingElement>(),
        onConfirm: () => undefined,
        onCancel: () => undefined,
      }),
    );
    expect(shown).toContain(
      '<div class="replay-delete" role="group" aria-labelledby="replay-delete-title" aria-describedby="replay-delete-note">',
    );
    expect(shown).toContain(
      `<h2 id="replay-delete-title" class="screen-subtitle replay-delete-title">${UI_TEXT.replays.deleteTitle(1, false)}</h2>`,
    );
    expect(shown).toContain(`<p id="replay-delete-note" class="note">${UI_TEXT.replays.deleteNote}</p>`);
  });
});

describe("two jumps on one hill", () => {
  afterEach(() => {
    process.env["TZ"] = ORIGINAL_TZ;
  });

  it("tell apart their day and time in the tick, the keep button and the deletion list", () => {
    process.env["TZ"] = "UTC";
    const early = entry("one", "2026-10-20T08:05:00.000Z");
    const late = entry("two", "2026-10-20T08:06:00.000Z");
    const shown = list([early, late]);
    const name = replayName(early);
    for (const [item, time] of [
      [early, "20.10.2026\u00a008:05"],
      [late, "20.10.2026\u00a008:06"],
    ] as const) {
      const spoken = `${name}, ${time}`;
      expect(shown).toContain(`aria-label="${UI_TEXT.replays.select(spoken)}"`);
      expect(shown).toContain(`aria-label="${UI_TEXT.replays.rowAction(UI_TEXT.replays.keep, spoken)}"`);
      expect(item).toBeDefined();
    }
    expect(shown).toContain(`<span class="replay-open-name">${name}</span>`);
    const question = renderToStaticMarkup(
      createElement(ReplayDeleteScreen, {
        entries: [early, late],
        used: "1,0\u00a0KB",
        budget: "5,0\u00a0MB",
        headingRef: createRef<HTMLHeadingElement>(),
        onConfirm: () => undefined,
        onCancel: () => undefined,
      }),
    );
    const items = [...question.matchAll(/<li>(.*?)<\/li>/gu)].map((match) => match[1]);
    expect(items).toHaveLength(2);
    expect(items[0]).toContain("20.10.2026\u00a008:05");
    expect(items[1]).toContain("20.10.2026\u00a008:06");
  });
});
