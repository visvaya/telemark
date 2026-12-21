/** The screens a history entry can name: the kind of every screen of the game. */
export type HistoryScreen =
  | "menu"
  | "hills"
  | "outfit"
  | "howto"
  | "install"
  | "about"
  | "settings"
  | "replays"
  | "jump"
  | "contest-setup"
  | "contest"
  | "contest-jump"
  | "cup-standings"
  | "cup-end";

/** What a history entry carries: the screen it belongs to and how many screens deep from the main menu it is. */
export interface BackHistoryState {
  readonly screen: HistoryScreen;
  readonly depth: number;
}

/** The history entry for a screen at this depth; the menu is at depth 0 and each screen opened from one deeper. */
export function historyState(screen: HistoryScreen, depth: number): BackHistoryState {
  return { screen, depth };
}

const HISTORY_SCREENS: ReadonlySet<string> = new Set<HistoryScreen>([
  "menu",
  "hills",
  "outfit",
  "howto",
  "install",
  "about",
  "settings",
  "replays",
  "jump",
  "contest-setup",
  "contest",
  "contest-jump",
  "cup-standings",
  "cup-end",
]);

const isHistoryScreen = (value: string): value is HistoryScreen => HISTORY_SCREENS.has(value);

/** Reads the state of a history entry; null when it is missing or not one of the game's own. */
export function readHistoryState(value: unknown): BackHistoryState | null {
  if (typeof value !== "object" || value === null) return null;
  const screen: unknown = Reflect.get(value, "screen");
  const depth: unknown = Reflect.get(value, "depth");
  if (typeof screen !== "string" || !isHistoryScreen(screen)) return null;
  if (typeof depth !== "number" || !Number.isInteger(depth) || depth < 0) return null;
  return { screen, depth };
}

/** What a popstate does on the screen shown: the same as its own back action, or a correction of the history. */
export type BackMove =
  /** The jump screen: act as Escape, the menu opens or closes, and keep the jump's own entry. */
  | { readonly kind: "escape" }
  /** Show the screen named by the entry behind, at its depth. */
  | { readonly kind: "go"; readonly screen: HistoryScreen }
  /** The menu heard its own entry behind: stay, and put its entry back above the one under it. */
  | { readonly kind: "stay" }
  /** Landing on the entry of the screen already shown: nothing to do. */
  | { readonly kind: "ignore" }
  /** The entry ahead of the screen (forward over a visit already left): step back to the screen's own entry. */
  | { readonly kind: "stale" };

/**
 * What back does, from the screen shown and the state of the history entry landed on. The jump screen keeps its
 * jump and toggles its menu; every other screen goes to the entry behind it, never to an entry ahead, and the menu
 * stays open with its own entry kept under it.
 */
export function backMove(
  current: { readonly screen: HistoryScreen; readonly depth: number },
  state: unknown,
): BackMove {
  if (current.screen === "jump" || current.screen === "contest-jump") return { kind: "escape" };
  const landed = readHistoryState(state);
  if (landed === null) return { kind: "ignore" };
  if (current.screen === "menu") {
    return landed.screen === "menu" && landed.depth === 0 ? { kind: "stay" } : { kind: "stale" };
  }
  if (landed.depth < current.depth) return { kind: "go", screen: landed.screen };
  if (landed.depth === current.depth && landed.screen === current.screen) return { kind: "ignore" };
  return { kind: "stale" };
}
