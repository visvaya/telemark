/** The screens a history entry can name: the kind of every screen of the game. */
const HISTORY_SCREENS = [
  "menu",
  "hills",
  "hill",
  "outfit",
  "howto",
  "install",
  "about",
  "privacy",
  "more",
  "settings",
  "replays",
  "replay-full",
  "jump",
  "contest-setup",
  "contest-resume",
  "contest-replace",
  "contest-leave",
  "rival-edit",
  "rival-outfit",
  "team-edit",
  "contest",
  "contest-table",
  "contest-jump",
  "cup-standings",
  "cup-end",
  "challenge",
  "challenge-jump",
  "rooms",
] as const;

export type HistoryScreen = (typeof HISTORY_SCREENS)[number];

/** What a history entry carries: the screen it belongs to and how many screens deep from the main menu it is. */
export interface BackHistoryState {
  readonly screen: HistoryScreen;
  readonly depth: number;
}

/** The history entry for a screen at this depth; the menu is at depth 0 and each screen opened from one deeper. */
export function historyState(screen: HistoryScreen, depth: number): BackHistoryState {
  return { screen, depth };
}

/** The entry under the menu's own: a back that lands there still has the game open. */
export const BASE_ENTRY = historyState("menu", -1);

const isHistoryScreen = (value: unknown): value is HistoryScreen => HISTORY_SCREENS.some((name) => name === value);

/** Reads the state of a history entry; null when it is missing or not one of the game's own. */
export function readHistoryState(value: unknown): BackHistoryState | null {
  if (typeof value !== "object" || value === null) return null;
  const screen: unknown = Reflect.get(value, "screen");
  const depth: unknown = Reflect.get(value, "depth");
  if (!isHistoryScreen(screen)) return null;
  if (typeof depth !== "number" || !Number.isInteger(depth) || depth < BASE_ENTRY.depth) return null;
  return { screen, depth };
}

/** What a popstate does on the screen shown: the same as its own back action, or a correction of the history. */
export type BackMove =
  /** The jump screen: open or close its menu; the jump's own entry belongs at this depth, above the one landed on. */
  | { readonly kind: "escape"; readonly depth: number }
  /** Show the screen named by the entry behind, at its depth. */
  | { readonly kind: "go"; readonly screen: HistoryScreen; readonly depth: number }
  /** A back landed under the menu's entry: show the menu, whose entry belongs above this one. */
  | { readonly kind: "stay" }
  /** Landing on the entry of the screen already shown: nothing to do. */
  | { readonly kind: "ignore" }
  /** An entry this many levels ahead of the screen (forward over a visit already left): step back over it. */
  | { readonly kind: "stale"; readonly ahead: number };

/**
 * What back does, from the screen shown and the state of the history entry landed on. The jump screen keeps its
 * jump and works its menu; every other screen goes to the entry behind it, never to an entry ahead, and the menu
 * stays open.
 */
export function backMove(
  current: { readonly screen: HistoryScreen; readonly depth: number },
  state: unknown,
): BackMove {
  const landed = readHistoryState(state);
  if (landed === null) return { kind: "ignore" };
  if (landed.depth >= current.depth) {
    return landed.depth === current.depth && landed.screen === current.screen
      ? { kind: "ignore" }
      : { kind: "stale", ahead: landed.depth - current.depth };
  }
  if (
    current.screen === "jump" ||
    current.screen === "contest-jump" ||
    current.screen === "challenge-jump" ||
    current.screen === "rooms"
  ) {
    return { kind: "escape", depth: landed.depth + 1 };
  }
  if (landed.depth === BASE_ENTRY.depth) return { kind: "stay" };
  return { kind: "go", screen: landed.screen, depth: landed.depth };
}

/** Whether the screen shows the competition being run between its jumps. */
const showsRun = (screen: HistoryScreen | undefined): boolean =>
  screen === "contest" || screen === "cup-standings" || screen === "cup-end";

/**
 * How showing another screen changes the history, with the depth of its entry: a new entry, the same one, or a
 * step back to an entry already there. `below` is the screen of the entry under the one shown, if it is known.
 */
export function showMove(
  previous: HistoryScreen,
  next: HistoryScreen,
  depth: number,
  below: HistoryScreen | undefined,
): { readonly kind: "push" | "replace" | "return"; readonly depth: number } {
  // Deeper than 0 there is an entry under the screen shown for the menu; at 0 the page is on it already.
  if (next === "menu") return { kind: depth > 0 ? "return" : "replace", depth: 0 };
  if (next === previous) return { kind: "replace", depth };
  // The full-shelf screen after a finished jump takes the jump's entry: a back must never reopen that jump as a
  // new one, and leaving it goes as its own "do not save" does, past the jump.
  if (next === "replay-full" && previous === "jump") return { kind: "replace", depth };
  // The board after one of its jumps, the cup standings or the end of a cup takes their place: a back must never
  // show those screens with the run that has moved on. A step back only onto a board: a cup read from a file in the
  // setup has the setup under it, which stays.
  if (next === "contest" && (previous === "contest-jump" || previous === "cup-standings" || previous === "cup-end")) {
    return below === next ? { kind: "return", depth: depth - 1 } : { kind: "replace", depth };
  }
  // A competition begun or gone on with from a question asked over a screen of the run takes that screen's entry: a
  // back must not find it there with another run on it.
  if (previous === "contest-replace" && showsRun(next) && showsRun(below)) return { kind: "return", depth: depth - 1 };
  // Whatever follows the replace question takes its entry: a back returns to the setup under it, never to a
  // question about a save that is gone.
  if (previous === "contest-replace") return { kind: "replace", depth };
  // A new setup opened over the resume screen takes its entry, or steps back to the same setup lying under it: a
  // back leaves the setup, not for the screen that led into it.
  if (next === "contest-setup" && previous === "contest-resume") {
    return below === next ? { kind: "return", depth: depth - 1 } : { kind: "replace", depth };
  }
  // The podium after the final standings takes the standings' entry: the cup's board stays under them.
  if (next === "cup-end" && previous === "cup-standings") return { kind: "replace", depth };
  // The challenge after one of its jumps or a replay opened there: back to the entry it was left from, or in place
  // of the jump, which a back must not open again.
  if (next === "challenge" && (previous === "challenge-jump" || previous === "jump")) {
    return below === "challenge" ? { kind: "return", depth: depth - 1 } : { kind: "replace", depth };
  }
  return { kind: "push", depth: depth + 1 };
}

/**
 * The depth a screen left for the hills list steps back to: the nearest list below it when there is one (a jump
 * stands between them), or the screen just below when the jump was opened from elsewhere. The finished jump is
 * never left under the list for the next back to reopen.
 */
export function hillsDepthBelow(entries: readonly (HistoryScreen | undefined)[], depth: number): number {
  for (let at = depth - 1; at >= 0; at--) {
    if (entries[at] === "hills") return at;
  }
  return depth - 1;
}
