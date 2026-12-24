import { readFileSync } from "node:fs";
import { brotliDecompressSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { JAPANESE_GLYPHS } from "../render/japanese-glyphs";
import { fontDraws } from "../render/pixel-font";

/**
 * Names keep every character the picture's font draws (`fontDraws`), and the menus set them in the text font and in
 * the headings' font. So the faces of `--font-body` have to hold each of those characters, or the browser draws it in
 * a font of the system, off the pixel grid; and the headings' font itself has to, or a letter of a heading comes from
 * the text font, thin and without a shadow. The faces are read from the stylesheets and their characters from the
 * font files themselves.
 */
const read = (path: string) => readFileSync(new URL(path, import.meta.url));

/** WOFF2 table directory: the known tags this reader has to tell apart, by their index. */
const CMAP_TAG = 0;
const GLYF_TAG = 10;
const LOCA_TAG = 11;
const ARBITRARY_TAG = 63;
const WOFF2_HEADER_BYTES = 48;

/** The `cmap` table of a WOFF2 file (W3C WOFF2, "Table directory format"). */
function cmapOf(file: Buffer): Buffer {
  let at = WOFF2_HEADER_BYTES;
  const base128 = () => {
    let value = 0;
    let byte: number;
    do {
      byte = file.readUInt8(at++);
      value = value * 128 + (byte & 0x7f);
    } while (byte & 0x80);
    return value;
  };
  const tables = Array.from({ length: file.readUInt16BE(12) }, () => {
    const flags = file.readUInt8(at++);
    const tag = flags & 0x3f;
    if (tag === ARBITRARY_TAG) at += 4;
    const length = base128();
    // Version 0 is the transform of glyf and loca, and no transform of every other table.
    const outline = tag === GLYF_TAG || tag === LOCA_TAG;
    const transformed = outline ? flags >> 6 !== 3 : flags >> 6 !== 0;
    return { tag, length: transformed ? base128() : length };
  });
  const data = brotliDecompressSync(file.subarray(at, at + file.readUInt32BE(20)));
  let offset = 0;
  for (const { tag, length } of tables) {
    if (tag === CMAP_TAG) return data.subarray(offset, offset + length);
    offset += length;
  }
  throw new Error("the font has no cmap table");
}

/** The code points a format 4 subtable (the basic plane) gives a glyph. */
function format4(table: Buffer): number[] {
  const segmentsBytes = table.readUInt16BE(6);
  return Array.from({ length: segmentsBytes / 2 }, (_, segment) => {
    const end = table.readUInt16BE(14 + 2 * segment);
    const start = table.readUInt16BE(16 + segmentsBytes + 2 * segment);
    const delta = table.readUInt16BE(16 + 2 * segmentsBytes + 2 * segment);
    const rangeAt = 16 + 3 * segmentsBytes + 2 * segment;
    const range = table.readUInt16BE(rangeAt);
    return Array.from({ length: end - start + 1 }, (_code, index) => start + index).filter((code) =>
      range === 0 ? ((code + delta) & 0xffff) !== 0 : table.readUInt16BE(rangeAt + range + 2 * (code - start)) !== 0,
    );
  }).flat();
}

/** The code points a format 12 subtable (all planes) gives a glyph. */
function format12(table: Buffer): number[] {
  return Array.from({ length: table.readUInt32BE(12) }, (_, group) => {
    const start = table.readUInt32BE(16 + 12 * group);
    const end = table.readUInt32BE(20 + 12 * group);
    return Array.from({ length: end - start + 1 }, (_code, index) => start + index);
  }).flat();
}

function charactersOf(file: Buffer): Set<number> {
  const cmap = cmapOf(file);
  const subtables = Array.from({ length: cmap.readUInt16BE(2) }, (_, record) =>
    cmap.subarray(cmap.readUInt32BE(8 + 8 * record)),
  );
  return new Set(
    subtables.flatMap((table) => {
      const format = table.readUInt16BE(0);
      if (format === 4) return format4(table);
      return format === 12 ? format12(table) : [];
    }),
  );
}

/** A `unicode-range` descriptor as pairs of first and last code point. */
function rangesOf(descriptor: string): [number, number][] {
  return descriptor.split(",").map((part) => {
    const [first = "", last = first] = part.trim().slice(2).split("-");
    return [Number.parseInt(first, 16), Number.parseInt(last, 16)];
  });
}

/** The faces of fonts.css that belong to one of the families, each with the characters it can draw. */
function facesOf(families: readonly string[]) {
  const blocks = read("fonts.css")
    .toString("utf8")
    .matchAll(/@font-face \{([^}]*)\}/gu);
  return [...blocks].flatMap(([, block = ""]) => {
    const family = /font-family: "([^"]+)"/u.exec(block)?.[1] ?? "";
    if (!families.includes(family)) return [];
    const url = /url\("([^"]+)"\)/u.exec(block)?.[1] ?? "";
    const path = url.startsWith(".") ? url : `../../node_modules/${url}`;
    const ranges = rangesOf(/unicode-range:([^;]+);/u.exec(block)?.[1] ?? "U+0-10FFFF");
    const characters = charactersOf(read(path));
    return [{ covers: (code: number) => characters.has(code) && ranges.some(([a, b]) => a <= code && code <= b) }];
  });
}

/** Every character the picture's font draws, as code points. */
const NAME_CHARACTERS = Array.from({ length: 0x110000 }, (_, code) => code).filter((code) =>
  fontDraws(String.fromCodePoint(code)),
);

/** The characters of names that none of the families' faces draws, as "U+0041 A". */
function missingFrom(families: readonly string[]): string[] {
  const faces = facesOf(families);
  expect(NAME_CHARACTERS.length).toBeGreaterThan(100);
  return NAME_CHARACTERS.filter((code) => !faces.some((face) => face.covers(code))).map(
    (code) => `U+${code.toString(16).toUpperCase().padStart(4, "0")} ${String.fromCodePoint(code)}`,
  );
}

/** The families of the text's stack, as app.css names them. */
function textStack(): string[] {
  const stack = /--font-body:([^;]+);/u.exec(read("app.css").toString("utf8"))?.[1] ?? "";
  return [...stack.matchAll(/"([^"]+)"/gu)].map(([, family = ""]) => family);
}

/** The family of the text's stack that draws a character: the first with a face that covers it. */
const drawnBy = (code: number) => textStack().find((family) => facesOf([family]).some((face) => face.covers(code)));

describe("fonts of names", () => {
  it("hold every character a name can hold in the stack of the text", () => {
    expect(missingFrom(textStack())).toEqual([]);
  });

  it("hold every character a name can hold in the headings' own font", () => {
    expect(missingFrom(["Telemark Screen"])).toEqual([]);
  });

  // Silkscreen's mark over its "A" with a ring is shaped like a caron, so it reads as the breve of "\u0102".
  it("draw the A with a ring in the text from this project's font, not from Silkscreen", () => {
    expect([0xc5, 0xe5].map(drawnBy)).toEqual(["Telemark Polish", "Telemark Polish"]);
  });
});

/** The characters that neither the faces of the text's stack nor the Japanese one draw on the screens. */
function missingOnJapaneseScreens(characters: readonly string[]): string[] {
  const faces = facesOf(textStack());
  return characters.filter((ch) => !faces.some((face) => face.covers(ch.codePointAt(0) ?? 0)));
}

/**
 * The Japanese texts are drawn with a subset of a pixel font (tools/font/make_japanese_font.py): a WOFF2 file for
 * the screens and a table of glyph rows for the picture. A changed text may use a character neither has; the font
 * is then built again. The source of the catalog is read, so a text built by a function counts too.
 */
describe("fonts of the Japanese texts", () => {
  /** Format characters (the zero-width space, the word joiner) draw nothing. */
  const catalog = [...new Set(read("../text/locales/ja.ts").toString("utf8"))].filter(
    (ch) => ch > "~" && !/\p{Cf}/u.test(ch),
  );
  /** Kana, CJK and the full-width forms: what the Latin fonts and the picture's own glyphs do not have. */
  const wide = catalog.filter((ch) => /[\u3000-\u9fff\uff00-\uffef]/u.test(ch));
  it("hold every character of the catalog on the screens", () => {
    expect(wide.length).toBeGreaterThan(300);
    expect(missingOnJapaneseScreens(catalog)).toEqual([]);
  });

  it("hold every Japanese character of the catalog in the picture", () => {
    expect(wide.filter((ch) => !(ch in JAPANESE_GLYPHS) && !fontDraws(ch))).toEqual([]);
  });

  it("hold on the screens every character of the picture's table", () => {
    expect(missingOnJapaneseScreens(Object.keys(JAPANESE_GLYPHS))).toEqual([]);
  });
});
