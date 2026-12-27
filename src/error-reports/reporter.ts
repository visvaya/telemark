/** Sends the errors of the page while the player agrees; the code that sends is loaded for the first of them. */
import type { ConsentStore } from "../storage/consent-store";
import type { ErrorWatch, SeenError } from "./error-watch";

export type SendReport = (seen: SeenError) => void;

export function reportErrors(watch: ErrorWatch, consent: ConsentStore, load: () => Promise<SendReport>): void {
  let sender: Promise<SendReport> | null = null;
  const pass = () => {
    const answer = consent.get()?.reports;
    // Not answered: the errors wait for it.
    if (!answer) return;
    const errors = watch.take();
    if (!answer.allowed || errors.length === 0) return;
    sender ??= load();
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
