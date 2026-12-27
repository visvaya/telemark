"""Builds the letters and signs missing from Silkscreen as a small fallback font.

It also draws the A with a ring, which Silkscreen has with a mark shaped like a
caron, so that it reads as a breve; the stylesheet leaves it out of Silkscreen's
face.

Names keep every character the picture's font draws (`fontDraws` in
src/render/pixel-font.ts), and Silkscreen lacks some of them, most of the Polish
alphabet included. This script takes the base letters from Silkscreen and adds
the marks on the same 125-unit pixel grid, so text set in Silkscreen falls back
to these glyphs; src/ui/font-coverage.test.ts fails when a character is missing.
Silkscreen draws lower and upper case alike, so both share one glyph. The family
keeps the name it got when it held only the Polish letters.

Usage: uv run python tools/font/make_polish_font.py <silkscreen-latin-400-normal.woff2> <out.woff2>

The base font comes from @fontsource/silkscreen in node_modules. The script also
writes the record of the build next to this script (telemark-polish.build.sha256:
the base font, this script, the pinned font tools and the font);
scripts/lib/polish-font-build.test.mjs compares it with the files of today, so an
update of Silkscreen or of the font tools asks for the font to be built again.
"""

import sys
from pathlib import Path

from fontTools.fontBuilder import FontBuilder
from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont

from build_record import write_record

FAMILY = "Telemark Polish"
PX = 125
COMMITTED_FONT = "src/ui/fonts/telemark-polish.woff2"
# The font's first build, 2026-10-11 11:24:50, in seconds from 1904 as the
# format counts; fixed, so a build from the same inputs gives the same file.
BUILT_S_SINCE_1904 = 3874562690

Rect = tuple[int, int]
# Marks two rows high over the body, one empty row above it, as Silkscreen sets its own. The caron comes in two
# widths, for letters four and three pixels wide.
CARON: list[Rect] = [(1, 7), (4, 7), (2, 6), (3, 6)]
NARROW_CARON: list[Rect] = [(1, 7), (3, 7), (2, 6)]
# Wider at the bottom than the mark of Silkscreen's "Å", which is shaped like a caron.
BREVE: list[Rect] = [(1, 7), (4, 7), (1, 6), (2, 6), (3, 6), (4, 6)]
# A ring whose lowest pixels are the apex of the "A": it stays as high as the other marks' letters.
RING: list[Rect] = [(2, 6), (3, 6), (1, 5), (4, 5)]
# Two separate strokes: closer together they would be Silkscreen's tilde.
DOUBLE_ACUTE: list[Rect] = [(1, 6), (2, 7), (4, 6), (5, 7)]
# A bar as long as the letter, a row above it: one, three or four pixels wide, as the letters are.
MACRON: list[Rect] = [(1, 6), (2, 6), (3, 6), (4, 6)]
NARROW_MACRON: list[Rect] = [(1, 6), (2, 6), (3, 6)]
I_MACRON: list[Rect] = [(0, 6), (1, 6), (2, 6)]
# Silkscreen's circumflex and tilde, and the same moved over a letter of another width or stem.
CIRCUMFLEX: list[Rect] = [(2, 7), (3, 7), (1, 6), (4, 6)]
WIDE_CIRCUMFLEX: list[Rect] = [(3, 7), (2, 6), (4, 6)]
J_CIRCUMFLEX: list[Rect] = [(4, 7), (3, 6), (5, 6)]
TILDE: list[Rect] = [(2, 7), (4, 7), (1, 6), (3, 6)]
I_TILDE: list[Rect] = [(1, 7), (3, 7), (0, 6), (2, 6)]
NARROW_BREVE: list[Rect] = [(1, 7), (3, 7), (1, 6), (2, 6), (3, 6)]
I_BREVE: list[Rect] = [(0, 7), (2, 7), (0, 6), (1, 6), (2, 6)]
# Over the middle of a letter four pixels wide.
DOT: list[Rect] = [(2, 6), (3, 6)]
# Attached to the letter, as Silkscreen's "Ç"; the comma below stands apart.
CEDILLA: list[Rect] = [(2, -1), (1, -2)]
COMMA_BELOW: list[Rect] = [(2, -2)]
# (glyph name, code points, base glyph, base shift in px, advance change in px,
#  extra pixels as (column, row) with row 0 on the baseline, acute shift in px)
LETTERS: list[tuple[str, tuple[int, ...], str, int, int, list[Rect], int | None]] = [
    ("abreve", (0x0103, 0x0102), "a", 0, 0, BREVE, None),
    ("aring", (0x00E5, 0x00C5), "a", 0, 0, RING, None),
    ("aogonek", (0x0105, 0x0104), "a", 0, 0, [(4, -1), (5, -2)], None),
    ("cacute", (0x0107, 0x0106), "c", 0, 0, [], 1),
    ("ccaron", (0x010D, 0x010C), "c", 0, 0, CARON, None),
    ("dcaron", (0x010F, 0x010E), "d", 0, 0, CARON, None),
    ("dcroat", (0x0111, 0x0110), "d", 1, 1, [(1, 2), (3, 2)], None),
    ("edotaccent", (0x0117, 0x0116), "e", 0, 0, [(2, 6)], None),
    ("eogonek", (0x0119, 0x0118), "e", 0, 0, [(3, -1), (4, -2)], None),
    ("ecaron", (0x011B, 0x011A), "e", 0, 0, NARROW_CARON, None),
    ("gbreve", (0x011F, 0x011E), "g", 0, 0, BREVE, None),
    ("iogonek", (0x012F, 0x012E), "i", 0, 0, [(1, -1), (2, -2)], None),
    ("idotaccent", (0x0130,), "i", 0, 0, [(1, 6)], None),
    ("dotlessi", (0x0131,), "i", 0, 0, [], None),
    ("lacute", (0x013A, 0x0139), "l", 0, 0, [], 1),
    # An apostrophe beside the stem, as the letter is written.
    ("lcaron", (0x013E, 0x013D), "l", 0, 0, [(3, 4), (3, 3)], None),
    ("lslash", (0x0142, 0x0141), "l", 1, 1, [(1, 2), (3, 3)], None),
    ("nacute", (0x0144, 0x0143), "n", 0, 0, [], 2),
    ("ncaron", (0x0148, 0x0147), "n", 0, 0, [(2, 7), (4, 7), (3, 6)], None),
    ("ohungarumlaut", (0x0151, 0x0150), "o", 0, 0, DOUBLE_ACUTE, None),
    ("racute", (0x0155, 0x0154), "r", 0, 0, [], 1),
    ("rcaron", (0x0159, 0x0158), "r", 0, 0, CARON, None),
    ("sacute", (0x015B, 0x015A), "s", 0, 0, [], 1),
    ("scedilla", (0x015F, 0x015E), "s", 0, 0, CEDILLA, None),
    # Kinked: straight under the stem, a cedilla turns the letter into a "J".
    ("tcedilla", (0x0163, 0x0162), "t", 0, 0, [(3, -1), (2, -2)], None),
    ("tcaron", (0x0165, 0x0164), "t", 0, 0, NARROW_CARON, None),
    ("uring", (0x016F, 0x016E), "u", 0, 0, [(2, 6), (3, 6), (2, 7), (3, 7)], None),
    ("uhungarumlaut", (0x0171, 0x0170), "u", 0, 0, DOUBLE_ACUTE, None),
    ("uogonek", (0x0173, 0x0172), "u", 0, 0, [(3, -1), (4, -2)], None),
    ("zacute", (0x017A, 0x0179), "z", 0, 0, [], 1),
    ("zdotaccent", (0x017C, 0x017B), "z", 0, 0, [(2, 6)], None),
    ("longs", (0x017F,), "s", 0, 0, [], None),
    ("scommaaccent", (0x0219, 0x0218), "s", 0, 0, COMMA_BELOW, None),
    ("tcommaaccent", (0x021B, 0x021A), "t", 0, 0, COMMA_BELOW, None),
    ("amacron", (0x0101, 0x0100), "a", 0, 0, MACRON, None),
    ("ccircumflex", (0x0109, 0x0108), "c", 0, 0, CIRCUMFLEX, None),
    ("cdotaccent", (0x010B, 0x010A), "c", 0, 0, DOT, None),
    ("emacron", (0x0113, 0x0112), "e", 0, 0, NARROW_MACRON, None),
    ("ebreve", (0x0115, 0x0114), "e", 0, 0, NARROW_BREVE, None),
    ("gcircumflex", (0x011D, 0x011C), "g", 0, 0, CIRCUMFLEX, None),
    ("gdotaccent", (0x0121, 0x0120), "g", 0, 0, DOT, None),
    ("gcommaaccent", (0x0123, 0x0122), "g", 0, 0, COMMA_BELOW, None),
    ("hcircumflex", (0x0125, 0x0124), "h", 0, 0, CIRCUMFLEX, None),
    # Ticks beside the stems, above the crossbar: a bar over them would merge with it.
    ("hbar", (0x0127, 0x0126), "h", 0, 0, [(0, 3), (5, 3)], None),
    ("itilde", (0x0129, 0x0128), "i", 0, 0, I_TILDE, None),
    ("imacron", (0x012B, 0x012A), "i", 0, 0, I_MACRON, None),
    ("ibreve", (0x012D, 0x012C), "i", 0, 0, I_BREVE, None),
    ("ij", (0x0133, 0x0132), "i", 0, 3, [(4, 4), (4, 3), (4, 2), (4, 1), (3, 0)], None),
    ("jcircumflex", (0x0135, 0x0134), "j", 0, 0, J_CIRCUMFLEX, None),
    ("kcommaaccent", (0x0137, 0x0136), "k", 0, 0, COMMA_BELOW, None),
    # A "K" without its top row, drawn from nothing: the space widened to the width of the "K".
    (
        "kgreenlandic",
        (0x0138,),
        "space",
        0,
        2,
        [(1, 3), (4, 3), (1, 2), (2, 2), (3, 2), (1, 1), (3, 1), (1, 0), (4, 0)],
        None,
    ),
    ("lcommaaccent", (0x013C, 0x013B), "l", 0, 0, COMMA_BELOW, None),
    ("ldot", (0x0140, 0x013F), "l", 0, 0, [(3, 2)], None),
    ("ncommaaccent", (0x0146, 0x0145), "n", 0, 0, [(3, -2)], None),
    ("napostrophe", (0x0149,), "n", 1, 1, [(0, 4), (0, 3)], None),
    ("eng", (0x014B, 0x014A), "n", 0, 0, [(5, -1), (4, -2)], None),
    ("omacron", (0x014D, 0x014C), "o", 0, 0, MACRON, None),
    ("obreve", (0x014F, 0x014E), "o", 0, 0, BREVE, None),
    ("rcommaaccent", (0x0157, 0x0156), "r", 0, 0, COMMA_BELOW, None),
    ("scircumflex", (0x015D, 0x015C), "s", 0, 0, CIRCUMFLEX, None),
    ("tbar", (0x0167, 0x0166), "t", 0, 0, [(1, 2), (3, 2)], None),
    ("utilde", (0x0169, 0x0168), "u", 0, 0, TILDE, None),
    ("umacron", (0x016B, 0x016A), "u", 0, 0, MACRON, None),
    ("ubreve", (0x016D, 0x016C), "u", 0, 0, BREVE, None),
    ("wcircumflex", (0x0175, 0x0174), "w", 0, 0, WIDE_CIRCUMFLEX, None),
    ("ycircumflex", (0x0177, 0x0176), "y", 0, 0, WIDE_CIRCUMFLEX, None),
    # The full-width signs of units, small letters in the picture, as Silkscreen's own.
    ("fullwidthslash", (0xFF0F,), "slash", 0, 0, [], None),
    ("fullwidthh", (0xFF48,), "h", 0, 0, [], None),
    ("fullwidthk", (0xFF4B,), "k", 0, 0, [], None),
    ("fullwidthm", (0xFF4D,), "m", 0, 0, [], None),
    ("fullwidthp", (0xFF50,), "p", 0, 0, [], None),
    ("fullwidtht", (0xFF54,), "t", 0, 0, [], None),
]


def pixel(pen: TTGlyphPen, column: int, row: int) -> None:
    """One clockwise square, the winding Silkscreen uses for outer contours."""
    x0, y0 = column * PX, row * PX
    pen.moveTo((x0, y0))
    pen.lineTo((x0, y0 + PX))
    pen.lineTo((x0 + PX, y0 + PX))
    pen.lineTo((x0 + PX, y0))
    pen.closePath()


def build(source_path: str, out_path: str) -> None:
    src = TTFont(source_path)
    glyphs = src.getGlyphSet()
    order = [".notdef"] + [name for name, *_ in LETTERS]
    outlines = {".notdef": TTGlyphPen(None).glyph()}
    metrics = {".notdef": (src["hmtx"][".notdef"][0], 0)}  # lsb filled in below
    cmap: dict[int, str] = {}
    for name, codes, base, shift, widen, extra, acute in LETTERS:
        pen = TTGlyphPen(None)
        recorded = DecomposingRecordingPen(glyphs)
        glyphs[base].draw(recorded)
        recorded.replay(TransformPen(pen, (1, 0, 0, 1, shift * PX, 0)))
        for column, row in extra:
            pixel(pen, column, row)
        if acute is not None:
            mark = DecomposingRecordingPen(glyphs)
            glyphs["acutecomb"].draw(mark)
            mark.replay(TransformPen(pen, (1, 0, 0, 1, acute * PX, 0)))
        outlines[name] = pen.glyph()
        advance = src["hmtx"][base][0] + widen * PX
        metrics[name] = (advance, 0)
        for code in codes:
            cmap[code] = name

    fb = FontBuilder(src["head"].unitsPerEm, isTTF=True)
    fb.font["head"].created = fb.font["head"].modified = BUILT_S_SINCE_1904
    fb.setupGlyphOrder(order)
    fb.setupCharacterMap(cmap)
    fb.setupGlyf(outlines)
    glyf = fb.font["glyf"]
    for name in order:
        glyf[name].recalcBounds(glyf)
        metrics[name] = (metrics[name][0], getattr(glyf[name], "xMin", 0))
    fb.setupHorizontalMetrics(metrics)
    hhea, os2 = src["hhea"], src["OS/2"]
    fb.setupHorizontalHeader(ascent=hhea.ascent, descent=hhea.descent)
    fb.setupOS2(
        sTypoAscender=os2.sTypoAscender,
        sTypoDescender=os2.sTypoDescender,
        sTypoLineGap=os2.sTypoLineGap,
        usWinAscent=os2.usWinAscent,
        usWinDescent=os2.usWinDescent,
        sxHeight=os2.sxHeight,
        sCapHeight=os2.sCapHeight,
    )
    fb.setupNameTable(
        {
            "copyright": "Copyright 2001 The Silkscreen Project Authors (https://github.com/googlefonts/silkscreen)",
            "familyName": FAMILY,
            "styleName": "Regular",
            "licenseDescription": "This Font Software is licensed under the SIL Open Font License, Version 1.1.",
            "licenseInfoURL": "https://openfontlicense.org",
        }
    )
    fb.setupPost()
    fb.font.flavor = "woff2"
    fb.save(out_path)
    record = Path(__file__).with_name("telemark-polish.build.sha256")
    write_record(record, out_path, COMMITTED_FONT, {}, [source_path, __file__])


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    build(sys.argv[1], sys.argv[2])
