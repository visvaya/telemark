import { readFileSync } from "node:fs";
import { brotliDecompressSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { fontDraws } from "../render/pixel-font";
import { LANGUAGE_IDS, type LanguageId } from "../text/language";
import { EXTRA_SIGNS } from "./language-signs";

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

/** The family of `--font-signs`, which both stacks of app.css name after the game's own faces. */
function signFamilies(): string[] {
  const value = /--font-signs:([^;]+);/u.exec(read("app.css").toString("utf8"))?.[1] ?? "";
  return [...value.matchAll(/"([^"]+)"/gu)].map(([, family = ""]) => family);
}

/**
 * The characters a catalog has screens or the picture draw, past ASCII. The source is read, so a text built by a
 * function counts too, and an escape counts as what it writes. Spaces and format characters draw nothing.
 */
function catalogCharacters(language: LanguageId): string[] {
  const source = [`../text/locales/${language}.ts`, `../text/rooms/${language}.ts`]
    .map((path) => read(path).toString("utf8"))
    .join("\n")
    .replaceAll(/\\u([0-9a-f]{4})/giu, (_escape, code: string) => String.fromCharCode(Number.parseInt(code, 16)));
  return [...new Set(source)].filter((ch) => ch > "~" && !/[\s\p{Cf}]/u.test(ch));
}

/** The characters of the list that none of the families' faces draws on the screens. */
function missingOnScreens(families: readonly string[], characters: readonly string[]): string[] {
  const faces = facesOf(families);
  return characters.filter((ch) => !faces.some((face) => face.covers(ch.codePointAt(0) ?? 0)));
}

/**
 * The characters of a catalog the game's own fonts lack: on the screens any the text's stack has no face for, and in
 * the picture, which draws names and no punctuation of the screens', any letter its font has no glyph for.
 */
function lackedBy(language: LanguageId): string[] {
  const characters = catalogCharacters(language);
  const letters = characters.filter((ch) => /\p{L}/u.test(ch) && !fontDraws(ch));
  return [...new Set([...missingOnScreens(textStack(), characters), ...letters])];
}

const WITH_SIGNS = LANGUAGE_IDS.filter((id) => EXTRA_SIGNS[id] !== undefined);

/**
 * A language whose characters the game's own fonts lack states what draws them (language-signs.ts): a face for the
 * screens, glyphs for the picture, and a choice of the device's own faces on the settings screen.
 */
describe("fonts of the catalogs", () => {
  it.each(LANGUAGE_IDS.filter((id) => !WITH_SIGNS.includes(id)))(
    "the game's own draw every character of %s, which therefore offers no choice",
    (language) => {
      expect(catalogCharacters(language).length).toBeGreaterThan(0);
      expect(lackedBy(language)).toEqual([]);
    },
  );

  describe.each(WITH_SIGNS)("the signs of %s", (language) => {
    const signs = EXTRA_SIGNS[language];
    if (signs === undefined) return;

    it("are ones the game's own fonts lack, with a face that both stacks name", () => {
      expect(lackedBy(language).length).toBeGreaterThan(0);
      expect(signFamilies()).toContain(signs.face);
    });

    it("are all drawn on the screens", () => {
      expect(missingOnScreens([...textStack(), signs.face], catalogCharacters(language))).toEqual([]);
    });

    // A changed text may use a character neither has; the font is then built again (tools/font).
    it("are all drawn in the picture", async () => {
      const glyphs = await signs.glyphs();
      expect(lackedBy(language).filter((ch) => !(ch in glyphs) && !fontDraws(ch))).toEqual([]);
    });

    it("include on the screens every character of the picture's table", async () => {
      expect(missingOnScreens([...textStack(), signs.face], Object.keys(await signs.glyphs()))).toEqual([]);
    });
  });
});
