import { useCallback, useState } from "react";
import { UI_LANGUAGE } from "../text/ui-text";

/**
 * A note a screen keeps as finished text: dropped for good once the language it was written in is left, as the
 * language can change under a screen that stays.
 */
export function useNote<Note>(none: Note): [Note, (note: Note) => void] {
  const [held, setHeld] = useState(() => ({ note: none, language: UI_LANGUAGE }));
  const say = useCallback((note: Note) => setHeld({ note, language: UI_LANGUAGE }), []);
  const left = held.language !== UI_LANGUAGE;
  // Changed while rendering, so that a return to that language does not bring the note back.
  if (left) setHeld({ note: none, language: UI_LANGUAGE });
  return [left ? none : held.note, say];
}
