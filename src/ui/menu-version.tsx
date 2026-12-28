import { useEffect, useEffectEvent, useReducer, useState } from "react";
import { GAME_VERSION, versionLabel } from "../game/version";
import { PWA_CONFIG } from "../pwa/pwa-config";
import { reduceUpdateCheck } from "../pwa/offline-state";
import { UI_TEXT } from "../text/ui-text";
import { CHECK_ROWS, PixelIcon, REFRESH_ROWS } from "./pixel-icon";
import type { OfflineSupportView } from "./use-offline-state";

/** What the version in the menu's header shows now, and what pressing it does. */
export interface MenuVersionView {
  /** Whether this copy can look for a release at all (the single-file page cannot). */
  checkable: boolean;
  /** `normal`, `checking`, `current` (the game is the newest) or `waiting` (a found release waits). */
  kind: "normal" | "checking" | "current" | "waiting";
  text: string;
  label: string;
  disabled: boolean;
  onPress: () => void;
  /** What a check answered, for the live region of the menu; null when there is nothing to say. */
  answer: string | null;
  answerError: boolean;
}

/**
 * The version of the game in the header: pressing it checks for a newer release; a release that waits opens the
 * update dialog, and an answer that the game is the newest shows in its place for a moment. What a failed or
 * running check says is given back as `answer`, for the menu's live region outside the rows.
 */
export function useMenuVersion(
  offline: OfflineSupportView,
  waiting: boolean,
  onOpenDialog: () => void,
): MenuVersionView {
  const { state, updates } = offline;
  const [check, dispatch] = useReducer(reduceUpdateCheck, "idle");
  // The failures counted when the last check started: one more since then is the release that check found.
  const [failuresAtCheck, setFailuresAtCheck] = useState(state?.updateFailures ?? 0);
  const checking = check === "checking";
  const current = check === "latest";
  const dismissLater = useEffectEvent(() => dispatch("dismiss"));
  useEffect(() => {
    if (check !== "latest") return undefined;
    const timer = setTimeout(dismissLater, PWA_CONFIG.LATEST_NOTE_SHOWN_S * 1000);
    return () => clearTimeout(timer);
  }, [check]);
  // A waiting release takes the header over while it waits; a check started before it no longer shows.
  const checkAgain = () => {
    if (checking || updates === null) return;
    setFailuresAtCheck(state?.updateFailures ?? 0);
    dispatch("start");
    void updates.checkNow().then(dispatch);
  };
  if (updates === null) {
    return {
      checkable: false,
      kind: "normal",
      text: versionLabel(),
      label: versionLabel(),
      disabled: true,
      onPress: () => undefined,
      answer: null,
      answerError: false,
    };
  }
  const kind = waiting ? "waiting" : checking ? "checking" : current ? "current" : "normal";
  const downloadFailed = check === "found" && (state?.updateFailures ?? 0) > failuresAtCheck;
  const answer = (() => {
    if (check === "idle" || check === "latest") return null;
    if (check !== "found") return UI_TEXT.offline.check[check];
    if (downloadFailed) return UI_TEXT.offline.check.downloadFailed;
    return waiting ? null : UI_TEXT.offline.check.found;
  })();
  const failed = downloadFailed || check === "unreachable" || check === "unsaved" || check === "unavailable";
  if (kind === "waiting") {
    const version = state?.updateVersion ?? null;
    return {
      checkable: true,
      kind,
      text: UI_TEXT.offline.check.waitingText(version),
      label: UI_TEXT.offline.check.waitingLabel(version),
      disabled: false,
      onPress: onOpenDialog,
      answer,
      answerError: false,
    };
  }
  if (kind === "current") {
    return {
      checkable: true,
      kind,
      text: UI_TEXT.offline.check.currentText(GAME_VERSION),
      label: UI_TEXT.offline.check.currentLabel(GAME_VERSION),
      disabled: false,
      onPress: checkAgain,
      answer,
      answerError: false,
    };
  }
  return {
    checkable: true,
    kind,
    text: versionLabel(),
    label: UI_TEXT.offline.check.normalLabel(GAME_VERSION),
    disabled: checking,
    onPress: checkAgain,
    answer,
    answerError: failed,
  };
}

/** The version line in the menu's header, with the sign of the check or of the newest release. */
export function MenuVersion({ view }: { view: MenuVersionView }) {
  if (!view.checkable) return <p className="menu-version menu-version-plain">{view.text}</p>;
  const sign = view.kind === "current" ? CHECK_ROWS : REFRESH_ROWS;
  return (
    <button
      type="button"
      className={`menu-version menu-version-button menu-version-${view.kind}`}
      aria-label={view.label}
      aria-disabled={view.disabled}
      onClick={view.onPress}
    >
      <span className="menu-version-text">{view.text}</span>
      <PixelIcon rows={sign} width={view.kind === "current" ? 18 : 12} height={view.kind === "current" ? 14 : 12} />
    </button>
  );
}
