import type { Screen } from "./app-screen";
import { BASE_ENTRY, historyState, type BackHistoryState, type HistoryScreen } from "./back-history";

/** What the history holds right after the first load, before any screen changes it. */
export interface HistoryStart {
  readonly current: Screen;
  readonly depth: number;
  readonly entries: readonly HistoryScreen[];
  readonly pending: number | null;
  readonly owed: boolean;
}

/**
 * Sets up the history on the first load: the menu's entry, and the screen a link opened above it. A reload deeper
 * in the game goes back to the screen's entry once, also when React calls the effect again while that step waits.
 */
export function startHistory(initial: Screen, entry: BackHistoryState | null, canGoBack: boolean): HistoryStart {
  if (entry === null) {
    globalThis.history.replaceState(BASE_ENTRY, "");
    globalThis.history.pushState(historyState("menu", 0), "");
    const linked = initial.kind !== "menu";
    if (linked) globalThis.history.pushState(historyState(initial.kind, 1), "");
    return {
      current: linked ? initial : { kind: "menu" },
      depth: linked ? 1 : 0,
      entries: linked ? ["menu", initial.kind] : ["menu"],
      pending: null,
      owed: false,
    };
  }
  if (entry.depth > 0) {
    // A reload deeper in the game starts on the menu again: go back to its entry.
    if (canGoBack) globalThis.history.go(-entry.depth);
    return { current: initial, depth: 0, entries: [], pending: 0, owed: false };
  }
  // The entry at the menu's depth names the menu again, whatever screen a back over several entries left there.
  if (entry.depth === 0) globalThis.history.replaceState(historyState("menu", 0), "");
  return { current: initial, depth: 0, entries: [], pending: null, owed: entry.depth === BASE_ENTRY.depth };
}
