import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LivePlate } from "./room-jump-view";

describe("the plate of the others", () => {
  const rows = [{ id: "ola", name: "Ola", number: 1, state: "distance" as const, distanceM: 95, fell: false }];
  const drawn = (halfMetres: boolean) =>
    renderToStaticMarkup(
      createElement(LivePlate, {
        rows,
        halfMetres,
        link: { serverNowMs: (now: number) => now },
        lastStartMs: null,
        competition: null,
      }),
    );

  it("writes a distance with both decimals, or with one as DSJ2 does with its setting", () => {
    expect(drawn(false)).toContain("95,00\u00a0m");
    expect(drawn(true)).toContain("95,0\u00a0m");
  });
});
