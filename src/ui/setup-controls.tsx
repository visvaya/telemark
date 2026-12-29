import { useId, type ReactNode } from "react";
import { CPU_LEVEL_SETTINGS, type CpuLevelSetting } from "../game/competition";
import { UI_TEXT } from "../text/ui-text";

const T = () => UI_TEXT.competition;

/**
 * A box with its text, framed like the boxes of the settings; a note after the text (a hill's record) describes the
 * box without becoming part of its name. A box that cannot be changed stays in reach of the keyboard, described by
 * the text that says why.
 */
export function Check({
  label,
  note,
  checked,
  onChange,
  lockedBy,
}: {
  label: ReactNode;
  note?: ReactNode;
  checked: boolean;
  onChange: (on: boolean) => void;
  /** The id of the text that says why the box cannot be changed; absent when it can. */
  lockedBy?: string | undefined;
}) {
  const id = useId();
  const named = note === undefined ? {} : { "aria-labelledby": `${id}-label`, "aria-describedby": `${id}-note` };
  const locked = lockedBy === undefined ? {} : { "aria-disabled": true, "aria-describedby": lockedBy };
  return (
    <label className="settings-check">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.currentTarget.checked)}
        {...named}
        {...locked}
      />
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

/** The level of the computer jumper of this name, from the weakest to a drawn one. */
export function LevelSelect({
  name,
  value,
  onChange,
}: {
  name: string;
  value: CpuLevelSetting;
  onChange: (level: CpuLevelSetting) => void;
}) {
  return (
    <select
      className="pixel-select"
      aria-label={T().levelLabel(name)}
      value={value}
      onChange={(e) => {
        const level = CPU_LEVEL_SETTINGS.find((l) => String(l) === e.currentTarget.value);
        if (level !== undefined) onChange(level);
      }}
    >
      {CPU_LEVEL_SETTINGS.map((level) => (
        <option key={level} value={level}>
          {T().levels[level]}
        </option>
      ))}
    </select>
  );
}
