"""Writes the zip archives embedded in HTML files as base64 data URLs to a directory, one file each.

Playwright's HTML report keeps its data (test results, errors, inline attachments) in such an archive inside
index.html, where gitleaks sees only base64 text; written out as a zip, gitleaks can look inside it.
Usage: embedded-zips.py <output dir> <file or directory>...
"""

import base64
import sys
from pathlib import Path

MARKER = "data:application/zip;base64,"
BASE64 = set("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=")


def html_files(path: Path) -> list[Path]:
    if path.is_file():
        return [path] if path.suffix == ".html" else []
    return sorted(path.rglob("*.html")) if path.is_dir() else []


def embedded_archives(text: str) -> list[bytes]:
    archives = []
    start = text.find(MARKER)
    while start >= 0:
        begin = end = start + len(MARKER)
        while end < len(text) and text[end] in BASE64:
            end += 1
        archives.append(base64.b64decode(text[begin:end]))
        start = text.find(MARKER, end)
    return archives


def main() -> None:
    out = Path(sys.argv[1])
    out.mkdir(parents=True, exist_ok=True)
    count = 0
    for arg in sys.argv[2:]:
        for html in html_files(Path(arg)):
            for archive in embedded_archives(
                html.read_text(encoding="utf-8", errors="replace")
            ):
                count += 1
                (out / f"{count}.zip").write_bytes(archive)
    print(f"embedded-zips: {count} archive(s) written to {out}")


main()
