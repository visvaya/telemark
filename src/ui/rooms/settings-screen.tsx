import { useRef, useState } from "react";
import { CPU_LEVEL_SETTINGS, type CpuLevelSetting } from "../../game/competition";
import { ROOM } from "../../multiplayer/room-rules";
import type { RoomConnectionState } from "../../multiplayer/room-connection";
import type { RoomView } from "../../multiplayer/room-protocol";
import { ROOMS_TEXT, UI_TEXT } from "../../text/ui-text";
import { ScreenFrame } from "../screen-frame";
import { ChoiceList } from "../settings-controls";
import { ToggleRow } from "../settings-rows";
import { FoldSection } from "../setup-parts";
import { useEntryFocus } from "../use-entry-focus";
import { useFocusRescue } from "../use-focus-rescue";
import { AccessChoice } from "./access-choice";
import { ScreenRefusal } from "./refusal-note";
import { PlacesStepper } from "./places-stepper";
import { ReconnectingNote } from "./phase-note";
import { settleAccessChoice, type AccessChoiceState } from "./room-model";
import { isRoomFold, setRoomFold, type RoomFold } from "./rooms-memory";
import { NameWords } from "./name-words";
const T = () => ROOMS_TEXT;

interface Props {
  view: RoomView;
  refusal: RoomConnectionState["refusal"];
  onAccess: (access: RoomView["access"]) => void;
  onNewCode: () => void;
  onPlaces: (places: number) => void;
  onComputers: (level: CpuLevelSetting | null) => void;
  onChatOn: (on: boolean) => void;
  onUnban: (id: string) => void;
  onBack: () => void;
  reconnecting: boolean;
}

/** Whether computer jumpers take the free places, and at which level: a list with "none" before the levels. */
function ComputerLevelRow({
  level,
  onChange,
}: {
  level: CpuLevelSetting | null;
  onChange: (level: CpuLevelSetting | null) => void;
}) {
  const choices = ["off", ...CPU_LEVEL_SETTINGS.map(String)];
  const levels = CPU_LEVEL_SETTINGS.map((one) => [String(one), UI_TEXT.competition.levels[one]] as const);
  return (
    <ChoiceList
      label={T().computers.label}
      choices={choices}
      names={Object.fromEntries([["off", T().computers.off], ...levels])}
      value={level === null ? "off" : String(level)}
      onChange={(choice) => onChange(CPU_LEVEL_SETTINGS.find((one) => String(one) === choice) ?? null)}
    />
  );
}

/**
 * The leader's settings of a room: who may enter, the code, places, computer jumpers before the competition, chat and
 * the banned players.
 */
export function SettingsScreen({
  view,
  refusal,
  onAccess,
  onNewCode,
  onPlaces,
  onComputers,
  onChatOn,
  onUnban,
  onBack,
  reconnecting,
}: Props) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const backRef = useRef<HTMLButtonElement>(null);
  const accessRef = useRef<HTMLDivElement>(null);
  const rescueFocus = useFocusRescue();
  useEntryFocus(headingRef, true);
  const [accessChoice, setAccessChoice] = useState<AccessChoiceState>({ room: view.access, chosen: null });
  const settledChoice = settleAccessChoice(accessChoice, view.access);
  if (settledChoice !== accessChoice) setAccessChoice(settledChoice);
  const choice = settledChoice.chosen ?? view.access;
  const setChoice = (next: typeof view.access) => setAccessChoice((now) => ({ ...now, chosen: next }));
  const [folded, setFolded] = useState<Readonly<Record<string, boolean>>>(() => ({
    banned: isRoomFold("banned"),
  }));
  const fold = (section: RoomFold) => {
    setFolded((now) => {
      const next = { ...now, [section]: now[section] !== true };
      setRoomFold(section, next[section] === true);
      return next;
    });
  };
  const unban = (id: string, index: number) => {
    // The row goes once the ban is lifted: the focus stays in the list, or on the heading when it empties.
    rescueFocus(() => {
      const buttons = document.querySelectorAll<HTMLButtonElement>(".rooms-banned button");
      const next = buttons[Math.min(index, buttons.length - 1)];
      if (next !== undefined) return next;
      return document.querySelector<HTMLButtonElement>("#banned-title")?.closest("button") ?? backRef.current;
    });
    onUnban(id);
  };
  const applyAccess = () => {
    rescueFocus(() => accessRef.current?.querySelector<HTMLInputElement>("input:checked") ?? backRef.current);
    onAccess(choice);
  };
  const minPlaces = Math.max(ROOM.MIN_PLACES, view.players.length);
  const stepPlaces = (by: -1 | 1) => {
    const next = view.places + by;
    if (next < minPlaces || next > ROOM.MAX_PLAYERS) return;
    onPlaces(next);
  };
  return (
    <ScreenFrame
      title={UI_TEXT.menu.multiplayer}
      headingRef={headingRef}
      bottom={{ name: T().players, value: T().list.playersCount(view.players.length, view.places) }}
      notice={<ReconnectingNote reconnecting={reconnecting} />}
    >
      <div className="rooms-stack">
        <h2 className="screen-subtitle">{T().room.settings}</h2>
        <div ref={accessRef}>
          <AccessChoice value={choice} onChange={setChoice} />
        </div>
        {choice !== view.access && (
          <button type="button" className="row pixel-button" onClick={applyAccess}>
            {T().settings.applyAccess}
          </button>
        )}
        <button type="button" className="row pixel-button" onClick={onNewCode}>
          <span className="row-text">
            <span>{T().settings.newCode}</span>
            <span className="row-second">{T().settings.newCodeNote}</span>
          </span>
          <span className="row-value">{view.code}</span>
        </button>
        <PlacesStepper places={view.places} min={minPlaces} max={ROOM.MAX_PLAYERS} onStep={stepPlaces} />
        {view.phase === "lobby" && <ComputerLevelRow level={view.computerLevel} onChange={onComputers} />}
        <ToggleRow
          label={T().room.chat}
          checked={view.chatOn}
          value={view.chatOn ? T().settings.chatOn : T().settings.chatOff}
          onChange={onChatOn}
        />
        <FoldSection
          id="banned"
          title={T().settings.banned}
          count={String(view.banned.length)}
          view={{ folded, onFold: fold }}
        >
          <ul className="rooms-banned">
            {view.banned.map((entry, index) => (
              <li key={entry.id}>
                <button type="button" className="row pixel-button" onClick={() => unban(entry.id, index)}>
                  <span className="contest-entry-name">
                    <NameWords text={entry.name} />
                  </span>
                  <span className="row-value">{T().settings.unban}</span>
                </button>
              </li>
            ))}
          </ul>
        </FoldSection>
        <ScreenRefusal refusal={refusal} />
        <div className="rooms-actions">
          <button type="button" ref={backRef} className="row pixel-button main-action" onClick={onBack}>
            {UI_TEXT.back}
          </button>
        </div>
      </div>
    </ScreenFrame>
  );
}
