import type { ConsentStore, ConsentTopic } from "../storage/consent-store";
import { UI_TEXT } from "../text/ui-text";
import { typeset } from "./typeset";
import { useConsent } from "./use-consent";

interface Props {
  consent: ConsentStore;
  /** Whether this copy of the game can send error reports. */
  reports: boolean;
}

/** The two answers about data, in the settings, where either is given or taken back at any time. */
export function PrivacySwitches({ consent, reports }: Props) {
  const answers = useConsent(consent);
  const { settings: text, consent: asked } = UI_TEXT;
  const toggle = (topic: ConsentTopic, names: { on: string; off: string; note: string }) => {
    const on = answers?.[topic]?.allowed === true;
    const noteId = `consent-${topic}-note`;
    return (
      <>
        <button
          type="button"
          className="row pixel-button"
          aria-describedby={noteId}
          onClick={() => void consent.answer(topic, !on)}
        >
          {on ? names.on : names.off}
        </button>
        <p className="note" id={noteId}>
          {typeset(names.note)}
        </p>
      </>
    );
  };
  return (
    <>
      {reports && toggle("reports", { on: text.reportsOn, off: text.reportsOff, note: text.reportsNote })}
      {toggle("visits", { on: text.countVisitsOn, off: text.countVisitsOff, note: text.countVisitsNote })}
      <p className="note">{typeset(asked.underAge)}</p>
    </>
  );
}
