import { useCallback, useState } from "react";
import { UI_LANGUAGE } from "../text/ui-text";

/**
 * A note a screen keeps as finished text: `none` once the language it was written in is left, as another window can
 * change the language under a screen that stays.
 */
export function useNote<Note>(none: Note): [Note, (note: Note) => void] {
  const [held, setHeld] = useState(() => ({ note: none, language: UI_LANGUAGE }));
  const say = useCallback((note: Note) => setHeld({ note, language: UI_LANGUAGE }), []);
  return [held.language === UI_LANGUAGE ? held.note : none, say];
}
