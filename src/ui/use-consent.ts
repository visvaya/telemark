import { useSyncExternalStore } from "react";
import type { Consent, ConsentStore } from "../storage/consent-store";

/** The player's answers about data, as they change; null until they are read. */
export function useConsent(store: ConsentStore): Consent | null {
  // The same in a tree rendered to text, as tests render the screens.
  return useSyncExternalStore(store.subscribe, store.get, store.get);
}
