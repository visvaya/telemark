import { describe, expect, it } from "vitest";
import { fontDraws } from "../render/pixel-font";
import { latinLetters } from "./name-letters";

const spelled = (text: string) => latinLetters(text, fontDraws);

/** The text as typing it gives it: each character goes to what was made of the ones before. */
const typed = (text: string) => Array.from(text).reduce((written, ch) => spelled(written + ch).text, "");

/** A character of the emoji blocks, built from its code. */
const PICTOGRAPH = String.fromCodePoint(0x1f600);

const SPELLINGS: [string, string][] = [
  // Drawn as written.
  ["Łukasz Żółć", "Łukasz Żółć"],
  ["Þóra Ðal-Ķīlis", "Þóra Ðal-Ķīlis"],
  // Cyrillic, ICAO Doc 9303.
  ["Шевченко", "Shevchenko"],
  ["Щербаков", "Shcherbakov"],
  ["Юрий Соколов", "Iurii Sokolov"],
  ["Ольга Мякишева", "Olga Miakisheva"],
  ["Подъячев", "Podieiachev"],
  ["Ёлкин", "Elkin"],
  // The letters of Ukrainian alone start a word with a y.
  ["Євген Андрієнко", "Yevgen Andriienko"],
  ["Їжакевич Андрії", "Yizhakevich Andrii"],
  // An apostrophe inside a word does not start one.
  ["Григор'єв", "Grigor'iev"],
  ["Мар’їн", "Mar'in"],
  ["Лук’яненко", "Luk'ianenko"],
  ["'Єва'", "'Yeva'"],
  ["Ђорђе Ћирић", "Dorde Ciric"],
  // Letters of Kazakh and others that are a variant of a letter.
  ["Қайрат Нұрсұлтан", "Kairat Nursultan"],
  ["Әлия Өмірзақ", "Aliia Omirzak"],
  ["Үміт Шаң Жауһар", "Umit Shan Zhauhar"],
  // Greek, ELOT 743.
  ["Παπαδόπουλος", "Papadopoulos"],
  ["ΓΕΩΡΓΙΟΥ", "GEORGIOU"],
  ["Ευαγγελία", "Evangelia"],
  ["Ευτυχία", "Eftychia"],
  ["Αυγή Ναύπλιος", "Avgi Nafplios"],
  ["Μπάμπης", "Bampis"],
  ["Ξενοφών Θωίδης", "Xenofon Thoidis"],
  ["Έλεγξ Μελαγχρινός", "Elenx Melanchrinos"],
  // Letters the game has none of: their base letter.
  ["Nguyễn Thị Hồng", "Nguyen Thi Hong"],
  ["Ǘrsula Ṩ", "Ursula S"],
  ["Ａｂｅ　Ｎｏｒｉ", "Abe Nori"],
  ["ﬁn", "fin"],
  // Letters Unicode does not take apart.
  ["Əli Ɓello Ǥáldu ɛɔ", "Ali Bello Gáldu eo"],
  ["O’Brien", "O'Brien"],
  ["STRAẞE", "STRAßE"],
];

describe("a name in the letters of the game", () => {
  it.each(SPELLINGS)("writes “%s” as “%s”, nothing missing", (name, latin) => {
    expect(spelled(name)).toEqual({ text: latin, missing: false });
  });

  it.each(SPELLINGS)("gives the same for “%s” typed letter by letter", (name) => {
    expect(typed(name)).toBe(spelled(name).text);
  });

  it.each([
    ["佐藤", ""],
    ["さとう", ""],
    ["محمد", ""],
    ["Ola 佐藤", "Ola "],
    [`A${PICTOGRAPH}B@C`, "ABC"],
    // Not all of it can be written, so none of it is.
    ["2½", "2"],
  ])("says that letters are missing from “%s” and leaves “%s”", (name, left) => {
    expect(spelled(name)).toEqual({ text: left, missing: true });
  });

  it("takes a mark that joins no letter off without a word", () => {
    expect(spelled("q̈x")).toEqual({ text: "qx", missing: false });
  });

  it("gives drawn letters only, which stay as they are when read again, whatever the character", () => {
    const wrong = Array.from({ length: 0x10000 }, (_, code) => String.fromCharCode(code)).filter((ch) => {
      const { text } = spelled(`a${ch}`);
      const undrawn = Array.from(text).some((letter) => !fontDraws(letter));
      return undrawn || spelled(text).text !== text;
    });
    expect(wrong).toEqual([]);
  });
});
