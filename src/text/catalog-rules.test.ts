import { describe, expect, it } from "vitest";
import { catalogProblems } from "./test-support/catalog-rules";
import { UI_TEXT } from "./ui-text";

const polish = {
  title: "Skocznie",
  app: "Telemark",
  empty: "",
  levels: ["słaby", "dobry"],
  nested: { back: "Wstecz" },
  count: (count: number) => `Skocznie: ${count}`,
  swatch: (team: string, part: string) => `${team}, ${part}: kolor`,
  keys: (keys: readonly string[], on: boolean) => `Klawisze ${keys.join(", ")}: ${on ? "wł." : "wył."}`,
  record: (holder: string, shown: boolean) => (shown ? `Rekord: ${holder}` : "Brak rekordu"),
  hud: (name: string, round: number) => `${name.toUpperCase()} · ${round}. SERIA`,
  value: (distance: string) => `${distance} +`,
};

const english: typeof polish = {
  title: "Hills",
  app: "Telemark",
  empty: "",
  levels: ["weak", "good"],
  nested: { back: "Back" },
  count: (count) => `Hills: ${count}`,
  swatch: (team, part) => `${team}, ${part}: colour`,
  keys: (keys, on) => `Keys ${keys.join(", ")}: ${on ? "on" : "off"}`,
  record: (holder, shown) => (shown ? `Record: ${holder}` : "No record"),
  hud: (name, round) => `ROUND ${round} · ${name.toUpperCase()}`,
  value: (distance) => `${distance} +`,
};

const problems = (changed: Record<string, unknown>, japanese = false) =>
  catalogProblems(polish, { ...english, ...changed }, { allowSame: ["app"], japanese });

/** One branch of a function left in Polish. */
const half = (holder: string, shown: boolean) => (shown ? `Record: ${holder}` : "Brak rekordu");
/** Each leaves out a value the Polish text shows. */
const oneKey = (keys: readonly string[]) => `Keys ${keys[0] ?? ""}`;
const noHolder = (holder: string, shown: boolean) => (shown ? "Record" : `No record ${holder}`);
const broken = () => {
  throw new Error("broken");
};
const oneBranch = (holder: string, shown: boolean) => (shown ? `Record: ${holder}` : broken());

describe("the rules of a translated catalog", () => {
  it("accept a full translation", () => {
    expect(problems({})).toEqual([]);
  });

  it("report other keys, another length and another kind of value", () => {
    expect(problems({ nested: {} })).toEqual(["nested: different keys"]);
    expect(problems({ nested: { back: "Back", more: "More" } })).toEqual(["nested: different keys"]);
    expect(problems({ levels: ["weak"] })).toEqual(["levels: different keys"]);
    expect(problems({ title: () => "Hills" })).toEqual(["title: different kind of value"]);
  });

  it("report an empty text where the Polish one is not", () => {
    expect(problems({ levels: ["weak", ""] })).toEqual(["levels.1: empty"]);
    expect(problems({ record: (holder: string, shown: boolean) => (shown ? holder : "") })).toEqual(["record: empty"]);
  });

  it("report a text left in Polish unless its path is allowed", () => {
    expect(problems({ title: "Skocznie" })).toEqual(["title: same as the source"]);
    expect(problems({ count: polish.count })).toEqual(["count: same as the source"]);
    expect(problems({ record: half })).toEqual(["record: same as the source"]);
    expect(catalogProblems(polish, english, { allowSame: [] })).toEqual(["app: same as the source"]);
  });

  it("report a value the Polish text shows and the translation leaves out", () => {
    expect(problems({ count: () => "Hills" })).toEqual(["count: ignores a value"]);
    expect(problems({ swatch: (team: string) => `${team}: colour` })).toEqual(["swatch: ignores a value"]);
    expect(problems({ keys: oneKey })).toEqual(["keys: ignores a value"]);
    expect(problems({ record: noHolder })).toEqual(["record: ignores a value"]);
  });

  it("report a function that gives no text", () => {
    expect(problems({ count: broken })).toEqual(["count: gives no text"]);
  });

  it("report a function that gives no text for one of the values", () => {
    expect(problems({ record: oneBranch })).toEqual(["record: gives no text"]);
  });

  it("report English left in the Japanese catalog, on request", () => {
    expect(problems({ title: "Hills" }, true)).toContain("title: no Japanese");
    expect(problems({ title: "Hills" })).toEqual([]);
    expect(problems({ title: "DSJ2 のジャンプ台" }, true)).not.toContain("title: no Japanese");
    expect(problems({ app: "Telemark", value: polish.value }, true)).not.toContain("app: no Japanese");
    expect(problems({ count: (count: number) => `台: ${count}` }, true)).not.toContain("count: no Japanese");
    expect(problems({}, true)).toContain("count: no Japanese");
  });

  it("finds in the Polish catalog against itself only texts that are the same", () => {
    const found = catalogProblems(UI_TEXT, UI_TEXT, { allowSame: [] });
    expect(found.filter((problem) => !problem.endsWith(": same as the source"))).toEqual([]);
    expect(found).toContain("competition.summary: same as the source");
  });
});
