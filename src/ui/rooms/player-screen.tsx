import { useRef } from "react";
import type { RoomConnectionState } from "../../multiplayer/room-connection";
import type { RoomPlayerView, RoomView } from "../../multiplayer/room-protocol";
import { ROOMS_TEXT, UI_TEXT } from "../../text/ui-text";
import { ScreenFrame } from "../screen-frame";
import { useEntryFocus } from "../use-entry-focus";
import { useFocusRescue } from "../use-focus-rescue";
import { ReconnectingNote } from "./phase-note";
import { ScreenRefusal } from "./refusal-note";
import { leaderToolsFor, playerShownName, playerStateText, type LeaderTool } from "./room-model";
import { NameWords } from "./name-words";
const R = () => ROOMS_TEXT;

interface Props {
  view: RoomView;
  target: RoomPlayerView;
  refusal: RoomConnectionState["refusal"];
  hidden: boolean;
  onBack: () => void;
  onHide: () => void;
  onReport: () => void;
  onTool: (tool: LeaderTool) => void;
  reconnecting: boolean;
}

/** One player as another sees them: hiding and reporting, and the leader's tools. */
export function PlayerScreen({ view, target, refusal, hidden, onBack, onHide, onReport, onTool, reconnecting }: Props) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const toolsRef = useRef<HTMLDivElement>(null);
  const backRef = useRef<HTMLButtonElement>(null);
  const rescueFocus = useFocusRescue();
  useEntryFocus(headingRef, true);
  const tools = leaderToolsFor(view, target);
  const name = playerShownName(target);
  const hideLabel = `${hidden ? R().player.show : R().player.hide} ${R().player.hideNote}`;
  const toolRow = (tool: LeaderTool) => {
    if (tool === "silence" || tool === "unsilence") {
      return {
        label: tool === "silence" ? R().player.silence : R().player.unsilence,
        note: undefined,
      };
    }
    if (tool === "handOver") return { label: R().player.handOver, note: undefined };
    if (tool === "remove") return { label: R().player.remove, note: R().player.removeNote };
    return { label: R().player.ban, note: R().player.banNote };
  };
  return (
    <ScreenFrame
      title={UI_TEXT.menu.multiplayer}
      headingRef={headingRef}
      bottom={{ name: R().list.roomFallback, value: view.code }}
      notice={<ReconnectingNote reconnecting={reconnecting} />}
    >
      <div className="rooms-stack">
        <h2 className="screen-subtitle">
          <NameWords text={name} />
        </h2>
        <p
          className="note"
          role="status"
        >{`${playerStateText(target, view.phase)}${UI_TEXT.punctuation.sentenceEnd}`}</p>
        <div className="rooms-actions">
          <button type="button" className="row pixel-button main-action" aria-label={hideLabel} onClick={onHide}>
            <span className="row-text">
              <span>{hidden ? R().player.show : R().player.hide}</span>{" "}
              <span className="row-second">{R().player.hideNote}</span>
            </span>
          </button>
          <button type="button" className="row pixel-button" onClick={onReport}>
            {R().player.report}
          </button>
        </div>
        {tools.length > 0 && (
          <>
            <h2 className="screen-subtitle">{R().player.tools}</h2>
            <div className="rooms-actions" ref={toolsRef}>
              {tools.map((tool) => {
                const row = toolRow(tool);
                return (
                  <button
                    key={tool}
                    type="button"
                    className="row pixel-button"
                    onClick={() => {
                      rescueFocus(
                        () => toolsRef.current?.querySelector<HTMLButtonElement>("button") ?? backRef.current,
                      );
                      onTool(tool);
                    }}
                  >
                    {row.note === undefined ? (
                      row.label
                    ) : (
                      <span className="row-text">
                        <span>{row.label}</span>
                        <span className="row-second">{row.note}</span>
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </>
        )}
        <ScreenRefusal refusal={refusal} />
        <div className="rooms-actions">
          <button type="button" ref={backRef} className="row pixel-button" onClick={onBack}>
            {UI_TEXT.back}
          </button>
        </div>
      </div>
    </ScreenFrame>
  );
}
