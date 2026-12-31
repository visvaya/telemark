import { useId } from "react";
import { ROOM_ACCESS, type RoomAccess } from "../../multiplayer/room-rules";
import { ROOMS_TEXT } from "../../text/ui-text";
import { accessName, accessNote } from "./room-model";

/** The three ways into a room, one chosen, each with the line that says what it means. */
export function AccessChoice({ value, onChange }: { value: RoomAccess; onChange: (access: RoomAccess) => void }) {
  const group = useId();
  const labelId = `${group}-label`;
  return (
    <div className="rooms-access" role="radiogroup" aria-labelledby={labelId}>
      <span className="field-label" id={labelId}>
        {ROOMS_TEXT.access.label}
      </span>
      {ROOM_ACCESS.map((access) => (
        <label
          key={access}
          htmlFor={`${group}-${access}`}
          aria-label={accessName(access)}
          className={access === value ? "row choice-row choice-row-chosen" : "row choice-row"}
        >
          <input
            id={`${group}-${access}`}
            type="radio"
            className="choice-box"
            name={group}
            checked={access === value}
            aria-describedby={`${group}-${access}-note`}
            onChange={() => onChange(access)}
          />
          <span className="row-text">
            <span>{accessName(access)}</span>
            <span className="row-second" id={`${group}-${access}-note`}>
              {accessNote(access)}
            </span>
          </span>
        </label>
      ))}
    </div>
  );
}
