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
import { rooms as csRooms } from "../../src/text/rooms/cs";
import { rooms as deRooms } from "../../src/text/rooms/de";
import { rooms as enRooms } from "../../src/text/rooms/en";
import { rooms as fiRooms } from "../../src/text/rooms/fi";
import { rooms as frRooms } from "../../src/text/rooms/fr";
import { rooms as jaRooms } from "../../src/text/rooms/ja";
import { rooms as nbRooms } from "../../src/text/rooms/nb";
import { rooms as plRooms } from "../../src/text/rooms/pl";
import { rooms as skRooms } from "../../src/text/rooms/sk";
import { rooms as slRooms } from "../../src/text/rooms/sl";
import type { RoomsMessages } from "../../src/text/rooms-messages";
import { expect } from "./fixtures";

/** The main catalog and the room catalog of a language, as the screens show them together. */
export type Catalog = Omit<Messages, "rooms"> & { readonly rooms: RoomsMessages & Messages["rooms"] };

const withRooms = (messages: Messages, rooms: RoomsMessages): Catalog => ({
  ...messages,
  rooms: { ...messages.rooms, ...rooms },
});

export const CATALOGS: Readonly<Record<LanguageId, Catalog>> = {
  pl: withRooms(pl, plRooms),
  en: withRooms(en, enRooms),
  de: withRooms(de, deRooms),
  nb: withRooms(nb, nbRooms),
  sl: withRooms(sl, slRooms),
  fi: withRooms(fi, fiRooms),
  fr: withRooms(fr, frRooms),
  ja: withRooms(ja, jaRooms),
  cs: withRooms(cs, csRooms),
  sk: withRooms(sk, skRooms),
};

/** The title of a screen's page in a language. */
export const pageTitle = (language: LanguageId, screen: string): string =>
  CATALOGS[language].pageTitle.withApp(screen, CATALOGS[language].appName);

/** Chooses a language on the settings screen, which is shown in `from`, and waits for its words. */
export async function chooseLanguage(page: Page, from: LanguageId, to: LanguageId): Promise<void> {
  await page.getByRole("combobox", { name: CATALOGS[from].settings.language, exact: true }).selectOption(to);
  await expect(page.getByRole("heading", { level: 1, name: CATALOGS[to].settings.title, exact: true })).toBeVisible();
}
