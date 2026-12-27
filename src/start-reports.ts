/**
 * The watch on errors and the sending of reports, set up as the first import of src/main.tsx is evaluated. An error
 * thrown from then on, also while the modules of the screens are evaluated, is kept, and sent if the player had
 * agreed: nothing more of the page needs to run for it. Not covered: the modules imported here, evaluated before.
 * Error reports need the address the build writes into the page, and like the visit counter they only ever run for a
 * person on the published address.
 */
import { errorWatch } from "./error-reports/error-watch";
import { reportErrors } from "./error-reports/reporter";
import { GAME_VERSION } from "./game/version";
import { countsVisits } from "./pwa/visit-counter";
import { consentStore } from "./storage/consent-store";
import { detectBackend } from "./storage/save-store";

const errors = errorWatch(globalThis, Date.now);
const consent = consentStore(detectBackend(), () => new Date().toISOString());
const visitor = { hostname: location.hostname, userAgent: navigator.userAgent, webdriver: navigator.webdriver };
const player = countsVisits(visitor, true);
// The single-file page has nothing to fetch, the sender's code included.
const dsn =
  import.meta.env.MODE === "single-file"
    ? ""
    : (document.querySelector('meta[name="telemark-error-reports"]')?.getAttribute("content") ?? "");

async function sender() {
  const { sentrySender } = await import("./error-reports/sentry-send");
  const page = { origin: location.origin, release: `telemark@${GAME_VERSION}`, userAgent: navigator.userAgent };
  return sentrySender(dsn, page, () => consent.get()?.reports?.allowed === true);
}

if (player && dsn !== "") reportErrors(errors, consent, sender);

export const started = {
  errors,
  consent,
  visitor,
  player,
  /** Whether this copy of the game can send error reports. */
  reports: dsn !== "",
  /** The first reading of the stored answers. */
  read: consent.load(),
};
