import type { HillChoice } from "../game/hill-choice";
import type { HillRecord } from "../storage/save-data";
import { UI_TEXT } from "../text/ui-text";
import { HillChoiceRows } from "./training-screen";

type ListProps = {
  hills: readonly HillChoice[];
  records: Readonly<Record<string, HillRecord>>;
  onPick: (hill: HillChoice) => void;
};

/** One list of hills, its heading and the training screen's rows. */
function HillList({ title, hills, ...rest }: ListProps & { title: string }) {
  if (hills.length === 0) return null;
  return (
    <section className="hill-group" aria-label={title}>
      <h2 className="hill-group-title">{title}</h2>
      <HillChoiceRows hills={hills} {...rest} />
    </section>
  );
}

/** The hills to choose from: the game's own, then the original's when the player has loaded them. */
export function HillLists({ hills, ...rest }: ListProps) {
  return (
    <>
      <HillList title={UI_TEXT.hills.own} hills={hills.filter((h) => h.source === "own")} {...rest} />
      <HillList title={UI_TEXT.hills.original} hills={hills.filter((h) => h.source === "original")} {...rest} />
    </>
  );
}
