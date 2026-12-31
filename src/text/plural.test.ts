import { describe, expect, it } from "vitest";
import { LANGUAGE_IDS } from "./language";
import { pluralForm, pluralIn } from "./plural";
import { UI_TEXT } from "./ui-text";

describe("the Polish plural form", () => {
  it("follows the count", () => {
    expect([1, 2, 4, 5, 11, 12, 14, 21, 22, 24, 25, 0, 102, 112].map(pluralForm)).toEqual([
      "one",
      "few",
      "few",
      "many",
      "many",
      "many",
      "many",
      "many",
      "few",
      "few",
      "many",
      "many",
      "few",
      "many",
    ]);
  });

  it("names the competitions of the setup's start button", () => {
    expect(UI_TEXT.competition.summary(1)).toBe("1 konkurs");
    expect(UI_TEXT.competition.summary(3)).toBe("3 konkursy");
    expect(UI_TEXT.competition.summary(13)).toBe("13 konkursów");
    expect(UI_TEXT.competition.summary(23)).toBe("23 konkursy");
    expect(UI_TEXT.competition.eventCount(5)).toBe("5 konkursów");
  });

  it("names the players of a game of turns", () => {
    expect(UI_TEXT.turns.playerCount(1)).toBe("1 gracz");
    expect(UI_TEXT.turns.playerCount(2)).toBe("2 graczy");
    expect(UI_TEXT.turns.playerCount(4)).toBe("4 graczy");
    expect(UI_TEXT.turns.playerCount(5)).toBe("5 graczy");
    expect(UI_TEXT.turns.playerCount(22)).toBe("22 graczy");
  });
});

describe("the plural forms of the other languages", () => {
  const counts = [0, 1, 2, 3, 4, 5, 11, 12, 21, 22, 25, 101, 102];
  const forms = { zero: "zero", one: "one", two: "two", few: "few", many: "many", other: "other" };

  it.each(LANGUAGE_IDS.filter((id) => id !== "pl"))("follow the categories of Intl in %s", (id) => {
    const rules = new Intl.PluralRules(id);
    const plural = pluralIn(id);
    expect(counts.map((count) => plural(count, forms))).toEqual(counts.map((count) => rules.select(count)));
  });

  it("takes the other form for a category that has none of its own", () => {
    expect(pluralIn("cs")(2, { one: "konkurs", other: "konkursů" })).toBe("konkursů");
  });
});
