import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "../storage/save-data";
import { addVisitCounter, countsVisits, VISIT_COUNTER } from "./visit-counter";

describe("countsVisits", () => {
  it("counts on the published address while the player leaves it on", () => {
    expect(DEFAULT_SETTINGS.countVisits).toBe(true);
    expect(countsVisits(VISIT_COUNTER.PUBLISHED_HOSTNAME, true)).toBe(true);
  });

  it("does not count when the player turned it off", () => {
    expect(countsVisits(VISIT_COUNTER.PUBLISHED_HOSTNAME, false)).toBe(false);
  });

  it("never counts a copy anywhere else, so tests and development report nothing", () => {
    for (const hostname of [
      "localhost",
      "127.0.0.1",
      "",
      "example.workers.dev",
      "telemark.visvaya.workers.dev.example",
    ]) {
      expect(countsVisits(hostname, true), hostname).toBe(false);
    }
  });
});

describe("addVisitCounter", () => {
  it("adds Cloudflare's script as a module with the site's token", () => {
    const created = { type: "", src: "", attributes: new Map<string, string>() };
    const appended: unknown[] = [];
    addVisitCounter({
      createElement: () => ({
        set type(value: string) {
          created.type = value;
        },
        set src(value: string) {
          created.src = value;
        },
        setAttribute: (name: string, value: string) => created.attributes.set(name, value),
      }),
      body: { appendChild: (element) => appended.push(element) },
    });
    expect(appended).toHaveLength(1);
    expect(created.type).toBe("module");
    expect(created.src).toBe("https://static.cloudflareinsights.com/beacon.min.js");
    expect(JSON.parse(created.attributes.get("data-cf-beacon") ?? "null")).toEqual({
      token: "a4ffe9422e08431d883abd2b2c99cfd1",
    });
  });
});
