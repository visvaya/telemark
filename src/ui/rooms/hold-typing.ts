import { typingGoesOnUntil } from "./room-jump";

/** How long after the jump opens keys are kept from it at most: a start key pressed again and again must start. */
const HOLD_LIMIT_MS = 4000;

/**
 * Keeps keys from the jump until a second passes without one, so that what was being typed does not start it.
 * Escape and Tab keep working. Returns what stops it.
 */
export function holdTyping(): () => void {
  const openedAtMs = performance.now();
  let until = openedAtMs + 1000;
  const stop = () => globalThis.removeEventListener("keydown", onKey, true);
  const onKey = (event: KeyboardEvent) => {
    if (event.key === "Escape" || event.key === "Tab") return;
    const next = typingGoesOnUntil(until, event.timeStamp, openedAtMs + HOLD_LIMIT_MS);
    if (next === null) {
      stop();
      return;
    }
    until = next;
    event.preventDefault();
    event.stopPropagation();
  };
  globalThis.addEventListener("keydown", onKey, true);
  return stop;
}
