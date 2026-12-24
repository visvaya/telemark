// The catalogs of the game, for the tests that run it in another language than Polish.
import type { LanguageId } from "../../src/text/language";
import { messages as cs } from "../../src/text/locales/cs";
import { messages as de } from "../../src/text/locales/de";
import { messages as en } from "../../src/text/locales/en";
import { messages as fi } from "../../src/text/locales/fi";
import { messages as fr } from "../../src/text/locales/fr";
import { messages as ja } from "../../src/text/locales/ja";
import { messages as nb } from "../../src/text/locales/nb";
import { messages as pl } from "../../src/text/locales/pl";
import { messages as sk } from "../../src/text/locales/sk";
import { messages as sl } from "../../src/text/locales/sl";
import type { Messages } from "../../src/text/messages";

export const CATALOGS: Readonly<Record<LanguageId, Messages>> = { pl, en, de, nb, sl, fi, fr, ja, cs, sk };
