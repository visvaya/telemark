import { useEffect, useState } from "react";
import { fullscreenSwitch, type FullscreenSwitch } from "./fullscreen-switch";
import { useMediaQuery } from "./use-media-query";

const FULLSCREEN_QUERY = "(display-mode: fullscreen)";

/** Whether the page has its own full screen, which it can leave, and whether a full screen of any kind is reported. */
function useFullscreen(): { own: boolean; reported: boolean } {
  const [own, setOwn] = useState(() => document.fullscreenElement !== null);
  useEffect(() => {
    const onChange = () => setOwn(document.fullscreenElement !== null);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);
  const reported = useMediaQuery(FULLSCREEN_QUERY);
  return { own, reported };
}

/** The full-screen switch's state, its note when the browser's own full screen is in use, and the way to toggle it. */
export function useFullscreenSwitch(touch: boolean): {
  shown: FullscreenSwitch;
  note: boolean;
  toggle: () => void;
} {
  const { own, reported } = useFullscreen();
  const [note, setNote] = useState(false);
  const shown = fullscreenSwitch({ enabled: document.fullscreenEnabled, touch, own, reported });
  const toggle = () => {
    // A page can leave only the full screen it asked for itself.
    if (reported && !own) {
      setNote(true);
      return;
    }
    setNote(false);
    const request = own ? document.exitFullscreen() : document.documentElement.requestFullscreen();
    request.catch(() => undefined);
  };
  return { shown, note, toggle };
}
