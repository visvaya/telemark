import { useId, type ReactNode } from "react";
import { ChoiceSelect } from "./choice-select";

/**
 * A box with its text, framed like the boxes of the settings; a note after the text (a hill's record) describes the
 * box without becoming part of its name.
 */
export function Check({
  label,
  note,
  checked,
  onChange,
}: {
  label: ReactNode;
  note?: ReactNode;
  checked: boolean;
  onChange: (on: boolean) => void;
}) {
  const id = useId();
  const named = note === undefined ? {} : { "aria-labelledby": `${id}-label`, "aria-describedby": `${id}-note` };
  return (
    <label className="settings-check">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.currentTarget.checked)} {...named} />
      {/* A hill's record: the grid of the row sets it under the name. */}
      <span>
        <span id={`${id}-label`}>{label}</span>
        {note !== undefined && (
          <>
            {" "}
            <span id={`${id}-note`} className="hill-item-record">
              {note}
            </span>
          </>
        )}
      </span>
    </label>
  );
}

/**
 * One rule of the competition chosen from a list, the original's first: the rule for a disqualified jump, or how
 * the computer jumpers land.
 */
export function RuleChoice<Rule extends string>({
  id,
  title,
  rules,
  names,
  value,
  onChange,
}: {
  id: string;
  title: string;
  rules: readonly Rule[];
  names: Readonly<Record<Rule, string>>;
  value: Rule;
  onChange: (rule: Rule) => void;
}) {
  return (
    <section className="settings-group" aria-labelledby={id}>
      <h2 className="hill-section-title" id={id}>
        {title}
      </h2>
      <ChoiceSelect labelledBy={id} choices={rules} names={names} value={value} onChange={onChange} />
    </section>
  );
}
