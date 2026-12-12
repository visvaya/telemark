// The record a font build script in tools/font writes next to the font it builds (tools/font/build_record.py):
// one line per item, its SHA-256 and its name, the files by their path from the repository's root.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const ROOT = new URL("../../", import.meta.url);
/** The packages the font builds run on, in the order of FONT_TOOLS in tools/font/build_record.py. */
const FONT_TOOLS = ["brotli", "fonttools"];

export const sha256 = (data) => createHash("sha256").update(data).digest("hex");

/** The record's item "font-tools": the versions uv.lock pins for the font tools, one `name==version` line each. */
function fontToolPins() {
  const lock = readFileSync(new URL("uv.lock", ROOT), "utf8");
  const versions = Object.fromEntries(
    [...lock.matchAll(/^\[\[package\]\]\r?\nname = "([^"]+)"\r?\nversion = "([^"]+)"/gm)].map(([, name, version]) => [
      name,
      version,
    ]),
  );
  return FONT_TOOLS.map((name) => `${name}==${versions[name]}\n`).join("");
}

/** The record as it was written ({ name: digest }) and the same items as they are today. */
export function readBuildRecord(recordPath, inputsToday) {
  const lines = readFileSync(new URL(recordPath, ROOT), "utf8").trimEnd().split("\n");
  const written = Object.fromEntries(
    lines.map((line) => {
      const [digest, name] = line.split("  ");
      return [name, digest];
    }),
  );
  const today = { "font-tools": sha256(fontToolPins()), ...inputsToday };
  const digestToday = (name) => today[name] ?? sha256(readFileSync(new URL(name, ROOT)));
  return { written, today: Object.fromEntries(Object.keys(written).map((name) => [name, digestToday(name)])) };
}
