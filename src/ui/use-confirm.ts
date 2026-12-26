import { useEffect, useState } from "react";

/** How long a removal waits for its second press. */
const CONFIRM_MS = 5000;

/** A removal that takes two presses: the first only arms it, and says so for a while. */
export function useConfirm() {
  const [confirming, setConfirming] = useState<string | null>(null);
  useEffect(() => {
    if (confirming === null) return undefined;
    const timer = setTimeout(() => setConfirming(null), CONFIRM_MS);
    return () => clearTimeout(timer);
  }, [confirming]);
  /** True on the second press for `key`; the first only arms it. */
  const confirmed = (key: string): boolean => {
    if (confirming === key) {
      setConfirming(null);
      return true;
    }
    setConfirming(key);
    return false;
  };
  return { confirming, confirmed, disarm: () => setConfirming(null) };
}
