import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "../storage/save-data";
import { addVisitCounter, countsVisits, VISIT_COUNTER } from "./visit-counter";

const PERSON = {
  hostname: VISIT_COUNTER.PUBLISHED_HOSTNAME,
  userAgent:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36 Edg/140.0.0.0",
  webdriver: false,
};

describe("countsVisits", () => {
  it("counts on the published address while the player leaves it on", () => {
    expect(DEFAULT_SETTINGS.countVisits).toBe(true);
    expect(countsVisits(PERSON, true)).toBe(true);
  });

  it("does not count when the player turned it off", () => {
    expect(countsVisits(PERSON, false)).toBe(false);
  });

  it("never counts a copy anywhere else, so tests and development report nothing", () => {
    const elsewhere = ["localhost", "127.0.0.1", "", "example.workers.dev", "telemark.visvaya.workers.dev.example"];
    expect(elsewhere.filter((hostname) => countsVisits({ ...PERSON, hostname }, true))).toEqual([]);
  });

  it("does not count an automated browser", () => {
    expect(countsVisits({ ...PERSON, webdriver: true }, true)).toBe(false);
    const robots = [
      "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
      "Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)",
      "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/140.0.0.0 Safari/537.36",
      "Mozilla/5.0 (Linux; Android 11) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36 Chrome-Lighthouse",
    ];
    expect(robots.filter((userAgent) => countsVisits({ ...PERSON, userAgent }, true))).toEqual([]);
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
