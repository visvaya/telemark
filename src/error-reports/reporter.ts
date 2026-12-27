/** Sends the errors of the page while the player agrees; the code that sends is loaded for the first of them. */
import type { ConsentStore } from "../storage/consent-store";
import type { ErrorWatch, SeenError } from "./error-watch";

export type SendReport = (seen: SeenError) => void;

// A chunk that is gone, after a new release, stays gone: not asked for with every error.
const SENDER_LOAD_LIMIT = 3;

export function reportErrors(watch: ErrorWatch, consent: ConsentStore, load: () => Promise<SendReport>): void {
  let sender: Promise<SendReport> | null = null;
  let loads = 0;
  const pass = () => {
    const answer = consent.get()?.reports;
    // Not answered: the errors wait for it.
    if (!answer) return;
    const errors = watch.take();
    if (!answer.allowed || errors.length === 0) return;
    if (sender === null) {
      if (loads >= SENDER_LOAD_LIMIT) return;
      loads += 1;
      sender = load();
    }
    sender
      .then(
        (send) => errors.forEach(send),
        () => {
          // Offline, say: these are dropped, and the next error tries again.
          sender = null;
        },
      )
      // A failure to send must not become an error to send.
      .catch(() => undefined);
  };
  watch.subscribe(pass);
  consent.subscribe(pass);
  pass();
}
