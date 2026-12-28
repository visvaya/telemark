import { splitRowText } from "./row-text";

/** The text of a row of the pause menu: a label and, where it has one, its value at the right end. */
export function RowLabel({ text, rows }: { text: string; rows: boolean }) {
  if (!rows) return text;
  const { label, value } = splitRowText(text);
  return (
    <>
      <span>{value === null ? label : `${label}:`}</span>
      {value !== null && (
        <>
          {" "}
          <span className="row-value">{value}</span>
        </>
      )}
    </>
  );
}
