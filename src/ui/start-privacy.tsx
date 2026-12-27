/**
 * What concerns the player's data beside the game: the screens' share of the answers, the visit counter and the
 * questions. The reports of errors are set up before it (src/start-reports.ts).
 */
import { createRoot } from "react-dom/client";
import { addVisitCounter, countsVisits } from "../pwa/visit-counter";
import type { started } from "../start-reports";
import type { ConsentStore, ConsentTopic } from "../storage/consent-store";
import { ConsentBar } from "./consent-bar";

/** What the screens need of it. */
export interface Privacy {
  consent: ConsentStore;
  /** Whether this copy of the game can send error reports. */
  reports: boolean;
  onScreen: (name: string) => void;
}

export function startPrivacy({ errors, consent, visitor, player, reports, read }: typeof started): {
  privacy: Privacy;
  showQuestions: () => void;
} {
  // Counted by the answer as stored: one given now takes effect on the next load.
  void read.then(() => {
    if (countsVisits(visitor, consent.get()?.visits?.allowed === true)) addVisitCounter<HTMLScriptElement>(document);
  });
  // Another window may have answered, or taken an answer back.
  globalThis.addEventListener("storage", () => void consent.load());
  const ask: ConsentTopic[] = player ? (reports ? ["reports", "visits"] : ["visits"]) : [];
  return {
    privacy: { consent, reports, onScreen: errors.setScreen },
    showQuestions: () => {
      // Before the game's screens, so that what is asked over one of them is seen.
      const host = document.createElement("div");
      document.body.prepend(host);
      createRoot(host).render(<ConsentBar consent={consent} ask={ask} errors={errors} />);
    },
  };
}
