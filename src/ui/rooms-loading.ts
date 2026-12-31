import type { ComponentType } from "react";
import roomsCss from "./styles/rooms.css?url";
import type { LanguageId } from "../text/language";
import type { RoomsMessages } from "../text/rooms-messages";
import { setRoomsTexts } from "../text/ui-text";
import { loadStylesheet } from "./load-stylesheet";
import type { RoomsProps } from "./rooms/rooms-entry";

/**
 * The module of the rooms screens, fetched as a chunk of its own.
 * @internal Exported for tests; loadRooms states the module it loads.
 */
export type RoomsModule = { readonly RoomsApp: ComponentType<RoomsProps> };
type RoomTextsModule = { readonly rooms: RoomsMessages };

/**
 * Each language's room catalog is a chunk of its own: the page loads the file when the rooms open, and the
 * service worker keeps all of them for playing without a network. The screen loader keeps the room module and
 * the texts of the language shown together; a rejected import is forgotten so that trying again imports it
 * again. The module is ready only with its stylesheet in the page (see loadStylesheet).
 */
const ROOM_TEXTS: Readonly<Record<LanguageId, () => Promise<RoomTextsModule>>> = {
  pl: () => import("../text/rooms/pl"),
  en: () => import("../text/rooms/en"),
  de: () => import("../text/rooms/de"),
  nb: () => import("../text/rooms/nb"),
  sl: () => import("../text/rooms/sl"),
  fi: () => import("../text/rooms/fi"),
  fr: () => import("../text/rooms/fr"),
  ja: () => import("../text/rooms/ja"),
  cs: () => import("../text/rooms/cs"),
  sk: () => import("../text/rooms/sk"),
};

let pendingModule: Promise<RoomsModule> | null = null;
const pendingTexts = new Map<LanguageId, Promise<RoomsMessages>>();

/** @internal Exported for tests; loadRooms uses it in this module. */
export function loadRoomsModule(): Promise<RoomsModule> {
  if (pendingModule === null) {
    const loading = Promise.all([import("./rooms/rooms-entry"), loadStylesheet(roomsCss)]).then(([module]) => module);
    pendingModule = loading;
    void loading.catch(() => {
      if (pendingModule === loading) pendingModule = null;
    });
  }
  return pendingModule;
}

/** @internal Exported for tests; loadRooms uses it in this module. */
export function loadRoomsTexts(language: LanguageId): Promise<RoomsMessages> {
  const cached = pendingTexts.get(language);
  if (cached !== undefined) return cached;
  const loading = ROOM_TEXTS[language]().then(({ rooms }) => rooms);
  pendingTexts.set(language, loading);
  void loading.catch(() => {
    if (pendingTexts.get(language) === loading) pendingTexts.delete(language);
  });
  return loading;
}

export type RoomsLoadState =
  | { readonly kind: "loading" }
  | { readonly kind: "failed" }
  | { readonly kind: "ready"; readonly module: RoomsModule };

export type RoomsLoaded = Exclude<RoomsLoadState, { readonly kind: "loading" }>;

/** The state after a load finished: a ready module replaces anything, a failure keeps a ready one as it was. */
export function settleRoomsLoad(current: RoomsLoadState, result: RoomsLoaded): RoomsLoadState {
  if (result.kind === "ready") return result;
  return current.kind === "ready" ? current : result;
}

export interface RoomsLoading {
  readonly loadModule: () => Promise<RoomsModule>;
  readonly loadTexts: (language: LanguageId) => Promise<RoomsMessages>;
  readonly applyTexts: (texts: RoomsMessages) => void;
}

const DEFAULT_LOADING: RoomsLoading = {
  loadModule: loadRoomsModule,
  loadTexts: loadRoomsTexts,
  applyTexts: setRoomsTexts,
};

/**
 * Waits for the room module and the texts of one language together, applies the texts when both have arrived
 * and tells whether the rooms are ready or failed. The returned function cancels the wait: a cancelled load
 * changes nothing when its files arrive. A failed download is reported as a failed language download is.
 */
export function loadRooms(
  language: LanguageId,
  onResult: (result: RoomsLoaded) => void,
  deps: RoomsLoading = DEFAULT_LOADING,
): () => void {
  let cancelled = false;
  void Promise.all([deps.loadModule(), deps.loadTexts(language)]).then(
    ([module, texts]) => {
      if (cancelled) return;
      deps.applyTexts(texts);
      onResult({ kind: "ready", module });
    },
    (error: unknown) => {
      reportError(error);
      if (!cancelled) onResult({ kind: "failed" });
    },
  );
  return () => {
    cancelled = true;
  };
}
