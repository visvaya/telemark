import { createElement, createRef } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { UI_TEXT } from "../text/ui-text";
import { TableOnlyFallback } from "./challenge-day-sides";
import { challenge } from "./test-support/challenge-fixture";

const DAY = "2027-01-15";
const ignore = () => undefined;

describe("the table screen without a table, offline", () => {
  it("offers one way back, the one to the day", () => {
    const html = renderToStaticMarkup(
      createElement(TableOnlyFallback, {
        offline: true,
        view: { table: null, atMs: 0, chosen: false, pending: false, error: "offline", reload: ignore },
        challenge: challenge(),
        today: DAY,
        dayEnded: false,
        keepFocus: ignore,
        headingRef: createRef<HTMLHeadingElement>(),
        onTraining: ignore,
        onBack: ignore,
        onLeave: ignore,
      }),
    );
    expect(html.match(new RegExp(`>${UI_TEXT.back}<`, "gu"))).toHaveLength(1);
    expect(html).toMatch(/class="row pixel-button main-action"[^>]*>Wstecz</u);
  });
});
