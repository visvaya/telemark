"""Builds the Japanese font of the game, "Telemark Japanese", from Fusion Pixel Font.

Neither the jump picture's own font nor the screens' Latin fonts have kana or
kanji. This script takes them from Fusion Pixel Font 8px monospaced, `ja`
variant, and writes three committed files:

- src/ui/fonts/telemark-japanese.woff2, for the screens;
- src/render/japanese-glyphs.ts, the same glyphs as rows for the jump picture;
- src/ui/fonts/fusion-pixel-OFL.txt, the licences the release carries for
  this size (the OFL and the notices of the fonts it is built from).

The subset holds the characters of src/text/locales/ja.ts plus all hiragana,
katakana and the Japanese punctuation the game can show. Every glyph is 8
pixels wide, its ink at most 7 by 7 from the top of the capitals down to one
row under the baseline; the script stops at a glyph that does not fit.

Usage, after a change to ja.ts that src/ui/font-coverage.test.ts reports:
  uv run python tools/font/make_japanese_font.py <release.zip>
where <release.zip> is fusion-pixel-font-8px-monospaced-bdf-v2026.11.10.zip
from https://github.com/TakWolf/fusion-pixel-font/releases/tag/2026.11.10
(downloaded, never committed; the script checks its SHA-256). The script also
writes the record of the build next to it (telemark-japanese.build.sha256);
scripts/lib/japanese-font-build.test.mjs compares it with the files of today.
"""

import hashlib
import json
import re
import sys
import zipfile
from pathlib import Path

from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen

from build_record import REPO, write_record
from make_screen_font import PX, UNITS_PER_EM, outline

FAMILY = "Telemark Japanese"
SOURCE_SHA256 = "f4eb1511153c43019883bd4402457e52ba8ef2062a1445ad9d7cf8ab0e6c5dd3"
SOURCE_BDF = "fusion-pixel-8px-monospaced-ja.bdf"
SOURCE_LICENCES = (
    "OFL.txt",
    "LICENSES/boutique-bitmap-7x7/OFL.txt",
    "LICENSES/galmuri/LICENSE.txt",
    "LICENSES/miseki-bitmap/LICENSE.txt",
)
# A manual with a history that lists symbols the repository's character check refuses, so only its heading (name
# and copyright) and its licence section are taken.
MISAKI_MANUAL = "LICENSES/misaki/misaki.txt"
CATALOG = "src/text/locales/ja.ts"
COMMITTED_FONT = "src/ui/fonts/telemark-japanese.woff2"
GLYPH_TABLE = "src/render/japanese-glyphs.ts"
LICENCE_FILE = "src/ui/fonts/fusion-pixel-OFL.txt"
# 2026-12-24 12:00:00 in seconds from 1904 as the format counts; fixed, so a build from the same inputs gives the
# same file.
BUILT_S_SINCE_1904 = 3880958400

# The cell of a glyph: columns across, and rows from the top of the capitals. The row on the baseline is row 5.
CELL_PX = 8
INK_COLUMNS = 7
ROWS = 7
BASELINE_ROW = 5
# Hiragana and katakana, and the punctuation the game can show: a name may be typed with any of them.
ALWAYS = (
    *range(0x3041, 0x3097),
    *range(0x309B, 0x3100),
    *(0x3000, 0x3001, 0x3002, 0x3005, 0x300C, 0x300D, 0x300E, 0x300F, 0x3010, 0x3011, 0x301C),
    *(0xFF01, 0xFF08, 0xFF09, 0xFF0C, 0xFF0E, 0xFF1A, 0xFF1B, 0xFF1F, 0xFF5E),
)
# The blocks of a catalog's characters that the font supplies: Japanese punctuation and kana, kanji, and the
# full-width signs. The full-width small letters of units are the picture's own (src/render/pixel-font.ts).
CATALOG_BLOCKS = (range(0x3000, 0x3100), range(0x4E00, 0xA000), range(0xFF01, 0xFF21))

Bitmap = tuple[tuple[int, int, int, int], list[int]]


def read_bdf(text: str) -> dict[int, Bitmap]:
    """Every glyph of a BDF font by its code point: its box (width, height, left, bottom) and its rows of bits."""
    glyphs: dict[int, Bitmap] = {}
    for block in text.split("STARTCHAR ")[1:]:
        fields = dict(line.split(" ", 1) for line in block.splitlines() if " " in line)
        width, height, left, bottom = (int(value) for value in fields["BBX"].split())
        lines = block.split("BITMAP\n", 1)[1].split("ENDCHAR", 1)[0].split()
        glyphs[int(fields["ENCODING"])] = ((width, height, left, bottom), [int(line, 16) for line in lines])
    return glyphs


def cell_rows(code: int, glyph: Bitmap) -> list[str]:
    """A glyph in its cell, row by row from the top of the capitals: `#` ink, `.` empty."""
    (width, height, left, bottom), bits = glyph
    cell = [["."] * CELL_PX for _ in range(ROWS)]
    # A row of a BDF bitmap is padded to whole bytes, its first pixel the top bit.
    padded = (width + 7) // 8 * 8
    for index, line in enumerate(bits):
        row = BASELINE_ROW - (bottom + height - 1 - index)
        for column in range(width):
            if not line >> (padded - 1 - column) & 1:
                continue
            if not (0 <= row < ROWS and 0 <= left + column < INK_COLUMNS):
                sys.exit(f"U+{code:04X} does not fit a cell of {INK_COLUMNS} by {ROWS} pixels")
            cell[row][left + column] = "#"
    return ["".join(line) for line in cell]


def wanted(glyphs: dict[int, Bitmap]) -> list[int]:
    """The code points of the subset. Kana that the source font lacks are left out; a character of the catalog
    that it lacks stops the build."""
    text = (REPO / CATALOG).read_text(encoding="utf-8")
    used = {ord(c) for c in text if any(ord(c) in block for block in CATALOG_BLOCKS)}
    missing = sorted(used - glyphs.keys())
    if missing:
        sys.exit(f"the source font lacks characters of {CATALOG}: {' '.join(f'U+{c:04X}' for c in missing)}")
    return sorted(used | (set(ALWAYS) & glyphs.keys()))


def glyph_table(cells: dict[int, list[str]]) -> str:
    """The TypeScript module of the picture's glyphs: each row a byte, the left pixel its top bit."""
    entries = []
    for code, rows in cells.items():
        char = chr(code)
        # A space of its own is written as an escape, so the source does not hold an invisible character.
        key = json.dumps(char, ensure_ascii=char.isspace())
        value = "".join(f"{int(row.replace('#', '1').replace('.', '0'), 2):02x}" for row in rows)
        entries.append(f'{key}: "{value}",')
    lines = ["  " + " ".join(entries[at : at + 4]) for at in range(0, len(entries), 4)]
    return "\n".join(
        [
            "// Generated by tools/font/make_japanese_font.py from Fusion Pixel Font 2026.11.10; do not edit.",
            f"// The glyphs keep the licences of that font and of its sources ({LICENCE_FILE}).",
            'import type { WideGlyphs } from "./pixel-font";',
            "",
            "/** The kana, kanji and full-width signs of the Japanese texts, for `setWideGlyphs`. */",
            "// oxfmt-ignore",
            "export const JAPANESE_GLYPHS: WideGlyphs = {",
            *lines,
            "};",
            "",
        ]
    )


def licences(release: zipfile.ZipFile) -> str:
    """One text of every licence of the release, each under the name of its file."""
    parts = {name: release.read(name).decode("utf-8") for name in SOURCE_LICENCES}
    manual = re.split(r"^-{10,}\n", release.read(MISAKI_MANUAL).decode("utf-8"), flags=re.MULTILINE)
    licence = next(part for part in manual if "THESE FONTS ARE PROVIDED" in part)
    parts[f"{MISAKI_MANUAL} (heading and licence section)"] = manual[0] + licence
    head = (
        f"{FAMILY} (telemark-japanese.woff2 and the glyph table src/render/japanese-glyphs.ts) is a subset of\n"
        "Fusion Pixel Font 8px monospaced, ja variant, release 2026.11.10:\n"
        "https://github.com/TakWolf/fusion-pixel-font\n"
        "The licences below are those the release carries for this size.\n"
    )
    rule = "=" * 79
    texts = [f"{rule}\n{name}\n{rule}\n\n{text.strip()}\n" for name, text in parts.items()]
    return "".join(f"{line.rstrip()}\n" for line in "\n".join([head, *texts]).splitlines())


def build_woff2(cells: dict[int, list[str]], out_path: Path) -> None:
    names = {code: f"u{code:04X}" for code in cells}
    order = [".notdef", *names.values()]
    outlines = {".notdef": TTGlyphPen(None).glyph()}
    for code, rows in cells.items():
        outlines[names[code]] = outline(rows, "#", BASELINE_ROW)

    fb = FontBuilder(UNITS_PER_EM, isTTF=True)
    fb.font["head"].created = fb.font["head"].modified = BUILT_S_SINCE_1904
    fb.setupGlyphOrder(order)
    fb.setupCharacterMap(names)
    fb.setupGlyf(outlines)
    glyf = fb.font["glyf"]
    metrics = {}
    for name in order:
        glyf[name].recalcBounds(glyf)
        metrics[name] = (CELL_PX * PX, getattr(glyf[name], "xMin", 0))
    fb.setupHorizontalMetrics(metrics)
    # The source's own: seven pixels above the baseline and one under it.
    ascent, descent = (BASELINE_ROW + 2) * PX, (ROWS - BASELINE_ROW - 1) * PX
    fb.setupHorizontalHeader(ascent=ascent, descent=-descent)
    fb.setupOS2(
        sTypoAscender=ascent,
        sTypoDescender=-descent,
        sTypoLineGap=0,
        usWinAscent=ascent,
        usWinDescent=descent,
        sxHeight=4 * PX,
        sCapHeight=6 * PX,
    )
    fb.setupNameTable(
        {
            "copyright": "Copyright (c) 2022, TakWolf (https://takwolf.com), and the authors of the source fonts",
            "familyName": FAMILY,
            "styleName": "Regular",
            "licenseDescription": "This Font Software is licensed under the SIL Open Font License, Version 1.1.",
            "licenseInfoURL": "https://openfontlicense.org",
        }
    )
    fb.setupPost()
    fb.font.flavor = "woff2"
    fb.save(out_path)


def build(release_path: str) -> None:
    digest = hashlib.sha256(Path(release_path).read_bytes()).hexdigest()
    if digest != SOURCE_SHA256:
        sys.exit(f"{release_path}: SHA-256 {digest} is not that of the release the font is built from")
    # Read in memory: nothing of the downloaded archive is written to disk under a name it chooses.
    with zipfile.ZipFile(release_path) as release:
        glyphs = read_bdf(release.read(SOURCE_BDF).decode("utf-8"))
        licence_text = licences(release)
    cells = {code: cell_rows(code, glyphs[code]) for code in wanted(glyphs)}

    font, table, licence = REPO / COMMITTED_FONT, REPO / GLYPH_TABLE, REPO / LICENCE_FILE
    build_woff2(cells, font)
    table.write_bytes(glyph_table(cells).encode("utf-8"))
    licence.write_bytes(licence_text.encode("utf-8"))
    record = Path(__file__).with_name("telemark-japanese.build.sha256")
    screen_font_script = Path(__file__).with_name("make_screen_font.py")
    write_record(record, str(font), COMMITTED_FONT, {}, [__file__, screen_font_script, table, licence])
    sizes = ", ".join(f"{path.name} {path.stat().st_size} bytes" for path in (font, table, licence))
    print(f"{len(cells)} glyphs; {sizes}")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    build(sys.argv[1])
