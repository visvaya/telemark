import { useId, useState, type InputHTMLAttributes, type Ref } from "react";
import { typeTeamName } from "../game/team-competition";
import { UI_TEXT } from "../text/ui-text";

type NameEntryProps = Pick<
  InputHTMLAttributes<HTMLInputElement>,
  "aria-label" | "aria-invalid" | "aria-describedby"
> & {
  ref?: Ref<HTMLInputElement>;
  /** The text seen before the field, which then names it. */
  label?: string;
  value: string;
  /** The field's text: in the game's letters, or as it stands while a letter is being composed. */
  onType: (text: string) => void;
  onBlur?: () => void;
};

/**
 * A field for a proper name. What is typed or pasted turns into the letters the game has (`typeTeamName`), once
 * nothing is being composed, and what the game has nothing for is left out with a message under the field.
 */
export function NameEntry({ label, onType, "aria-describedby": describedBy, ...rest }: NameEntryProps) {
  const [missing, setMissing] = useState(false);
  const noteId = useId();
  const enter = (event: { currentTarget: HTMLInputElement }) => {
    const input = event.currentTarget;
    const typed = typeTeamName(input.value);
    setMissing(typed.missing);
    if (typed.name !== input.value) {
      // The caret stays behind what was before it, which may have become longer or shorter.
      const caret = typeTeamName(input.value.slice(0, input.selectionStart ?? input.value.length)).name.length;
      input.value = typed.name;
      input.setSelectionRange(caret, caret);
    }
    onType(typed.name);
  };
  const field = (
    <input
      {...rest}
      type="text"
      className="contest-name-input"
      // A proper name: the browser neither marks it as misspelt nor changes it.
      spellCheck={false}
      autoCorrect="off"
      autoComplete="off"
      autoCapitalize="words"
      aria-describedby={[describedBy, missing ? noteId : undefined].filter(Boolean).join(" ") || undefined}
      onChange={(e) => {
        // Rewriting the field would break off a composition of an input method or a dead key.
        if ((e.nativeEvent as Partial<InputEvent>).isComposing === true) onType(e.currentTarget.value);
        else enter(e);
      }}
      onCompositionEnd={enter}
    />
  );
  return (
    <div className="name-entry">
      {label === undefined ? (
        field
      ) : (
        <label className="challenge-name">
          {label}
          {field}
        </label>
      )}
      <div role="status" id={noteId}>
        {missing && <p className="note">{UI_TEXT.nameLettersMissing}</p>}
      </div>
    </div>
  );
}
