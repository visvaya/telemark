import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Every colour of the screens is a token in the `:root` block of app.css, so a change of the palette is one place.
 * fonts.css is left out: `override-colors` in `@font-palette-values` does not take custom properties.
 */
const STYLESHEET = readFileSync(new URL("app.css", import.meta.url), "utf8");
const COLOUR_LITERAL = /#[0-9a-f]{3,8}\b|\b(?:rgb|rgba|hsl|hsla)\(/iu;

function outsideRoot(css: string): string {
  const start = css.indexOf(":root {");
  const end = css.indexOf("\n}", start);
  if (start === -1 || end === -1) throw new Error("app.css has no :root block");
  return css.slice(0, start) + css.slice(end);
}

/**
 * CSS that the oldest supported browsers (scripts/lib/bundle-choice.mjs, COMPAT) lack and that the build does not
 * lower to an older form (it lowers nesting and colour functions, not these), with the first version of each engine
 * of that floor that has it (@mdn/browser-compat-data).
 */
const ABOVE_THE_FLOOR = [
  { pattern: ":has(", feature: ":has()", firstIn: "Firefox 121" },
  { pattern: "subgrid", feature: "subgrid", firstIn: "Chrome 117" },
  { pattern: '" / "', feature: "alternative text of content", firstIn: "Firefox 128, Safari 17.4" },
  { pattern: "@starting-style", feature: "@starting-style", firstIn: "Chrome 117, Firefox 129, Safari 17.5" },
  { pattern: "@scope", feature: "@scope", firstIn: "Chrome 118, Firefox 146, Safari 26.4" },
  { pattern: "@property", feature: "@property", firstIn: "Firefox 128" },
  { pattern: "anchor-name", feature: "anchor positioning", firstIn: "Chrome 125, Firefox 147, Safari 26" },
  { pattern: "field-sizing", feature: "field-sizing", firstIn: "Chrome 123, Firefox 152, Safari 26.2" },
] as const;

/** The stylesheet without its `@supports` blocks, where a rule for newer browsers sits behind its own test. */
function outsideSupports(css: string): string {
  let rest = css;
  for (let start = rest.indexOf("@supports"); start !== -1; start = rest.indexOf("@supports")) {
    const open = rest.indexOf("{", start);
    let depth = 0;
    let end = open;
    for (; end < rest.length; end++) {
      if (rest[end] === "{") depth++;
      if (rest[end] === "}" && --depth === 0) break;
    }
    rest = rest.slice(0, start) + rest.slice(end + 1);
  }
  return rest;
}

describe("app.css", () => {
  it("names every colour as a token in :root", () => {
    const lines = outsideRoot(STYLESHEET)
      .split("\n")
      .filter((line) => COLOUR_LITERAL.test(line))
      .map((line) => line.trim());
    expect(lines).toEqual([]);
  });

  // In an older browser such a rule is dropped without a word: a chosen colour without its frame, a list without
  // its columns. It goes behind `@supports` with a layout the older browsers keep, or is written another way.
  it("uses nothing the oldest supported browsers lack outside an @supports block", () => {
    const css = outsideSupports(STYLESHEET.replace(/\/\*[\s\S]*?\*\//g, ""));
    const found = ABOVE_THE_FLOOR.filter(({ pattern }) => css.includes(pattern)).map(
      ({ feature, firstIn }) => `${feature} (${firstIn})`,
    );
    expect(found).toEqual([]);
  });
});
