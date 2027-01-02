import { afterEach, describe, expect, it } from "vitest";
import { FrameBuffer } from "./frame-buffer";
import { drawText, fontCharacters, fontDraws, GLYPH_FRAME, glyphPixels, setWideGlyphs, textWidth } from "./pixel-font";
import { hudColour } from "./scene-palette";

const INK = 0xff00c8f0;
/** A character the font has no glyph for. */
const UNKNOWN = "~";

/** A text drawn at (1, 3) in a flat colour, the first `columns`: `#` body, `o` shadow, `.` empty. */
function render(text: string, columns = 7): string[] {
  const fb = new FrameBuffer(64, 14);
  drawText(fb, 1, 3, text, INK);
  const rows: string[] = [];
  for (let y = 0; y < fb.height; y++) {
    let r = "";
    for (let x = 0; x < columns; x++) {
      const p = fb.pixels[y * fb.width + x];
      r += p === INK ? "#" : p === 0 ? "." : "o";
    }
    rows.push(r);
  }
  return rows;
}

/** The last row of a glyph's body in the glyph frame. */
function lastBodyRow(ch: string): number {
  return glyphPixels(ch).findLastIndex((row) => row.includes("#"));
}

/** The first column right of a number's digit "0" where a unit after the thin gap has a body pixel. */
function firstBodyAfterNumber(unit: string): number {
  const fb = new FrameBuffer(64, 14);
  drawText(fb, 0, 3, `0\u2009${unit}`, INK);
  for (let x = 5; x < fb.width; x++) {
    for (let y = 0; y < fb.height; y++) if (fb.pixels[y * fb.width + x] === INK) return x;
  }
  return -1;
}

const LATIN_EXTENDED = "ÀÁÂÃÄÅĄĂĆČÇĎĐÈÉÊËĚĘĖĞÌÍÎÏİĮĹĽŁŃŇÑÒÓÔÕÖŐØŔŘŚŠŞȘŤŢȚÙÚÛÜŮŰŲÝŸŹŽŻÆ";
const SIGNS = ".,:;/+-=!()'\"%·\u2026";

/** The rows of a sign that hold its bar. */
const bars = (ch: string): number[] => glyphPixels(ch).flatMap((row, y) => (row.includes("####") ? [y] : []));

describe("pixel font", () => {
  it("draws a body six rows tall with its shadow one row down under it", () => {
    const h = render("H");
    expect(h.slice(3, 9).every((r) => r.includes("#"))).toBe(true);
    expect(h[9]).toBe(".oo.oo.");
    expect(h.slice(0, 3).join("") + h.slice(10).join("")).not.toMatch(/[#o]/);
    // The shadow falls into counters and inner corners too: under the cross bar of H.
    expect(h[7]).toBe(".##o##.");
  });

  it("gives every character the same advance", () => {
    expect(textWidth("I")).toBe(5);
    expect(textWidth("MI.1")).toBe(4 * 6 - 1);
    expect(textWidth("ŁĄCZĘŻŹŚÓŃ")).toBe(textWidth("LACZEZZSON"));
    const fb = new FrameBuffer(64, 14);
    expect(drawText(fb, 2, 3, "AB", INK)).toBe(2 + 2 * 6);
  });

  it("draws accents in two rows above and ogoneks below the base letter", () => {
    const o = render("O");
    const oAcute = render("Ó");
    expect(oAcute.slice(4, 10)).toEqual(o.slice(4, 10));
    expect(oAcute.slice(1, 3).join("")).toContain("#");
    const e = render("Ę");
    expect(e.slice(3, 9)).toEqual(render("E").slice(3, 9));
    expect(e.slice(10, 12).join("")).toContain("#");
  });

  it("has a glyph of its own for every Latin Extended capital, the same for its lower-case form", () => {
    const unknown = render(UNKNOWN).join("|");
    const seen = new Set<string>();
    for (const ch of `${LATIN_EXTENDED}ß`) {
      const g = render(ch).join("|");
      expect(g).not.toBe(unknown);
      expect(seen.has(g)).toBe(false);
      seen.add(g);
      expect(render(ch.toLowerCase())).toEqual(render(ch));
    }
    expect(render("Ł")).not.toEqual(render("L"));
  });

  it("has a glyph for every letter, digit and sign, lower-case letters drawn as capitals", () => {
    const unknown = render(UNKNOWN).join("|");
    for (const ch of `ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789${SIGNS}`) {
      expect(render(ch).join("|")).not.toBe(unknown);
    }
    for (const ch of "abcdefghijklmnopqrstuvwxyz") expect(render(ch)).toEqual(render(ch.toUpperCase()));
    expect(render(" ").join("")).not.toMatch(/[#o]/);
  });

  it("draws a lower-case dotted I as İ and other combining marks as nothing", () => {
    expect(render("i̇")).toEqual(render("İ"));
    expect(render("Ó")).toEqual(render("O"));
    expect(textWidth("i̇x")).toBe(textWidth("IX"));
  });

  it("draws a plus with arms of one length on every side, its bar in a row of the minus", () => {
    const body = glyphPixels("+")
      .map((row) => row.replaceAll("o", "."))
      .filter((row) => row.includes("#"));
    const left = Math.min(...body.map((row) => row.indexOf("#")));
    const right = Math.max(...body.map((row) => row.lastIndexOf("#")));
    // Each row of the body, cut to the body's width, reads the same from either side, and so do its columns.
    const cut = body.map((row) => row.slice(left, right + 1));
    expect(cut).toEqual(["..#..", "..#..", "#####", "..#..", "..#.."]);
    for (const row of cut) expect(row).toBe(Array.from(row).toReversed().join(""));
    expect(cut).toEqual(cut.toReversed());
    expect(bars("-")).toEqual(expect.arrayContaining(bars("+")));
  });

  it("tells O from 0", () => {
    expect(render("O")).not.toEqual(render("0"));
  });

  it("keeps a row between the dots, the acute or the dot above and the letter", () => {
    for (const ch of "ÄÖÜŚĆŻ") expect(render(ch)[2]).not.toContain("#");
  });

  it("writes the metres after a distance with a small m of its own, and a name's m as a capital", () => {
    expect(render("ｍ")).not.toEqual(render("M"));
    expect(render("m")).toEqual(render("M"));
  });

  it("writes the units km/h and pkt in small letters of their own, with the p reaching under the line", () => {
    for (const [small, capital] of [
      ["ｋ", "K"],
      ["ｐ", "P"],
      ["ｔ", "T"],
      ["ｈ", "H"],
    ] as const) {
      expect(render(small)).not.toEqual(render(capital));
    }
    expect(lastBodyRow("ｐ")).toBe(lastBodyRow("H") + 2);
  });

  it("parts every unit from its number by the same thin gap, and sets units tighter than capitals", () => {
    expect(firstBodyAfterNumber("ｍ")).toBe(8);
    expect(firstBodyAfterNumber("ｋｍ／ｈ")).toBe(8);
    expect(firstBodyAfterNumber("ｐｋｔ")).toBe(8);
    expect(textWidth("ｐｋｔ")).toBeLessThan(textWidth("PKT"));
  });

  it("colours a flat ink's shadow in a darker tone of it", () => {
    const fb = new FrameBuffer(16, 12);
    drawText(fb, 1, 1, "H", INK);
    const colours = new Set(fb.pixels.filter((p) => p !== 0));
    expect(colours.size).toBe(2);
    expect(colours.has(INK)).toBe(true);
  });

  it("colours a ramp as the original: body one step down, shadow six, lighter towards the lower right", () => {
    const fb = new FrameBuffer(16, 12);
    const ramp = 0x79;
    drawText(fb, 0, 0, "H", { ramp });
    const at = (x: number, y: number) => fb.pixels[y * fb.width + x];
    // Row r and column c of the rule count from 1: index = ramp - steps + (2r + c) div 6.
    expect(at(0, 0)).toBe(hudColour(ramp - 1));
    expect(at(4, 5)).toBe(hudColour(ramp - 1 + 2));
    expect(at(0, 6)).toBe(hudColour(ramp - 6 + 2));
    expect(at(2, 4)).toBe(hudColour(ramp - 6 + 2));
  });

  it("puts a one-pixel drop shadow under and right of the letter when asked", () => {
    const fb = new FrameBuffer(16, 12);
    const shadow = 0xff000000;
    drawText(fb, 1, 1, "I", INK, shadow);
    expect(fb.pixels[8 * fb.width + 2]).toBe(shadow);
    expect(fb.pixels[1 * fb.width + 1]).toBe(INK);
  });
});

describe("letters of names", () => {
  /** Latin Extended-A, and eth and thorn of both cases. */
  const LETTERS = [
    ...Array.from({ length: 0x80 }, (_, i) => String.fromCodePoint(0x100 + i)),
    ...[0xd0, 0xf0, 0xde, 0xfe].map((code) => String.fromCodePoint(code)),
  ];

  it("draws every letter of Latin Extended-A, eth and thorn", () => {
    expect(LETTERS.filter((ch) => !fontDraws(ch))).toEqual([]);
  });

  it("tells every capital from every other", () => {
    const shapes = new Map<string, string[]>();
    for (const ch of fontCharacters()) {
      const shape = glyphPixels(ch).join("");
      shapes.set(shape, [...(shapes.get(shape) ?? []), ch]);
    }
    // Eth and the D with a stroke are one capital.
    expect([...shapes.values()].filter((same) => same.length > 1)).toEqual([["Đ", "Ð"]]);
  });

  it("keeps the capitals of the alphabet apart by four pixels of their bodies, but for the pairs listed", () => {
    const alphabet = Array.from({ length: 26 }, (_, i) => String.fromCodePoint(0x41 + i));
    const close = alphabet.flatMap((a, i) =>
      alphabet
        .slice(i + 1)
        .filter((b) => bodyPixelsApart(a, b) < 4)
        .map((b) => a + b),
    );
    // The list only gets shorter: a new or redrawn letter keeps its distance.
    expect(close).toEqual(["EF", "HK", "HO", "HU", "KR", "KX", "MN", "OU"]);
  });

  it("keeps the mark of Ŵ and Ŷ off their stems", () => {
    // The row between the mark and the cap height stays without body, so the mark does not close a ring.
    const above = -GLYPH_FRAME.topRow - 1;
    expect([glyphPixels("Ŵ")[above], glyphPixels("Ŷ")[above]].join("")).not.toContain("#");
  });
});

/** The number of pixels that are body in one character and not in the other. */
function bodyPixelsApart(a: string, b: string): number {
  const other = glyphPixels(b).join("");
  return Array.from(glyphPixels(a).join("")).filter((pixel, i) => (pixel === "#") !== (other[i] === "#")).length;
}

/** A character as `render` draws it, cut to the frame `glyphPixels` gives it in. */
const inFrame = (text: string) =>
  render(text)
    .slice(1, 1 + GLYPH_FRAME.rows)
    .map((r) => r.slice(1, 6));

describe("pixel font for other fonts", () => {
  it.each(["H", "Ą", "Ś", "ß", "ｍ", "?"])("gives the pixels of %s in the frame as the picture draws them", (ch) => {
    expect(glyphPixels(ch)).toEqual(inFrame(ch));
  });

  it("gives a lower-case letter the capital's pixels", () => {
    expect(glyphPixels("ś")).toEqual(glyphPixels("Ś"));
  });

  it("lists every character with a glyph of its own, the Polish capitals among them", () => {
    const chars = fontCharacters();
    expect(new Set(chars).size).toBe(chars.length);
    for (const ch of "AZ09ĄĆĘŁŃÓŚŹŻ.?·") expect(chars).toContain(ch);
    expect(chars.every((ch) => glyphPixels(ch).length === GLYPH_FRAME.rows)).toBe(true);
  });
});

describe("characters the font draws", () => {
  it("says which characters have a glyph of their own", () => {
    for (const ch of ["A", "z", "Ć", "ł", "ß", "7", " ", "?", "-", "ｍ"]) expect(fontDraws(ch)).toBe(true);
    for (const ch of ["\u2603", "\u0301", "\u4e00", "@", "\u2009"]) expect(fontDraws(ch)).toBe(false);
  });

  it("agrees with the pictures drawn: a character it rejects looks like the question mark", () => {
    for (const ch of ["\u2603", "@", "\u4e00"]) expect(glyphPixels(ch)).toEqual(glyphPixels("?"));
  });
});

describe("signs of the interface", () => {
  // A name two players share gets a number behind this sign; a name itself may not hold it.
  it("draws the number sign with a glyph of its own that names may not keep", () => {
    expect(fontCharacters()).toContain("#");
    expect(glyphPixels("#")).not.toEqual(glyphPixels("?"));
    expect(fontDraws("#")).toBe(false);
  });
});

describe("wide glyphs given to the font", () => {
  /** Made-up glyphs in the table's form: seven rows from the cap height, the left pixel the top bit of each byte. */
  const HIRAGANA_A = String.fromCodePoint(0x3042);
  const IDEOGRAPHIC_SPACE = String.fromCodePoint(0x3000);
  const TABLE = { [HIRAGANA_A]: "fe8282828282fe", [IDEOGRAPHIC_SPACE]: "00000000000000" };

  afterEach(() => setWideGlyphs({}));

  it("draws a glyph seven rows tall from the cap height with its shadow one row down", () => {
    setWideGlyphs(TABLE);
    // The text starts at column 1 and row 3, as `render` draws it.
    expect(render(HIRAGANA_A, 10).slice(3, 11)).toEqual([
      ".#######..",
      ".#ooooo#..",
      ".#.....#..",
      ".#.....#..",
      ".#.....#..",
      ".#.....#..",
      ".#######..",
      ".ooooooo..",
    ]);
    expect(render(HIRAGANA_A, 10).slice(0, 3).join("")).not.toMatch(/[#o]/);
  });

  it("gives a wide glyph eight pixels, the gap after it included, and a narrow one its six", () => {
    setWideGlyphs(TABLE);
    expect(textWidth(HIRAGANA_A)).toBe(7);
    expect(textWidth(HIRAGANA_A.repeat(3))).toBe(3 * 8 - 1);
    expect(textWidth(`A${HIRAGANA_A}A`)).toBe(6 + 8 + 5);
    // The empty ideographic space takes its room too.
    expect(textWidth(`A${IDEOGRAPHIC_SPACE}A`)).toBe(6 + 8 + 5);
    const fb = new FrameBuffer(64, 14);
    expect(drawText(fb, 2, 3, `${HIRAGANA_A}A`, INK)).toBe(2 + 8 + 6);
    expect(fb.pixels[3 * fb.width + 2 + 8 + 1]).toBe(INK);
  });

  it("draws the table's characters once it is given, and lets no name keep them", () => {
    const unknown = render("?", 10);
    expect(fontDraws(HIRAGANA_A)).toBe(false);
    expect(render(HIRAGANA_A, 10)).toEqual(unknown);
    expect(textWidth(HIRAGANA_A)).toBe(5);

    setWideGlyphs(TABLE);
    expect(fontDraws(HIRAGANA_A)).toBe(false);
    expect(render(HIRAGANA_A, 10)).not.toEqual(unknown);
    expect(textWidth(HIRAGANA_A)).toBe(7);
  });

  it("keeps its own glyphs where the table has one for the same character", () => {
    const own = render("A", 10);
    setWideGlyphs({ A: "fe8282828282fe" });
    expect(render("A", 10)).toEqual(own);
    expect(textWidth("A")).toBe(5);
  });
});
