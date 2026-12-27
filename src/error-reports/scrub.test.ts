import type { ErrorEvent } from "@sentry/browser";
import { describe, expect, it } from "vitest";
import { reportLimit, scrubbedEvent } from "./scrub";

const PAGE = { origin: "https://game.example", release: "telemark@1.2.3", userAgent: "Mozilla/5.0 (a player)" };
const SEEN = { atMs: 1_700_000_000_500, screen: "replays" };

function eventWith(value: string, filename = "https://game.example/assets/index-abc.js"): ErrorEvent {
  const frame = { filename, function: "openReplay", lineno: 3, colno: 7 };
  return { type: undefined, exception: { values: [{ type: "Error", value, stacktrace: { frames: [frame] } }] } };
}

const message = (value: string) => scrubbedEvent(eventWith(value), SEEN, PAGE)?.exception?.values?.[0]?.value;

describe("a report", () => {
  it("holds only what is listed, whatever the event came with", () => {
    const stuffed: ErrorEvent = {
      type: undefined,
      event_id: "0123456789abcdef0123456789abcdef",
      message: "save of Jan",
      server_name: "laptop-of-jan",
      environment: "production",
      transaction: "/?player=Jan",
      user: { id: "7", ip_address: "192.0.2.1", username: "Jan" },
      request: {
        url: "https://game.example/?player=Jan",
        query_string: "player=Jan",
        cookies: { session: "1" },
        headers: { Referer: "https://elsewhere.example/Jan", Cookie: "session=1" },
        data: "save",
      },
      breadcrumbs: [{ message: "clicked Jan" }],
      contexts: { custom: { save: "Jan" } },
      extra: { fileName: "jan.rpl" },
      tags: { player: "Jan" },
      modules: { jan: "1" },
      fingerprint: ["Jan"],
      sdkProcessingMetadata: { jan: true },
      debug_meta: { images: [] },
      threads: { values: [] },
      exception: {
        values: [
          {
            type: "TypeError",
            value: "broken",
            module: "jan",
            thread_id: 1,
            mechanism: { type: "generic", data: { name: "Jan" } },
            stacktrace: {
              frames: [
                {
                  filename: "https://game.example/assets/index-abc.js?player=Jan#Jan",
                  abs_path: "users/jan/index.js",
                  function: "openReplay",
                  module: "jan",
                  lineno: 3,
                  colno: 7,
                  vars: { name: "Jan" },
                  context_line: "Jan",
                  pre_context: ["Jan"],
                  post_context: ["Jan"],
                },
              ],
            },
          },
        ],
      },
    };

    const report = scrubbedEvent(stuffed, SEEN, PAGE);
    expect(report).toEqual({
      type: undefined,
      event_id: "0123456789abcdef0123456789abcdef",
      timestamp: 1_700_000_000.5,
      platform: "javascript",
      level: "error",
      release: "telemark@1.2.3",
      tags: { screen: "replays" },
      request: { headers: { "User-Agent": "Mozilla/5.0 (a player)" } },
      exception: {
        values: [
          {
            type: "TypeError",
            value: "broken",
            stacktrace: {
              frames: [{ filename: "/assets/index-abc.js", function: "openReplay", lineno: 3, colno: 7, in_app: true }],
            },
          },
        ],
      },
    });
    expect(JSON.stringify(report).toLowerCase()).not.toContain("jan");
  });

  it.each([
    [`Unexpected token 'J', "{"name":"Jan"}" is not valid JSON`, `Unexpected token '…', "…" is not valid JSON`],
    ["The file 'Jan's jump.rpl' could not be read", "The file '…' could not be read"],
    ["No record of `Jan`", "No record of `…`"],
    ["Failed to fetch https://game.example/?player=Jan now", "Failed to fetch <url> now"],
    [
      "Cannot read properties of undefined (reading 'distanceM')",
      "Cannot read properties of undefined (reading 'distanceM')",
    ],
  ])("says %s as %s", (said, sent) => {
    expect(message(said)).toBe(sent);
  });

  it("cuts a long message and a long name short", () => {
    const long = scrubbedEvent(eventWith("a".repeat(5000)), SEEN, PAGE)?.exception?.values?.[0];
    expect(long?.value?.length).toBeLessThanOrEqual(200);
    const named = eventWith("x");
    const values = [{ type: "N".repeat(500), value: "x" }];
    expect(scrubbedEvent({ ...named, exception: { values } }, SEEN, PAGE)?.exception?.values?.[0]?.type).toHaveLength(
      80,
    );
  });

  it("is not made of an error of someone else's script", () => {
    expect(scrubbedEvent(eventWith("x", "chrome-extension://abc/content.js"), SEEN, PAGE)).toBeNull();
    expect(scrubbedEvent(eventWith("x", "<anonymous>"), SEEN, PAGE)).toBeNull();
  });

  it("is not made of an event without an exception", () => {
    expect(scrubbedEvent({ type: undefined, message: "Jan" }, SEEN, PAGE)).toBeNull();
  });
});

describe("the limit of one visit", () => {
  it("lets the same error through once", () => {
    const allow = reportLimit(5);
    const report = eventWith("same");
    expect(allow(report)).toBe(true);
    expect(allow(report)).toBe(false);
    expect(allow(eventWith("other"))).toBe(true);
  });

  it("stops after the cap", () => {
    const allow = reportLimit(3);
    const passed = ["a", "b", "c", "d", "e"].filter((value) => allow(eventWith(value)));
    expect(passed).toEqual(["a", "b", "c"]);
  });
});
