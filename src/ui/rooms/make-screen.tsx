import { useId, useRef, useState, type SubmitEvent } from "react";
import type { CpuLevelSetting } from "../../game/competition";
import { ROOM, type RoomAccess } from "../../multiplayer/room-rules";
import { ROOMS_TEXT, UI_TEXT } from "../../text/ui-text";
import { ScreenFrame } from "../screen-frame";
import { useEntryFocus } from "../use-entry-focus";
import { useOnScreen } from "../use-on-screen";
import { AccessChoice } from "./access-choice";
import { ComputerLevelRow } from "./computer-level-row";
import { FormProblem, PlayerNameField } from "./form-parts";
import { useNameField } from "./use-form-problem";
import { readRoomName } from "./names";
import { PlacesStepper } from "./places-stepper";
const T = () => ROOMS_TEXT;

export interface MakeFields {
  readonly name: string;
  readonly roomName: string | null;
  readonly access: RoomAccess;
  readonly places: number;
  readonly computerLevel: CpuLevelSetting | null;
}

interface Props {
  savedName: string;
  initialAccess: RoomAccess;
  /** Makes the room; gives back what to say when it could not, or null when the screen leaves for the room. */
  onMake: (fields: MakeFields) => Promise<string | null>;
  onBack: () => void;
  focusOnEntry: boolean;
}

/** The form of a new room: the player's name, its optional name, who may enter, places and computer jumpers. */
export function MakeScreen({ savedName, initialAccess, onMake, onBack, focusOnEntry }: Props) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const roomNameRef = useRef<HTMLInputElement>(null);
  useEntryFocus(headingRef, focusOnEntry);
  const onScreen = useOnScreen();
  const problemId = useId();
  const formId = useId();
  const headingId = useId();
  const { name, nameRef, field, problemText, problemRef, say, clearFor, typeName, checkedName } =
    useNameField(savedName);
  const [roomName, setRoomName] = useState("");
  const typeRoomName = (text: string) => {
    setRoomName(text);
    clearFor("room");
  };
  const [access, setAccess] = useState<RoomAccess>(initialAccess);
  const [places, setPlaces] = useState<number>(ROOM.DEFAULT_PLACES);
  const [computerLevel, setComputerLevel] = useState<CpuLevelSetting | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    if (busy) return;
    const checked = checkedName();
    if (checked === null) return;
    const readName = readRoomName(roomName);
    if (!readName.ok) {
      say(T().make.badName, "room");
      roomNameRef.current?.focus();
      return;
    }
    setBusy(true);
    const failure = await onMake({ name: checked, roomName: readName.name, access, places, computerLevel });
    if (!onScreen.current) return;
    setBusy(false);
    if (failure !== null) say(failure);
  };

  return (
    <ScreenFrame
      title={UI_TEXT.menu.multiplayer}
      headingRef={headingRef}
      headingDescribedBy={headingId}
      bottom={{
        action: (
          <button type="submit" form={formId} className="row pixel-button main-action" aria-disabled={busy}>
            {busy ? T().make.busy : T().make.submit}
          </button>
        ),
      }}
    >
      <form id={formId} className="rooms-form" onSubmit={(event) => void submit(event)}>
        <h2 className="screen-subtitle" id={headingId}>
          {T().make.subtitle}
        </h2>
        <PlayerNameField
          inputRef={nameRef}
          label={T().yourName}
          value={name}
          invalid={field === "name"}
          describedBy={field === "name" ? problemId : undefined}
          onType={typeName}
        />
        <PlayerNameField
          inputRef={roomNameRef}
          label={T().make.roomName}
          value={roomName}
          invalid={field === "room"}
          describedBy={field === "room" ? problemId : undefined}
          onType={typeRoomName}
          optional
        />
        <AccessChoice value={access} onChange={setAccess} />
        <PlacesStepper
          places={places}
          min={ROOM.MIN_PLACES}
          max={ROOM.MAX_PLAYERS}
          onStep={(by) => setPlaces((now) => Math.min(ROOM.MAX_PLAYERS, Math.max(ROOM.MIN_PLACES, now + by)))}
        />
        <ComputerLevelRow level={computerLevel} onChange={setComputerLevel} />
        <FormProblem id={problemId} text={problemText} noteRef={problemRef} role="status" />
        <div className="rooms-actions">
          <button type="button" className="row pixel-button" onClick={onBack}>
            {UI_TEXT.back}
          </button>
        </div>
      </form>
    </ScreenFrame>
  );
}
