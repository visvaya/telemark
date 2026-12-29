/**
 * The questions about data, in a tree of their own beside the game's screens, so that they can be asked also when
 * those screens failed: in a narrow frame in the main menu until answered, and above whatever is shown once an
 * error has happened.
 */
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import type { ErrorWatch } from "../error-reports/error-watch";
import type { ConsentStore, ConsentTopic } from "../storage/consent-store";
import { UI_LANGUAGE, UI_TEXT } from "../text/ui-text";
import { PrivacyText } from "./privacy-text";
import { typeset } from "./typeset";
import { useConsent } from "./use-consent";
import { useFocusRescue } from "./use-focus-rescue";

// The place the menu keeps for the frame, there is none on other screens; and whether a jump covers the page.
let place: HTMLElement | null = null;
let covered = false;
const placeListeners = new Set<() => void>();

function tellPlace(): void {
  for (const listener of placeListeners) listener();
}

export function placeConsentBar(element: HTMLElement | null): void {
  place = element;
  tellPlace();
}

/** For the jump screen, which covers the whole page: a question under it could be answered unseen, by keyboard. */
export function coverConsentBar(element: HTMLElement | null): void {
  covered = element !== null;
  tellPlace();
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
        <button type="button" className="row pixel-button" onClick={() => onAnswer(true)}>
          {text.yes}
        </button>
        <button type="button" className="row pixel-button" onClick={() => onAnswer(false)}>
          {text.no}
        </button>
      </div>
    </fieldset>
  );
}

export function ConsentBar({ consent, ask, errors }: Props) {
  const answers = useConsent(consent);
  const inMenu = useSyncExternalStore(subscribePlace, () => place);
  const underJump = useSyncExternalStore(subscribePlace, () => covered);
  const failed = useSyncExternalStore(errors.subscribe, errors.failed);
  useSyncExternalStore(subscribeLanguage, () => UI_LANGUAGE);
  const rescueFocus = useFocusRescue();
  const topics = answers === null ? [] : ask.filter((topic) => answers[topic] === null);
  // After the last question of the menu is answered its list may have scrolled to reach them; the menu goes back
  // to its top so the heading that takes the focus and its rows stand where the screen began.
  const questionsInMenu = useRef(false);
  useEffect(() => {
    const shownInMenu = inMenu !== null && topics.length > 0;
    if (questionsInMenu.current && !shownInMenu && inMenu !== null) {
      const screen = inMenu.closest(".screen");
      if (screen instanceof HTMLElement) screen.scrollTop = 0;
    }
    questionsInMenu.current = shownInMenu;
  }, [inMenu, topics.length]);
  // Set once an error has brought the frame up: it then stays for the other question too.
  const [raised, setRaised] = useState(false);
  if (!raised && failed && topics.includes("reports")) setRaised(true);
  // Where the screens are gone it stays after the last answer: nothing else is left to hold the focus.
  const screensGone = document.querySelector("#root")?.childElementCount === 0;
  const above = !underJump && raised && (topics.length > 0 || screensGone);
  const shown = inMenu === null ? above : topics.length > 0;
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
