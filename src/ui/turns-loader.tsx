import { useEffect, useId, useRef, useState, type ComponentType } from "react";
import turnsCss from "./styles/turns.css?url";
import { UI_TEXT } from "../text/ui-text";
import { loadStylesheet } from "./load-stylesheet";
import { ScreenFrame } from "./screen-frame";
import type { TurnsProps } from "./turns/turns-entry";
import { useEntryFocus } from "./use-entry-focus";
import { useFocusRescue } from "./use-focus-rescue";

/** The module of the turns screens, fetched as a chunk of its own when one is opened. */
type TurnsModule = { readonly TurnsApp: ComponentType<TurnsProps> };
type TurnsLoad =
  | { readonly kind: "loading" }
  | { readonly kind: "failed" }
  | { readonly kind: "ready"; readonly App: ComponentType<TurnsProps> };

let loadedModule: TurnsModule | null = null;
let pendingModule: Promise<TurnsModule> | null = null;

function loadTurnsModule(): Promise<TurnsModule> {
  if (loadedModule !== null) return Promise.resolve(loadedModule);
  if (pendingModule === null) {
    // Ready only with its stylesheet in the page (see loadStylesheet).
    const loading = Promise.all([import("./turns/turns-entry"), loadStylesheet(turnsCss)]).then(([module]) => {
      loadedModule = module;
      return module;
    });
    pendingModule = loading;
    void loading.catch(() => {
      if (pendingModule === loading) pendingModule = null;
    });
  }
  return pendingModule;
}

/** Loads the turns screens and their stylesheet when opened, with a frame while they arrive. */
export function TurnsLoader(props: TurnsProps) {
  const [load, setLoad] = useState<TurnsLoad>(() =>
    loadedModule === null ? { kind: "loading" } : { kind: "ready", App: loadedModule.TurnsApp },
  );
  const headingRef = useRef<HTMLHeadingElement>(null);
  const noteId = useId();
  const rescueFocus = useFocusRescue();
  useEntryFocus(headingRef, load.kind !== "ready");
  useEffect(() => {
    if (load.kind !== "loading") return undefined;
    let cancelled = false;
    loadTurnsModule().then(
      (module) => {
        if (!cancelled) setLoad({ kind: "ready", App: module.TurnsApp });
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
    <ScreenFrame title={UI_TEXT.menu.multiplayer} headingRef={headingRef} headingDescribedBy={noteId}>
      <div className="turns-load">
        <p id={noteId} className={failed ? "note error" : "note"} role="status">
          {failed ? UI_TEXT.turns.loadError : UI_TEXT.turns.loading}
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
