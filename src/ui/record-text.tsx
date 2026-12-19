import { UI_TEXT } from "../text/ui-text";

/**
 * A hill's record, "rekord 123,45 m". On a narrow screen the style sheet writes the short form of the word in its
 * place; the word stays in the page, so a screen reader still says it.
 */
export function RecordText({ distance }: { distance: string }) {
  return (
    <>
      <span className="record-word" data-short={UI_TEXT.hills.recordShort}>
        {UI_TEXT.hills.recordWord}
      </span>{" "}
      {UI_TEXT.hills.recordDistance(distance)}
    </>
  );
}
