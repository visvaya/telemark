// Fails the test that printed an unexpected console.error or console.warn: such output only scrolls past in a
// test log, so nobody reads it (React warnings, errors caught and logged). A test that expects the output replaces
// the implementation itself (`vi.spyOn(console, "warn").mockImplementation(...)`) and asserts on the spy.
// Loaded for every test through `setupFiles` in vite.config.ts.
import { afterEach, beforeEach, type MockInstance, vi } from "vitest";

const GUARDED_METHODS = ["error", "warn"] as const;

type Printed = { method: string; text: string };

const printed: Printed[] = [];
// The spies of the running test, kept so they are restored even after the test restored them itself.
const spies: MockInstance[] = [];

beforeEach(() => {
  printed.length = 0;
  spies.length = 0;
  for (const method of GUARDED_METHODS) {
    const spy = vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
      printed.push({ method, text: args.map(String).join(" ") });
    });
    spies.push(spy);
  }
});

afterEach(() => {
  // Restore before throwing, so a failed test leaves no spy behind for the rest of the file.
  for (const spy of spies) spy.mockRestore();
  if (printed.length > 0) {
    const lines = printed.map((entry) => `console.${entry.method}: ${entry.text}`).join("\n");
    throw new Error(`unexpected console output (replace the implementation in the test if it is expected):\n${lines}`);
  }
});
