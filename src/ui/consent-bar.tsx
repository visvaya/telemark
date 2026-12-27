/**
 * The questions about data, in a tree of their own beside the game's screens, so that they can be asked also when
 * those screens failed: in a narrow frame in the main menu until answered, and above whatever is shown once an
 * error has happened.
 */
import { useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import type { ErrorWatch } from "../error-reports/error-watch";
import type { ConsentStore, ConsentTopic } from "../storage/consent-store";
import { UI_LANGUAGE, UI_TEXT } from "../text/ui-text";
import { PrivacyText } from "./privacy-text";
import { typeset } from "./typeset";
import { useConsent } from "./use-consent";
import { useFocusRescue } from "./use-focus-rescue";

// The place the menu keeps for the frame; there is none on other screens.
let place: HTMLElement | null = null;
const placeListeners = new Set<() => void>();

export function placeConsentBar(element: HTMLElement | null): void {
  place = element;
  for (const listener of placeListeners) listener();
}

function subscribePlace(listener: () => void): () => void {
  placeListeners.add(listener);
  return () => placeListeners.delete(listener);
}

// The texts change with the language, which the page then names (src/ui/language-loading.ts).
function subscribeLanguage(listener: () => void): () => void {
  const observer = new MutationObserver(listener);
  observer.observe(document.documentElement, { attributeFilter: ["lang"] });
  return () => observer.disconnect();
}

interface Props {
  consent: ConsentStore;
  /** The questions that apply to this copy of the game. */
  ask: readonly ConsentTopic[];
  errors: ErrorWatch;
}

function Question({ topic, onAnswer }: { topic: ConsentTopic; onAnswer: (allowed: boolean) => void }) {
  const text = UI_TEXT.consent;
  const summaryId = `consent-${topic}-summary`;
  return (
    <fieldset aria-describedby={summaryId}>
      <legend>{typeset(text[topic].question)}</legend>
      <p className="note" id={summaryId}>
        {typeset(text[topic].summary)}
      </p>
      <div className="consent-answers">
        <button type="button" className="pixel-button" onClick={() => onAnswer(true)}>
          {text.yes}
        </button>
        <button type="button" className="pixel-button" onClick={() => onAnswer(false)}>
          {text.no}
        </button>
      </div>
    </fieldset>
  );
}

export function ConsentBar({ consent, ask, errors }: Props) {
  const answers = useConsent(consent);
  const inMenu = useSyncExternalStore(subscribePlace, () => place);
  const failed = useSyncExternalStore(errors.subscribe, errors.failed);
  useSyncExternalStore(subscribeLanguage, () => UI_LANGUAGE);
  const rescueFocus = useFocusRescue();
  const topics = answers === null ? [] : ask.filter((topic) => answers[topic] === null);
  // Set once an error has brought the frame up: it then stays for the other question too.
  const [raised, setRaised] = useState(false);
  if (!raised && failed && topics.includes("reports")) setRaised(true);
  // Where the screens are gone it stays after the last answer: nothing else is left to hold the focus.
  const shown =
    inMenu === null ? raised && (topics.length > 0 || document.querySelector("h1") === null) : topics.length > 0;
  if (!shown) return null;

  const onAnswer = (topic: ConsentTopic, allowed: boolean) => {
    // The question goes with its answer: the focus moves to the next one, or else to the screen's heading.
    rescueFocus(() => document.querySelector(".consent-bar :is(button, summary)") ?? document.querySelector("h1"));
    void consent.answer(topic, allowed);
  };
  const text = UI_TEXT.consent;
  const bar = (
    <section className="consent-bar" aria-label={text.label}>
      <p>
        {typeset(text.summary)} {typeset(text.underAge)}
      </p>
      {topics.map((topic) => (
        <Question key={topic} topic={topic} onAnswer={(allowed) => onAnswer(topic, allowed)} />
      ))}
      <details>
        <summary>{typeset(text.details)}</summary>
        <PrivacyText />
      </details>
    </section>
  );
  return inMenu === null ? <div className="screen consent-host">{bar}</div> : createPortal(bar, inMenu);
}
