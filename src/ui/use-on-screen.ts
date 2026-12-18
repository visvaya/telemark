import { useEffect, useRef, type RefObject } from "react";

/** Whether this screen is still shown: a file that was slow to read must not take the player out of another one. */
export function useOnScreen(): RefObject<boolean> {
  const onScreen = useRef(true);
  useEffect(() => {
    onScreen.current = true;
    return () => {
      onScreen.current = false;
    };
  }, []);
  return onScreen;
}
