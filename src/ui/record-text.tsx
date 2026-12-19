import { UI_TEXT } from "../text/ui-text";
import { Fitted } from "./fitted";

/** A hill's record, "rekord 123,45 m"; "R." for the word where the screen is narrow. */
export function RecordText({ distance }: { distance: string }) {
  return (
    <>
      <Fitted long={UI_TEXT.hills.recordWord} short={UI_TEXT.hills.recordShort} />{" "}
      {UI_TEXT.replays.distance(distance, false)}
    </>
  );
}
