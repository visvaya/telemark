import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * The fields a player types words into hold proper names (teams, jumpers), which a browser marks as misspelt or
 * changes on its own. Every such field turns that off.
 */
const UI = fileURLToPath(new URL(".", import.meta.url));
const FIELD = /<(input|textarea)\b/g;
const COMMENT = /\/\*[\s\S]*?\*\/|\/\/.*/g;
const REQUIRED = ["spellCheck={false}", 'autoCorrect="off"'];
/** The input types that take no words. Any other input, also one without a type, is checked. */
const WORDLESS_TYPES = new Set(
  "button checkbox color date datetime-local file hidden image month number radio range reset submit time week"
    .split(" ")
    .map((type) => `"${type}"`),
);

/** The opening tag that starts at `from`: up to the first `>` outside the braces of its attributes. */
function openingTag(source: string, from: number): string {
  let depth = 0;
  for (let i = from; i < source.length; i++) {
    if (source[i] === "{") depth++;
    else if (source[i] === "}") depth--;
    else if (source[i] === ">" && depth === 0) return source.slice(from, i + 1);
  }
  return source.slice(from);
}

/** The text fields of a source, each with its line and the attributes it lacks. */
function textFields(source: string): { line: number; missing: string[] }[] {
  return [...source.matchAll(FIELD)].flatMap((match) => {
    const tag = openingTag(source, match.index).replaceAll(COMMENT, "");
    const type = /\stype=("[^"]*"|\{)/.exec(tag)?.[1];
    // A type given as an expression may be one that takes words at run time, so it is checked too.
    if (match[1] === "input" && type !== undefined && WORDLESS_TYPES.has(type)) return [];
    return [
      {
        line: source.slice(0, match.index).split("\n").length,
        missing: REQUIRED.filter((attribute) => !tag.includes(attribute)),
      },
    ];
  });
}

describe("text fields", () => {
  it("turn spelling check and autocorrection off", () => {
    const fields = readdirSync(UI, { recursive: true, encoding: "utf8" })
      .filter((file) => file.endsWith(".tsx") && !file.endsWith(".test.tsx"))
      .flatMap((file) => textFields(readFileSync(`${UI}${file}`, "utf8")).map((field) => ({ file, ...field })));

    // The scan finds the game's name field; none found would mean it no longer reads the sources.
    expect(fields.map((field) => field.file)).toContain("team-setup.tsx");
    expect(
      fields
        .filter((field) => field.missing.length > 0)
        .map((field) => `src/ui/${field.file}:${field.line}: add ${field.missing.join(" ")} to the text field`),
    ).toEqual([]);
  });

  it("do not count an attribute that is commented out", () => {
    const source = `<input
      // spellCheck={false}
      {/* autoCorrect="off" */}
    />`;
    expect(textFields(source)).toEqual([{ line: 1, missing: REQUIRED }]);
  });
});
