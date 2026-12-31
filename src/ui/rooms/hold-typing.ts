import { typingGoesOnUntil } from "./room-jump";

/**
 * Keeps keys from the jump until a second passes without one, so that what was being typed does not start it.
 * Escape and Tab keep working. Returns what stops it.
 */
export function holdTyping(): () => void {
  let until = performance.now() + 1000;
  const stop = () => globalThis.removeEventListener("keydown", onKey, true);
  const onKey = (event: KeyboardEvent) => {
    if (event.key === "Escape" || event.key === "Tab") return;
    const next = typingGoesOnUntil(until, event.timeStamp);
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
