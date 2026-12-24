// The catalogs of the game, for the tests that run it in another language than Polish.
import type { Page } from "@playwright/test";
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
import { expect } from "./fixtures";

export const CATALOGS: Readonly<Record<LanguageId, Messages>> = { pl, en, de, nb, sl, fi, fr, ja, cs, sk };

/** The title of a screen's page in a language. */
export const pageTitle = (language: LanguageId, screen: string): string =>
  CATALOGS[language].pageTitle.withApp(screen, CATALOGS[language].appName);

/** Chooses a language on the settings screen, which is shown in `from`, and waits for its words. */
export async function chooseLanguage(page: Page, from: LanguageId, to: LanguageId): Promise<void> {
  await page.getByRole("combobox", { name: CATALOGS[from].settings.language, exact: true }).selectOption(to);
  await expect(page.getByRole("heading", { level: 1, name: CATALOGS[to].settings.title, exact: true })).toBeVisible();
}
