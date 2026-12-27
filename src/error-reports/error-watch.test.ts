import { describe, expect, it, vi } from "vitest";
import { errorWatch } from "./error-watch";

function watched() {
  const page = new EventTarget();
  let now = 1000;
  const watch = errorWatch(page, () => now++);
  const throwError = (error: unknown) => page.dispatchEvent(Object.assign(new Event("error"), { error }));
  const reject = (reason: unknown) => page.dispatchEvent(Object.assign(new Event("unhandledrejection"), { reason }));
  return { watch, throwError, reject };
}

describe("the errors of the page", () => {
  it("are kept with their time and screen until they are taken", () => {
    const { watch, throwError, reject } = watched();
    const [first, second] = [new Error("first"), new TypeError("second")];
    expect(watch.failed()).toBe(false);
    throwError(first);
    watch.setScreen("menu");
    reject(second);

    expect(watch.failed()).toBe(true);
    expect(watch.take()).toEqual([
      { error: first, atMs: 1000, screen: "start" },
      { error: second, atMs: 1001, screen: "menu" },
    ]);
    expect(watch.take()).toEqual([]);
    expect(watch.failed()).toBe(true);
  });

  it("are only errors: a script of another origin or a thrown text says nothing to report", () => {
    const { watch, throwError, reject } = watched();
    throwError(null);
    reject("no");
    expect(watch.failed()).toBe(false);
    expect(watch.take()).toEqual([]);
  });

  it("are kept once each, and only the first few", () => {
    const { watch, throwError } = watched();
    const repeated = new Error("again");
    throwError(repeated);
    throwError(repeated);
    for (let i = 0; i < 20; i += 1) throwError(new Error(`one of many ${i}`));
    const taken = watch.take();
    expect(taken).toHaveLength(5);
    expect(taken[0]?.error).toBe(repeated);
    expect(taken[1]?.error.message).toBe("one of many 0");
  });

  it("are told to whoever listens, until it stops", () => {
    const { watch, throwError } = watched();
    const heard = vi.fn<() => void>();
    const stop = watch.subscribe(heard);
    throwError(new Error("heard"));
    stop();
    throwError(new Error("not heard"));
    expect(heard).toHaveBeenCalledTimes(1);
  });
});
