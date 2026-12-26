import { useEffect, useState } from "react";

/** Whether a media query matches, kept up to date while the component lives. */
export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => globalThis.matchMedia(query).matches);
  useEffect(() => {
    const mql = globalThis.matchMedia(query);
    const onChange = () => setMatches(mql.matches);
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, [query]);
  return matches;
}

/** The query for screens played with fingers rather than a mouse. */
export const TOUCH_QUERY = "(pointer: coarse)";

/** The query for a phone: a screen as narrow as one upright, or as low as one on its side and played with fingers. */
export const PHONE_QUERY = `(max-width: 599px), (max-height: 520px) and ${TOUCH_QUERY}`;
