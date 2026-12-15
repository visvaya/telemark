/** A list to choose one of a few named values from, in the style of the other fields; named by its label or by `id`. */
export function ChoiceSelect<Choice extends string>(p: {
  /** The id a `label` points to, when the list has one beside it. */
  id?: string | undefined;
  /** The id of the heading that names the list, when it has one. */
  labelledBy?: string | undefined;
  choices: readonly Choice[];
  names: Readonly<Record<Choice, string>>;
  value: Choice;
  onChange: (choice: Choice) => void;
}) {
  return (
    <select
      id={p.id}
      aria-labelledby={p.labelledBy}
      className="pixel-select"
      value={p.value}
      onChange={(e) => {
        const choice = p.choices.find((c) => c === e.currentTarget.value);
        if (choice !== undefined) p.onChange(choice);
      }}
    >
      {p.choices.map((choice) => (
        <option key={choice} value={choice}>
          {p.names[choice]}
        </option>
      ))}
    </select>
  );
}
