import { useEffect, useId, useRef, useState } from "react";
import { readRoomCode } from "../multiplayer/room-rules";
import type { LanguageId } from "../text/language";
import { UI_TEXT } from "../text/ui-text";
import type { Screen } from "./app-screen";
import type { RoomsProps } from "./rooms/rooms-entry";
import { loadRooms, settleRoomsLoad, type RoomsLoadState } from "./rooms-loading";
import { ScreenFrame } from "./screen-frame";
import { useEntryFocus } from "./use-entry-focus";
import { useFocusRescue } from "./use-focus-rescue";
import { useLatest } from "./use-latest";

const L = () => UI_TEXT.rooms.loader;

/** The screen a `#room=CODE` link opens on the first load, and removing its fragment from the address. */
export function useInitialRoomScreen(): Screen {
  const [initialJoin] = useState(() => parseRoomHash(globalThis.location.hash));
  const [initialScreen] = useState<Screen>(() =>
    initialJoin === null ? { kind: "menu" } : { kind: "rooms", join: { code: initialJoin, seq: 1 } },
  );
  useEffect(() => {
    if (initialJoin === null) return;
    globalThis.history.replaceState(
      globalThis.history.state,
      "",
      `${globalThis.location.pathname}${globalThis.location.search}`,
    );
  }, [initialJoin]);
  return initialScreen;
}

/** A `#room=CODE` link followed while the game is open opens the join screen with the code. */
export function useRoomHashLink(show: (next: Screen) => void): void {
  const joinSeq = useRef(1);
  const latestShow = useLatest(show);
  useEffect(() => {
    const onHash = () => {
      const code = parseRoomHash(globalThis.location.hash);
      if (code === null) return;
      globalThis.history.replaceState(
        globalThis.history.state,
        "",
        `${globalThis.location.pathname}${globalThis.location.search}`,
      );
      joinSeq.current += 1;
      latestShow.current({ kind: "rooms", join: { code, seq: joinSeq.current } });
    };
    globalThis.addEventListener("hashchange", onHash);
    return () => globalThis.removeEventListener("hashchange", onHash);
  }, [latestShow]);
}

/**
 * The code in a `#room=CODE` fragment, or null when the fragment names no room.
 */
export function parseRoomHash(hash: string): string | null {
  const match = /^#room=(.*)$/u.exec(hash);
  if (match === null) return null;
  let text = match[1] ?? "";
  try {
    text = decodeURIComponent(text);
  } catch {
    return null;
  }
  return readRoomCode(text);
}

type Props = RoomsProps & {
  /** The language shown, whose room texts are fetched and replaced when it changes. */
  language: LanguageId;
};

/** Loads the multiplayer screens and their texts as chunks of their own, with a frame while they arrive. */
export function RoomsLoader({ onExit, setEscapeAction, language, focusOnEntry, ...props }: Props) {
  const [load, setLoad] = useState<RoomsLoadState>({ kind: "loading" });
  const [request, setRequest] = useState(() => ({ language, tries: 0 }));
  if (request.language !== language) setRequest({ language, tries: 0 });
  const headingRef = useRef<HTMLHeadingElement>(null);
  const noteId = useId();
  const rescueFocus = useFocusRescue();
  // A visit by a link moves no focus: the frame must not take one that the screen after it leaves behind.
  useEntryFocus(headingRef, focusOnEntry && load.kind !== "ready");

  useEffect(() => {
    return loadRooms(request.language, (result) => {
      setLoad((now) => settleRoomsLoad(now, result));
    });
  }, [request]);

  useEffect(() => {
    if (load.kind === "ready") return undefined;
    setEscapeAction(() => onExit());
    return () => {
      setEscapeAction(null);
    };
  }, [load.kind, onExit, setEscapeAction]);

  if (load.kind === "ready") {
    const Rooms = load.module.RoomsApp;
    // After another try the focus stands on the heading of the frame, so the screen that follows takes it over.
    const takesFocus = focusOnEntry || request.tries > 0;
    return <Rooms {...props} focusOnEntry={takesFocus} onExit={onExit} setEscapeAction={setEscapeAction} />;
  }
  const retry = () => {
    // The failed screen with its button gives way to the waiting line: the heading keeps the focus in sight.
    rescueFocus(() => headingRef.current);
    setLoad({ kind: "loading" });
    setRequest((now) => ({ language: now.language, tries: now.tries + 1 }));
  };
  // The sheet of the rooms is not there yet, or did not arrive: only the parts every screen has. The way back is
  // there while waiting too, as a request may stay unanswered for long and an installed game has no back button.
  const failed = load.kind === "failed";
  return (
    <ScreenFrame title={UI_TEXT.menu.multiplayer} headingRef={headingRef} headingDescribedBy={noteId}>
      <p id={noteId} className={failed ? "note error" : "note"} role="status">
        {failed ? L().failed : L().waiting}
      </p>
      <div className="screen-actions">
        {failed && (
          <button type="button" className="row pixel-button main-action" onClick={retry}>
            {UI_TEXT.challenge.retry}
          </button>
        )}
        <button type="button" className="row pixel-button" onClick={onExit}>
          {UI_TEXT.back}
        </button>
      </div>
    </ScreenFrame>
  );
}
