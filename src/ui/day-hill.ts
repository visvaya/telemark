import { DAY_MS, hillOfDay } from "../challenge/challenge-day";
import type { HillSpec } from "../hills/hill-spec";

/** What the watch needs of the page: its visibility and the listener for changes of it. */
export interface DayPage {
  readonly visibilityState: DocumentVisibilityState;
  addEventListener(type: "visibilitychange", listener: () => void): void;
  removeEventListener(type: "visibilitychange", listener: () => void): void;
}

/**
 * Watches for a new UTC day: tells the caller the moment at the next midnight and whenever the page comes back
 * into view. The clock and the page come as parameters so the waiting can be tested as it is.
 */
export function watchDayHill(
  clock: () => number,
  onChange: (hill: HillSpec) => void,
  page: DayPage = document,
): () => void {
  let timer: ReturnType<typeof setTimeout>;
  const schedule = () => {
    timer = setTimeout(
      () => {
        onChange(hillOfDay(clock()));
        schedule();
      },
      DAY_MS - (((clock() % DAY_MS) + DAY_MS) % DAY_MS),
    );
  };
  const onVisible = () => {
    if (page.visibilityState === "visible") onChange(hillOfDay(clock()));
  };
  schedule();
  page.addEventListener("visibilitychange", onVisible);
  return () => {
    clearTimeout(timer);
    page.removeEventListener("visibilitychange", onVisible);
  };
}
