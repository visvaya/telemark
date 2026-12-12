import { expect, test, vi } from "vitest";

test("every test runs with console.error and console.warn collected by the guard", () => {
  expect(vi.isMockFunction(console.error)).toBe(true);
  expect(vi.isMockFunction(console.warn)).toBe(true);
});

test("a test that expects console output replaces the guard's collector with its own", () => {
  const spy = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  console.warn("expected");
  expect(spy).toHaveBeenCalledWith("expected");
});

test("a test that restores the console itself still ends cleanly", () => {
  vi.restoreAllMocks();
  expect(vi.isMockFunction(console.error)).toBe(false);
});

test.fails("a test that prints an unexpected console.error fails", () => {
  console.error("unexpected");
  // The test body passes; the guard's afterEach is what fails it.
  expect(vi.isMockFunction(console.error)).toBe(true);
});
