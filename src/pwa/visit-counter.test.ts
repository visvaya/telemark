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

  it("counts the browsers people use", () => {
    const people = [
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1",
      "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36",
      "Mozilla/5.0 (Android 15; Mobile; rv:145.0) Gecko/145.0 Firefox/145.0",
      "Mozilla/5.0 (Linux; Android 14; SAMSUNG SM-S921B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/28.0 Chrome/130.0.0.0 Mobile Safari/537.36",
      "Mozilla/5.0 (Linux; Android 12; CUBOT KINGKONG 7 Build/SP1A.210812.016; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/140.0.0.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/500.0.0.0;]",
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:145.0) Gecko/20100101 Firefox/145.0",
    ];
    expect(people.filter((userAgent) => !countsVisits({ ...PERSON, userAgent }, true))).toEqual([]);
  });

  it("does not count an automated browser", () => {
    expect(countsVisits({ ...PERSON, webdriver: true }, true)).toBe(false);
    const robots = [
      "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
      "Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)",
      "Mozilla/5.0 (compatible; Yahoo! Slurp; http://help.yahoo.com/help/us/ysearch/slurp)",
      "Mozilla/5.0 (compatible; Baiduspider/2.0; +http://www.baidu.com/search/spider.html)",
      "Mozilla/5.0 (compatible; SomeCrawler/1.0)",
      "Mozilla/5.0 (Linux; Android 11) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36 Google-PageSpeed",
      "Mozilla/5.0 (compatible; LinkPreview/1.0)",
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
