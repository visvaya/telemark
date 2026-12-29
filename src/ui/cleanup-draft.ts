import { useRef, useState } from "react";
import { typedPositive } from "./typed-number";

/** The rule whose number is being typed: the value it keeps, and how the number shown becomes the stored one. */
export interface CleanupRuleSpec {
  value: number | null;
  shown: (value: number) => number;
  fallback: number;
  min: number;
  max: number;
  step: number;
  stored: (shown: number) => number;
  onChange: (value: number | null) => void;
}

/**
 * The number typed into a clean-up rule until it is taken. Leaving the field or Enter takes it; a press on the
 * switch drops it before the blur could take it, since it is the switch that is being used then.
 */
export function useCleanupDraft(p: CleanupRuleSpec) {
  // What is typed in the field until it is taken; null while the field shows the number that is kept.
  const [draft, setDraft] = useState<string | null>(null);
  const box = useRef<HTMLInputElement>(null);
  const take = () => {
    const typed = typedPositive(draft ?? "");
    if (typed !== null) p.onChange(p.stored(Math.min(p.max, Math.max(p.min, typed))));
    setDraft(null);
  };
  return { draft, setDraft, box, take };
}
