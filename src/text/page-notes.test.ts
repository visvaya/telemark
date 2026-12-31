// The notes a player can see before the game starts are plain HTML in index.html, in every language: the game that
// would translate them is not there yet. This keeps them equal to the catalogs and tries the page's classic script
// that picks the language.
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { detectLanguage, LANGUAGE_IDS } from "./language";
import type { Messages } from "./messages";
import type { RoomsMessages } from "./rooms-messages";

const CATALOGS = import.meta.glob<{ messages: Messages }>("./locales/*.ts", { eager: true });
const ROOM_CATALOGS = import.meta.glob<{ rooms: RoomsMessages }>("./rooms/*.ts", { eager: true });
const PAGE = readFileSync(new URL("../../index.html", import.meta.url), "utf8");
/**
 * The page as one line, without the space the formatter leaves inside a closing bracket, and with the only entity its
 * texts use read as its character.
 */
const FLAT = PAGE.replaceAll(/[ \t\r\n]+/g, " ")
  .replaceAll(" >", ">")
  .replaceAll("&nbsp;", String.fromCodePoint(0xa0));
const SCRIPT = PAGE.split("<script>")[1]?.split("</script>")[0] ?? "";

const catalogOf = (id: string): Messages => {
  const catalog = CATALOGS[`./locales/${id}.ts`];
  if (catalog === undefined) throw new Error(`no catalog of ${id}`);
  return catalog.messages;
};

/** A note of one language as the page writes it, hidden or not. */
const note = (id: string, text: string): RegExp => {
  const escaped = text.replaceAll(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);
  return new RegExp(`<span lang="${id}"(?: hidden)?> ?${escaped} ?</span>`);
};

/** The language of the notes the page's script leaves shown in a browser with these preferences. */
function shownFor(navigator: { languages?: readonly string[]; language?: string }): string[] {
  const notes = LANGUAGE_IDS.map((id) => ({ lang: id, hidden: id !== "en", getAttribute: () => id }));
  const element = { hidden: true, textContent: "", getAttribute: () => null };
  const document = {
    querySelectorAll: () => notes,
    querySelector: () => null,
    getElementById: () => element,
    documentElement: { setAttribute: () => {} },
  };
  runInNewContext(SCRIPT, { document, navigator });
  return notes.filter((entry) => !entry.hidden).map((entry) => entry.lang);
}

describe("the notes of the page a player can see before the game starts", () => {
  it.each(LANGUAGE_IDS)("are in index.html as the catalog of %s has them", (id) => {
    const { page, punctuation } = catalogOf(id);
    // Japanese puts no space after its comma.
    const space = id === "ja" ? "" : " ";
    const loading = `${page.loading}${space}<a href="/">${page.reload}</a>${punctuation.sentenceEnd}`;
    expect(FLAT).toMatch(note(id, loading));
    expect(FLAT).toMatch(note(id, page.oldBrowser));
    expect(FLAT).toMatch(note(id, page.noScript));
  });

  it.each(LANGUAGE_IDS)("are shown in %s to a browser that asks for it", (id) => {
    expect(shownFor({ languages: [`${id}-XX`] })).toEqual([id]);
  });

  it("are shown in the language the game would take for the same browser", () => {
    for (const languages of [["nn-NO"], ["no"], ["DE-at"], ["ru", "cs-CZ", "en"], ["ru", "uk"], []]) {
      expect(shownFor({ languages })).toEqual([detectLanguage(languages)]);
    }
  });

  it("are shown where a browser names one language only, or none", () => {
    expect(shownFor({ language: "fi-FI" })).toEqual(["fi"]);
    expect(shownFor({})).toEqual(["en"]);
  });
});

// The room catalogs arrive after the page's notes have been shown, so no note of the page may live in them.
describe("the room catalogs", () => {
  it.each(LANGUAGE_IDS)("are there for %s and hold no note of the page", (id) => {
    const catalog = ROOM_CATALOGS[`./rooms/${id}.ts`];
    if (catalog === undefined) throw new Error(`no room catalog of ${id}`);
    expect("page" in catalog.rooms).toBe(false);
  });

  it("have no language of their own", () => {
    const ids = Object.keys(ROOM_CATALOGS).map((path) => path.replace(/^\.\/rooms\/(.*)\.ts$/u, "$1"));
    expect(ids.filter((id) => !(LANGUAGE_IDS as readonly string[]).includes(id))).toEqual([]);
  });
});
