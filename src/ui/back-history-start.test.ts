import { afterEach, describe, expect, it, vi } from "vitest";
import type { Screen } from "./app-screen";
import { startHistory } from "./back-history-start";

const MENU: Screen = { kind: "menu" };

describe("the history at the first load", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("goes back only once to a reload's entry when React strict mode starts it again", () => {
    const calls: string[] = [];
    vi.stubGlobal("history", {
      go: (delta: number) => calls.push(`go:${delta}`),
      replaceState: () => calls.push("replace"),
      pushState: () => calls.push("push"),
    });
    const entry = { screen: "jump", depth: 2 } as const;
    const first = startHistory(MENU, entry, true);
    expect(calls).toEqual(["go:-2"]);
    expect(first.pending).toBe(0);
    const second = startHistory(MENU, entry, first.pending === null);
    expect(calls).toEqual(["go:-2"]);
    expect(second.pending).toBe(0);
  });
});
