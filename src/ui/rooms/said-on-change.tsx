import { useState } from "react";

/** Says a text once it changes, from a status that stood empty on the page before it. */
export function SaidOnChange({ text }: { text: string }) {
  const [first] = useState(text);
  const [changed, setChanged] = useState(false);
  if (!changed && text !== first) setChanged(true);
  return (
    <p className="sr-only" role="status">
      {changed ? text : ""}
    </p>
  );
}
