import { useEffect, useId, useRef, useState, type ComponentType } from "react";
import sharedDeviceCss from "./styles/shared-device.css?url";
import { isCup } from "../game/competition-run";
import { UI_TEXT } from "../text/ui-text";
import { competitionTitle } from "./contest-description";
import { loadStylesheet } from "./load-stylesheet";
import { ScreenFrame } from "./screen-frame";
import type { SharedDeviceProps } from "./shared-device/shared-device-entry";
import { useEntryFocus } from "./use-entry-focus";
import { useFocusRescue } from "./use-focus-rescue";

/** The module of the screens for players who share a device, fetched as a chunk of its own when one is shown. */
type SharedDeviceModule = { readonly SharedDeviceApp: ComponentType<SharedDeviceProps> };
type SharedDeviceLoad =
  | { readonly kind: "loading" }
  | { readonly kind: "failed" }
  | { readonly kind: "ready"; readonly App: ComponentType<SharedDeviceProps> };

let loadedModule: SharedDeviceModule | null = null;
let pendingModule: Promise<SharedDeviceModule> | null = null;

function loadSharedDeviceModule(): Promise<SharedDeviceModule> {
  if (loadedModule !== null) return Promise.resolve(loadedModule);
  if (pendingModule === null) {
    // Ready only with its stylesheet in the page (see loadStylesheet).
    const loading = Promise.all([import("./shared-device/shared-device-entry"), loadStylesheet(sharedDeviceCss)]).then(
      ([module]) => {
        loadedModule = module;
        return module;
      },
    );
    pendingModule = loading;
    void loading.catch(() => {
      if (pendingModule === loading) pendingModule = null;
    });
  }
  return pendingModule;
}

/** Loads the screens and their stylesheet when one is shown, with a frame while they arrive. */
export function SharedDeviceLoader(props: SharedDeviceProps) {
  const [load, setLoad] = useState<SharedDeviceLoad>(() =>
    loadedModule === null ? { kind: "loading" } : { kind: "ready", App: loadedModule.SharedDeviceApp },
  );
  const headingRef = useRef<HTMLHeadingElement>(null);
  const noteId = useId();
  const rescueFocus = useFocusRescue();
  useEntryFocus(headingRef, load.kind !== "ready");
  useEffect(() => {
    if (load.kind !== "loading") return undefined;
    let cancelled = false;
    loadSharedDeviceModule().then(
      (module) => {
        if (!cancelled) setLoad({ kind: "ready", App: module.SharedDeviceApp });
      },
      (error: unknown) => {
        reportError(error);
        if (!cancelled) setLoad({ kind: "failed" });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [load.kind]);
  if (load.kind === "ready") {
    const App = load.App;
    return <App {...props} />;
  }
  const retry = () => {
    rescueFocus(() => headingRef.current);
    setLoad({ kind: "loading" });
  };
  const failed = load.kind === "failed";
  // The way back is there while waiting too, as a request may stay unanswered for long.
  return (
    <ScreenFrame title={competitionTitle(false, isCup(props.run))} headingRef={headingRef} headingDescribedBy={noteId}>
      <div className="shared-device-load">
        <p id={noteId} className={failed ? "note error" : "note"} role="status">
          {failed ? UI_TEXT.sharedDevice.loadError : UI_TEXT.sharedDevice.loading}
        </p>
        <div className="screen-actions">
          {failed && (
            <button type="button" className="row pixel-button main-action" onClick={retry}>
              {UI_TEXT.challenge.retry}
            </button>
          )}
          <button type="button" className="row pixel-button" onClick={props.onBack}>
            {UI_TEXT.back}
          </button>
        </div>
      </div>
    </ScreenFrame>
  );
}
