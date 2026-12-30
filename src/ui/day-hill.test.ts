import { afterEach, describe, expect, it, vi } from "vitest";
import { DAY_MS, dayAt, hillOfDay } from "../challenge/challenge-day";
import { watchDayHill, type DayPage } from "./day-hill";

describe("the hill of the day in the menu", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("changes when the UTC day changes while the menu stays open", () => {
    vi.useFakeTimers();
    let now = Date.UTC(2026, 11, 29, 23, 59, 59);
    const shown: string[] = [];
    const page: DayPage = {
      visibilityState: "hidden",
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    };
    const stop = watchDayHill(
      () => now,
      (hill) => shown.push(hill.id),
      page,
    );
    expect(dayAt(now)).toBe("2026-12-29");
    now += 1000;
    vi.advanceTimersByTime(1000);
    expect(shown).toEqual([hillOfDay(now).id]);
    expect(shown[0]).not.toBe(hillOfDay(now - DAY_MS).id);
    stop();
  });

  it("changes when the page becomes visible again on another day", () => {
    vi.useFakeTimers();
    let now = Date.UTC(2026, 11, 29, 12, 0, 0);
    let visibility: "hidden" | "visible" = "hidden";
    const listeners = new Map<string, () => void>();
    const page: DayPage = {
      get visibilityState() {
        return visibility;
      },
      addEventListener: (name, run) => listeners.set(name, run),
      removeEventListener: (name) => {
        listeners.delete(name);
      },
    };
    const shown: string[] = [];
    const stop = watchDayHill(
      () => now,
      (hill) => shown.push(hill.id),
      page,
    );
    now += DAY_MS;
    listeners.get("visibilitychange")?.();
    expect(shown).toEqual([]);
    visibility = "visible";
    listeners.get("visibilitychange")?.();
    expect(shown).toEqual([hillOfDay(now).id]);
    stop();
    expect(listeners.size).toBe(0);
  });
});
