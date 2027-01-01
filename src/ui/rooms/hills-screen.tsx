import { useEffect, useEffectEvent, useRef, useState } from "react";
import { OWN_HILLS } from "../../game/hill-choice";
import type { RoomView } from "../../multiplayer/room-protocol";
import { scheduleOf } from "../../multiplayer/room-schedule";
import { ROOMS_TEXT, UI_TEXT } from "../../text/ui-text";
import { ScreenFrame } from "../screen-frame";
import { HillsSection } from "../setup-sections";
import { useEntryFocus } from "../use-entry-focus";
import { useMediaQuery } from "../use-media-query";
import { ReconnectingNote } from "./phase-note";
import { isRoomFold, setRoomFold } from "./rooms-memory";

/** From this width on, the list of hills shows more of them before the rest is asked for, as a setup's does. */
const WIDE_QUERY = "(min-width: 768px)";
const NO_HILL_ID = "rooms-no-hill";

interface Props {
  view: RoomView;
  onTick: () => void;
  onChoose: (hillIds: readonly string[], doubleCup: boolean) => void;
  onBack: () => void;
  reconnecting: boolean;
}

/** The leader's choice of the room's hills: none of it reaches the room until it is confirmed. */
export function HillsScreen({ view, onTick, onChoose, onBack, reconnecting }: Props) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEntryFocus(headingRef, true);
  // Opening the choice is an act of the leader as much as a tick is.
  const onOpen = useEffectEvent(onTick);
  useEffect(() => {
    onOpen();
  }, []);
  const wide = useMediaQuery(WIDE_QUERY);
  const [choice, setChoice] = useState({ hillIds: view.hillIds, doubleCup: view.doubleCup });
  const [folded, setFolded] = useState<Readonly<Record<string, boolean>>>(() => ({ hills: isRoomFold("hills") }));
  const [expanded, setExpanded] = useState<Readonly<Record<string, boolean>>>({});
  const none = choice.hillIds.length === 0;
  const confirm = (
    <button
      type="button"
      className="row pixel-button main-action"
      aria-disabled={none}
      aria-describedby={none ? NO_HILL_ID : undefined}
      onClick={() => {
        if (!none) onChoose(choice.hillIds, choice.doubleCup);
      }}
    >
      <span>{ROOMS_TEXT.series.choose}</span>
      {!none && <span className="row-value">{UI_TEXT.competition.eventCount(scheduleOf(choice).length)}</span>}
    </button>
  );
  return (
    <ScreenFrame
      title={UI_TEXT.menu.multiplayer}
      headingRef={headingRef}
      // The reason stands with the button it holds back: the list above is longer than a screen.
      bottom={{
        action: (
          <>
            {none && (
              <p className="note error" id={NO_HILL_ID}>
                {UI_TEXT.competition.noHill}
              </p>
            )}
            {confirm}
          </>
        ),
      }}
      notice={<ReconnectingNote reconnecting={reconnecting} />}
    >
      <div className="contest-setup">
        <HillsSection
          hills={OWN_HILLS}
          records={{}}
          doubled={choice.doubleCup}
          ticked={choice.hillIds}
          wide={wide}
          view={{
            folded,
            onFold: () => {
              setRoomFold("hills", folded["hills"] !== true);
              setFolded({ hills: folded["hills"] !== true });
            },
            expanded,
            onExpand: (list) => setExpanded((now) => ({ ...now, [list]: true })),
          }}
          // The section's settings may leave the hills open; a room's choice always names them.
          onChange={({ hillIds, doubleCup }) => {
            onTick();
            setChoice((now) => ({ hillIds: hillIds ?? now.hillIds, doubleCup: doubleCup ?? now.doubleCup }));
          }}
        />
        <div className="rooms-actions">
          <button type="button" className="row pixel-button" onClick={onBack}>
            {UI_TEXT.back}
          </button>
        </div>
      </div>
    </ScreenFrame>
  );
}
