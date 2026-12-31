import { useEffect, useEffectEvent, useReducer, useRef, useState } from "react";
import {
  reduceReadinessRetry,
  reduceReinstall,
  reinstallOffered,
  type OfflineState,
  type ReadinessOutcome,
} from "../pwa/offline-state";
import { UI_TEXT } from "../text/ui-text";
import { typeset } from "./typeset";
import { useFocusRescue } from "./use-focus-rescue";
import type { OfflineSupportView, UpdateControls } from "./use-offline-state";

/**
 * Whether the game can be played without a network; when it cannot, why (as far as the page can tell) and a
 * button that checks again. Presses while a check runs make no second check; its answer is said in a live region
 * that stays after the game has become ready. The error behind it shows only with the diagnostics on.
 *
 * When only a new install can mend the stored game (`reinstallOffered`), it also offers that, with the reload it
 * makes said beside it. Presses while it runs do nothing; a failure is said in its live region.
 */
export function OfflineNotice({
  state,
  onRetry,
  onReinstall,
  diagnostics = false,
}: {
  state: OfflineState | null;
  onRetry?: (() => Promise<ReadinessOutcome>) | undefined;
  onReinstall?: (() => Promise<"failed">) | undefined;
  diagnostics?: boolean;
}) {
  const [retry, dispatch] = useReducer(reduceReadinessRetry, "idle");
  const [reinstall, dispatchReinstall] = useReducer(reduceReinstall, "idle");
  const noteRef = useRef<HTMLParagraphElement>(null);
  const rescueFocus = useFocusRescue();
  if (state === null) return null;
  const reinstalling = reinstall === "reinstalling";
  const onReinstallPress = () => {
    if (reinstalling || !onReinstall) return;
    dispatchReinstall("start");
    void onReinstall().then(dispatchReinstall);
  };
  const checking = retry === "checking";
  const onPress = () => {
    if (checking || !onRetry) return;
    // The button goes once the game is ready: the focus goes to the note that says so.
    rescueFocus(() => noteRef.current);
    dispatch("start");
    void onRetry().then(dispatch);
  };
  const cause = state.readiness === "unavailable" ? state.unavailable : null;
  const offerReinstall = onReinstall !== undefined && cause !== null && reinstallOffered(cause.cause, retry);
  return (
    <div className="offline-notice">
      <p className="note" tabIndex={-1} ref={noteRef}>
        {UI_TEXT.offline.readiness[state.readiness]}
      </p>
      {cause && <p className="note">{UI_TEXT.offline.cause[cause.cause]}</p>}
      {cause && diagnostics && cause.detail !== null && <p className="note">{UI_TEXT.offline.detail(cause.detail)}</p>}
      {onRetry && state.readiness === "unavailable" && (
        <button type="button" className="row pixel-button small-button" aria-disabled={checking} onClick={onPress}>
          {UI_TEXT.offline.retry.button}
        </button>
      )}
      {onRetry && (
        <div aria-live="polite">{retry !== "idle" && <p className="note">{UI_TEXT.offline.retry[retry]}</p>}</div>
      )}
      {offerReinstall && (
        <>
          <button
            type="button"
            className="row pixel-button small-button"
            aria-disabled={reinstalling}
            onClick={onReinstallPress}
          >
            {UI_TEXT.offline.reinstall.button}
          </button>
          <p className="note">{UI_TEXT.offline.reinstall.explanation}</p>
        </>
      )}
      {onReinstall && (
        <div aria-live="polite">
          {reinstall !== "idle" && <p className="note">{UI_TEXT.offline.reinstall[reinstall]}</p>}
        </div>
      )}
    </div>
  );
}

/**
 * How long a release has to wait before the note about it shows. On the first launch after an update the browser
 * may report the new release as waiting for a moment before it takes over; a note for that moment would flash.
 */
const UPDATE_NOTE_AFTER_MS = 1500;

/** Whether a release has been waiting for a while, not only for the moment of a takeover. */
export function useLastingWait(waiting: boolean): boolean {
  const [lasting, setLasting] = useState(false);
  useEffect(() => {
    if (!waiting) return undefined;
    const timer = setTimeout(() => setLasting(true), UPDATE_NOTE_AFTER_MS);
    // Once the release no longer waits, a later one waits its own while again.
    return () => {
      clearTimeout(timer);
      setLasting(false);
    };
  }, [waiting]);
  return waiting && lasting;
}

/** The note of a waiting release where it cannot open the dialog: the fact, the install, the slow way. */
function InstallNote({ version, onInstall }: { version: string | null; onInstall: (onFailed: () => void) => boolean }) {
  const [install, setInstall] = useState<"idle" | "installing" | "failed">("idle");
  const installing = install === "installing";
  const onPress = () => {
    if (installing) return;
    // The page reloads once the release has taken over; until then the player is told it is under way.
    const started = onInstall(() => setInstall("failed"));
    setInstall(started ? "installing" : "failed");
  };
  return (
    <div className="framed-note update-note install-note">
      <p className="note update-fact">{typeset(UI_TEXT.offline.updateFound(version))}</p>
      <button type="button" className="row pixel-button small-button" aria-disabled={installing} onClick={onPress}>
        {UI_TEXT.offline.installNow}
      </button>
      <div aria-live="polite">
        {install !== "idle" && (
          <p className="note update-fact">
            {typeset(installing ? UI_TEXT.offline.installing : UI_TEXT.offline.installFailed)}
          </p>
        )}
      </div>
      <p className="note">{typeset(UI_TEXT.offline.slowWay)}</p>
    </div>
  );
}

/** A release has taken over from another window; this page still runs the code it started with. */
function ElsewhereNote({ onReload }: { onReload: (() => void) | undefined }) {
  return (
    <div className="framed-note update-note install-note">
      <p className="note update-fact">{typeset(UI_TEXT.offline.updatedElsewhere)}</p>
      {onReload && (
        <button type="button" className="row pixel-button small-button" onClick={onReload}>
          {UI_TEXT.offline.reload}
        </button>
      )}
    </div>
  );
}

/**
 * That a newer release is waiting and how to get it, framed so it is seen: in the menu of the jump screen and on
 * the challenge screen. It is announced to screen readers when it appears; nothing here takes the focus. The
 * region is empty until then and sits inside a block of its own place, so it leaves no gap in a column of buttons.
 *
 * With `updates` it also offers to install the release at once, or to load a release installed from another
 * window, both by reloading the page. The menu of the jump screen passes no updates: a reload would end the jump
 * that is paused there, so the note there only says what to do. The main menu shows its own dialog and passes
 * `showWaiting` false, so only a release installed from another window is told there.
 */
export function UpdateNotice({
  state,
  updates,
  showWaiting = true,
}: {
  state: OfflineState | null;
  updates?: UpdateControls | null | undefined;
  /** Whether the note says a waiting release; the main menu gives that to its dialog and header. */
  showWaiting?: boolean;
}) {
  const lasting = useLastingWait(state?.updateWaiting === true);
  const shown = showWaiting && lasting;
  const elsewhere = state?.updatedElsewhere === true && !shown;
  return (
    <div aria-live="polite">
      {shown && state && !updates && (
        <p className="note framed-note update-note">{typeset(UI_TEXT.offline.updateWaiting(state.updateVersion))}</p>
      )}
      {shown && state && updates && <InstallNote version={state.updateVersion} onInstall={updates.installNow} />}
      {elsewhere && <ElsewhereNote onReload={updates?.reloadNow} />}
    </div>
  );
}

/**
 * Said under a refusal of an older release: the newer one is looked for at once, as loading the page again serves
 * this release until the newer one is installed.
 */
export function NewerReleaseNotice({ offline }: { offline: OfflineSupportView }) {
  const look = useEffectEvent(() => void offline.updates?.checkNow());
  useEffect(() => {
    look();
  }, []);
  return <UpdateNotice state={offline.state} updates={offline.updates} />;
}
