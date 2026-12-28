import { useEffect, useRef, useState } from "react";
import { GAME_VERSION } from "../game/version";
import { UI_TEXT } from "../text/ui-text";
import { ScreenFrame } from "./screen-frame";
import { readStorageUsage, storageUsageNote } from "./storage-usage";
import { typeset } from "./typeset";
import { useEntryFocus } from "./use-entry-focus";

interface Props {
  onBack: () => void;
  /** Whether the heading takes the keyboard focus when the screen appears. */
  focusOnEntry: boolean;
}

/** Steps under a heading of their own: the name of each, then what to do. */
function Steps({ steps }: { steps: readonly { title: string; text: string }[] }) {
  return (
    <dl className="info-list">
      {steps.map((step) => (
        <div key={step.title} className="info-entry">
          <dt>{step.title}</dt>
          <dd>{typeset(step.text)}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The bytes the game takes on the device, read once the screen opens; undefined while the browser counts. */
function useStorageUsage(): number | null | undefined {
  const [usage, setUsage] = useState<number | null | undefined>(undefined);
  useEffect(() => {
    let cancelled = false;
    // Outside a secure page the browser has no `navigator.storage`, though its type says otherwise.
    const storage = "storage" in navigator ? navigator.storage : null;
    void readStorageUsage(storage).then((bytes) => {
      if (!cancelled) setUsage(bytes);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  return usage;
}

/**
 * Installing the game as an application, the room it takes on the device and how to remove it, opened from "More".
 */
export function InstallScreen({ onBack, focusOnEntry }: Props) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEntryFocus(headingRef, focusOnEntry);
  const usage = useStorageUsage();
  const T = UI_TEXT.install;
  return (
    <ScreenFrame
      title={T.title}
      headingRef={headingRef}
      bottom={{ name: UI_TEXT.screenBar.version, value: GAME_VERSION }}
    >
      <p className="note">{T.intro}</p>
      <Steps steps={T.steps} />
      <section className="info-section" aria-labelledby="install-storage">
        <h2 id="install-storage">{T.storageTitle}</h2>
        <p className="note" aria-live="polite">
          {usage === undefined ? T.storageChecking : storageUsageNote(usage)}
        </p>
      </section>
      <section className="info-section" aria-labelledby="install-removal">
        <h2 id="install-removal">{T.removalTitle}</h2>
        <Steps steps={T.removal} />
      </section>
      <div className="screen-actions">
        <button type="button" className="row pixel-button main-action" onClick={onBack}>
          {UI_TEXT.back}
        </button>
      </div>
    </ScreenFrame>
  );
}
