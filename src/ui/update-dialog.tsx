import { useEffect, useEffectEvent, useRef, useState } from "react";
import { GAME_VERSION, RELEASES_URL } from "../game/version";
import type { OfflineState } from "../pwa/offline-state";
import { UI_TEXT } from "../text/ui-text";
import { CLOSE_ROWS, PixelIcon } from "./pixel-icon";
import { typeset } from "./typeset";
import type { UpdateControls } from "./use-offline-state";

/** The controls inside a dialog that the keyboard can reach, in the order of Tab. */
function focusables(dialog: HTMLElement): HTMLElement[] {
  return Array.from(
    dialog.querySelectorAll<HTMLElement>("button, a[href], input, select, textarea, [tabindex]:not([tabindex='-1'])"),
  ).filter((element) => !element.hasAttribute("disabled") && element.getClientRects().length > 0);
}

/** Gives the focus back to where it was before the dialog opened, or to the menu's version line. */
function restoreFocus(previous: HTMLElement | null): void {
  const target =
    previous !== null && previous !== document.body && previous.isConnected
      ? previous
      : document.querySelector<HTMLElement>(".menu-version-button, .title");
  target?.focus({ preventScroll: true });
}

/**
 * The dialog of a waiting release: what is new, the install, the release notes and the way to close it. The focus
 * goes into it, stays inside while it is open and comes back to where it was when it closes. Escape, the cross and
 * "later" close it; installing stays until the page reloads or the install fails.
 */
export function UpdateDialog({
  state,
  updates,
  onClose,
}: {
  state: OfflineState;
  updates: UpdateControls | null;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const updateRef = useRef<HTMLButtonElement>(null);
  const previous = useRef<HTMLElement | null>(null);
  const [install, setInstall] = useState<"idle" | "installing" | "failed">("idle");
  const onCloseEvent = useEffectEvent(onClose);
  const installing = install === "installing";
  useEffect(() => {
    previous.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    (updateRef.current ?? headingRef.current)?.focus({ preventScroll: true });
    const dialog = dialogRef.current;
    if (dialog === null) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onCloseEvent();
        return;
      }
      if (event.key !== "Tab") return;
      const items = focusables(dialog);
      if (items.length === 0) {
        event.preventDefault();
        return;
      }
      const index = document.activeElement instanceof HTMLElement ? items.indexOf(document.activeElement) : -1;
      const next = index === -1 ? (event.shiftKey ? items.length - 1 : 0) : index + (event.shiftKey ? -1 : 1);
      if (next < 0 || next >= items.length) {
        event.preventDefault();
        items.at(next < 0 ? -1 : 0)?.focus();
      }
    };
    const onFocusIn = (event: FocusEvent) => {
      const target = event.target;
      if (target instanceof Node && !dialog.contains(target))
        (updateRef.current ?? headingRef.current)?.focus({ preventScroll: true });
    };
    document.addEventListener("keydown", onKey, true);
    document.addEventListener("focusin", onFocusIn);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      document.removeEventListener("focusin", onFocusIn);
      const returnTo = previous.current;
      previous.current = null;
      setTimeout(() => restoreFocus(returnTo), 0);
    };
  }, []);
  const onInstall = () => {
    if (installing || updates === null) return;
    const started = updates.installNow(() => setInstall("failed"));
    setInstall(started ? "installing" : "failed");
  };
  const T = UI_TEXT.offline.updateDialog;
  return (
    <div className="update-dialog-layer">
      <div className="update-dialog-veil" aria-hidden="true" />
      <div
        className="update-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="update-dialog-title"
        ref={dialogRef}
      >
        <div className="update-dialog-head">
          <h2 id="update-dialog-title" tabIndex={-1} ref={headingRef}>
            {T.title}
          </h2>
          <button type="button" className="row pixel-button update-dialog-close" aria-label={T.close} onClick={onClose}>
            <PixelIcon rows={CLOSE_ROWS} width={21} height={21} />
          </button>
        </div>
        <p className="update-dialog-version">{state.updateVersion ?? UI_TEXT.offline.updateFound(null)}</p>
        <p className="note">{typeset(T.body(GAME_VERSION))}</p>
        <div className="update-dialog-actions">
          <button
            ref={updateRef}
            type="button"
            className="row pixel-button main-action"
            aria-disabled={installing}
            onClick={onInstall}
          >
            {T.installButton}
          </button>
          <a className="row pixel-button" href={RELEASES_URL} target="_blank" rel="noopener noreferrer">
            {T.whatsNew}
          </a>
          <button type="button" className="row pixel-button" onClick={onClose}>
            {T.later}
          </button>
          <div aria-live="polite">
            {install !== "idle" && (
              <p className="note">{typeset(installing ? UI_TEXT.offline.installing : UI_TEXT.offline.installFailed)}</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
