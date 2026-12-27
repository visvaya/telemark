/**
 * What concerns the player's data, set up beside the game at the start of the page: the answers, the reports of
 * errors, the visit counter and the questions. Error reports need the address the build writes into the page, and
 * both they and the counter only ever run for a person on the published address.
 */
import { createRoot } from "react-dom/client";
import type { ErrorWatch } from "../error-reports/error-watch";
import { reportErrors } from "../error-reports/reporter";
import { GAME_VERSION } from "../game/version";
import { addVisitCounter, countsVisits } from "../pwa/visit-counter";
import { consentStore, type ConsentStore, type ConsentTopic } from "../storage/consent-store";
import { detectBackend } from "../storage/save-store";
import { ConsentBar } from "./consent-bar";

/** What the screens need of it. */
export interface Privacy {
  consent: ConsentStore;
  /** Whether this copy of the game can send error reports. */
  reports: boolean;
  onScreen: (name: string) => void;
}

function sendingTo(dsn: string, consent: ConsentStore) {
  return async () => {
    const { sentrySender } = await import("../error-reports/sentry-send");
    const page = { origin: location.origin, release: `telemark@${GAME_VERSION}`, userAgent: navigator.userAgent };
    return sentrySender(dsn, page, () => consent.get()?.reports?.allowed === true);
  };
}

export function startPrivacy(errors: ErrorWatch): { privacy: Privacy; showQuestions: () => void } {
  const consent = consentStore(detectBackend(), () => new Date().toISOString());
  const visitor = { hostname: location.hostname, userAgent: navigator.userAgent, webdriver: navigator.webdriver };
  const player = countsVisits(visitor, true);
  // The single-file page has nothing to fetch, the sender's code included.
  const dsn =
    import.meta.env.MODE === "single-file"
      ? ""
      : (document.querySelector('meta[name="telemark-error-reports"]')?.getAttribute("content") ?? "");
  const reports = dsn !== "";
  if (player && reports) reportErrors(errors, consent, sendingTo(dsn, consent));
  // Counted by the answer as stored: one given now takes effect on the next load.
  void consent.load().then(() => {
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
