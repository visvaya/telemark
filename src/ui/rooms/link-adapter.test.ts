import { describe, expect, it } from "vitest";
import { webSocketUrl } from "./link-adapter";

describe("the address of a room's socket", () => {
  it("uses wss on an https page and ws on an http page, under the page's own host", () => {
    expect(webSocketUrl("/api/rooms/ACDEFG", { protocol: "https:", host: "game.example" })).toBe(
      "wss://game.example/api/rooms/ACDEFG",
    );
    expect(webSocketUrl("/api/rooms/ACDEFG", { protocol: "http:", host: "127.0.0.1:4317" })).toBe(
      "ws://127.0.0.1:4317/api/rooms/ACDEFG",
    );
    expect(webSocketUrl("api/rooms/ACDEFG", { protocol: "https:", host: "game.example" })).toBe(
      "wss://game.example/api/rooms/ACDEFG",
    );
  });
});
