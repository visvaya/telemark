import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Every colour of the screens is a token in the `:root` block of app.css, so a change of the palette is one place.
 * fonts.css is left out: `override-colors` in `@font-palette-values` does not take custom properties.
 */
const STYLESHEET = readFileSync(new URL("app.css", import.meta.url), "utf8");
const STYLE_DIR = new URL("styles/", import.meta.url);
const ALL_STYLESHEETS = [
  STYLESHEET,
  ...readdirSync(STYLE_DIR)
    .filter((name) => name.endsWith(".css"))
    .toSorted()
    .map((name) => readFileSync(new URL(name, STYLE_DIR), "utf8")),
].join("\n");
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

/** The value of a custom property of the stylesheet, following a `var()` to the token it names. */
function token(name: string): string {
  const value = new RegExp(`${name}: *([^;]+);`, "u").exec(STYLESHEET)?.[1]?.trim();
  if (value === undefined) throw new Error(`app.css has no ${name}`);
  const alias = /^var[(](--[a-z-]+)[)]$/u.exec(value);
  return alias?.[1] === undefined ? value : token(alias[1]);
}

/** The relative luminance of a `#rrggbb` colour (WCAG 2.x). */
function luminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((at) => {
    const channel = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

const contrast = (a: string, b: string): number => {
  const [light = 0, dark = 0] = [luminance(a), luminance(b)].toSorted((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
};

describe("the stylesheets", () => {
  // `.error` writes what went wrong in the colour of --danger, on black and on the panel.
  it("keeps the text of an error at 4.5:1 on black and on the panel", () => {
    expect(ALL_STYLESHEETS).toMatch(/[.]error [{][^;]*color: var[(]--danger[)]/u);
    const ratios = ["--bg", "--panel"].map((ground) => contrast(token("--danger"), token(ground)));
    expect(Math.min(...ratios)).toBeGreaterThanOrEqual(4.5);
  });

  // The error colour and the frame stand over the hill backdrop too; #363840 is its lightest part.
  it("keeps the error colour and the frame readable over the lightest part of the backdrop", () => {
    const ground = "#363840";
    expect(contrast(token("--tone-red"), ground)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(token("--frame"), ground)).toBeGreaterThanOrEqual(3);
  });

  // A live region taken off the accessibility tree may not be heard when text is put into it.
  it("keeps the silent live regions of the jump screen in the accessibility tree", () => {
    for (const region of [".keep-note", ".screen-note"]) {
      const empty = new RegExp(`\\${region}:empty[^{}]*[{][^}]*[}]`, "u").exec(ALL_STYLESHEETS)?.[0];
      expect(empty).toBeDefined();
      expect(empty).not.toMatch(/display:\s*none|visibility:\s*hidden/u);
    }
  });

  it("names every colour as a token in :root", () => {
    const lines = outsideRoot(ALL_STYLESHEETS)
      .split("\n")
      .filter((line) => COLOUR_LITERAL.test(line))
      .map((line) => line.trim());
    expect(lines).toEqual([]);
  });

  // In an older browser such a rule is dropped without a word: a chosen colour without its frame, a list without
  // its columns. It goes behind `@supports` with a layout the older browsers keep, or is written another way.
  it("uses nothing the oldest supported browsers lack outside an @supports block", () => {
    const css = outsideSupports(ALL_STYLESHEETS.replaceAll(/\/\*[\s\S]*?\*\//g, ""));
    const found = ABOVE_THE_FLOOR.filter(({ pattern }) => css.includes(pattern)).map(
      ({ feature, firstIn }) => `${feature} (${firstIn})`,
    );
    expect(found).toEqual([]);
  });
});

describe("the stylesheet of the screens for players who share a device", () => {
  // The loader puts it before the application's own sheet, where a rule of equal weight would lose.
  it("starts every selector at the screen that holds it", () => {
    const css = readFileSync(new URL("shared-device.css", STYLE_DIR), "utf8").replaceAll(/\/\*[\s\S]*?\*\//gu, "");
    const preludes = [...css.matchAll(/(?<=^|[{};])[^{};]+(?=\{)/gu)].map(([prelude]) => prelude.trim());
    const selectors = preludes.filter((prelude) => !prelude.startsWith("@")).flatMap((prelude) => prelude.split(","));
    expect(selectors.length).toBeGreaterThan(0);
    expect(selectors.filter((selector) => !/^\.screen(?:-frame)?[ .]/u.test(selector.trim()))).toEqual([]);
  });
});
