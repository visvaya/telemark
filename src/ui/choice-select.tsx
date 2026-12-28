/** A list to choose one of a few named values from, in the style of the other fields; named by its label or by `id`. */
export function ChoiceSelect<Choice extends string>(p: {
  /** The id a `label` points to, when the list has one beside it. */
  id?: string | undefined;
  /** A class of its own, for a list that stands in a row as the value of that row. */
  className?: string | undefined;
  /** The id of the heading that names the list, when it has one. */
  labelledBy?: string | undefined;
  /** The name of a list with no text of its own beside it. */
  label?: string | undefined;
  /** The id of a note that says more about the list, such as why a choice is not offered. */
  describedBy?: string | undefined;
  /** Choices shown but not offered. */
  disabled?: readonly Choice[];
  choices: readonly Choice[];
  names: Readonly<Record<Choice, string>>;
  /** The language of a choice's name, where it is not the language shown. */
  langOf?: ((choice: Choice) => string | undefined) | undefined;
  value: Choice;
  onChange: (choice: Choice) => void;
}) {
  return (
    <select
      id={p.id}
      aria-labelledby={p.labelledBy}
      aria-label={p.label}
      aria-describedby={p.describedBy}
      className={p.className ?? "pixel-select"}
      value={p.value}
      onChange={(e) => {
        const choice = p.choices.find((c) => c === e.currentTarget.value);
        if (choice !== undefined) p.onChange(choice);
      }}
    >
      {p.choices.map((choice) => (
        <option key={choice} value={choice} lang={p.langOf?.(choice)} disabled={p.disabled?.includes(choice)}>
          {p.names[choice]}
        </option>
      ))}
    </select>
  );
}
