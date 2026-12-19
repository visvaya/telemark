import { useEffect } from "react";
import { TOUCH_QUERY } from "./use-media-query";

/**
 * On a touch screen a list keeps its yellow frame after the system's list has closed (an iPhone shows it for about
 * two seconds), so the focus is taken off it after a choice. With a mouse or a keyboard it stays where it is.
 */
export function useBlurSelectOnTouch(): void {
  useEffect(() => {
    const blur = (event: Event): void => {
      if (event.target instanceof HTMLSelectElement && window.matchMedia(TOUCH_QUERY).matches) event.target.blur();
    };
    document.addEventListener("change", blur);
    return () => document.removeEventListener("change", blur);
  }, []);
}
