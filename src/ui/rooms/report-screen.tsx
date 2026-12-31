import { useRef } from "react";
import type { RoomPlayerView } from "../../multiplayer/room-protocol";
import { ROOMS_TEXT, UI_TEXT } from "../../text/ui-text";
import { ScreenFrame } from "../screen-frame";
import { useEntryFocus } from "../use-entry-focus";
import type { ChatEntry } from "./chat-model";
import { ReconnectingNote } from "./phase-note";
import { playerShownName } from "./room-model";
import { formatReportClock, formatReportTime, reportableLines, reportMailto } from "./report";
const R = () => ROOMS_TEXT;

interface Props {
  code: string;
  target: RoomPlayerView;
  chat: readonly ChatEntry[];
  onBack: () => void;
  reconnecting: boolean;
}

/** The last lines of one person, each a link that opens the player's mail program with the report. */
export function ReportScreen({ code, target, chat, onBack, reconnecting }: Props) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEntryFocus(headingRef, true);
  const lines = reportableLines(chat, target.id);
  const sender = playerShownName(target);
  const labels = new Map(lines.map((line) => [line, `${line.text} ${formatReportClock(line.nowMs)}`]));
  return (
    <ScreenFrame
      title={UI_TEXT.menu.multiplayer}
      headingRef={headingRef}
      bottom={{ name: R().list.roomFallback, value: code }}
      notice={<ReconnectingNote reconnecting={reconnecting} />}
    >
      <div className="rooms-stack">
        <h2 className="screen-subtitle">{R().player.report}</h2>
        {lines.length === 0 && <p className="note">{R().report.empty}</p>}
        {lines.length > 0 && (
          <ul className="rooms-report-lines">
            {lines.map((line) => (
              <li key={`${line.id}-${line.number}-${line.nowMs}`}>
                <a
                  className="row pixel-button rooms-report-line"
                  aria-label={labels.get(line)}
                  href={reportMailto({
                    code,
                    senderName: sender,
                    line: line.text,
                    time: formatReportTime(line.nowMs),
                  })}
                >
                  <span className="row-text">
                    <span className="rooms-report-text">{line.text}</span>{" "}
                    <span className="row-second">{formatReportClock(line.nowMs)}</span>
                  </span>
                </a>
              </li>
            ))}
          </ul>
        )}
        <div className="rooms-actions">
          <button type="button" className="row pixel-button main-action" onClick={onBack}>
            {UI_TEXT.back}
          </button>
        </div>
      </div>
    </ScreenFrame>
  );
}
