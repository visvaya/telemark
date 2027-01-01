import { useEffect, useId, useState } from "react";
import type { RoomLink } from "../../multiplayer/room-link";
import { ROOMS_TEXT, UI_TEXT } from "../../text/ui-text";
import { titlePlaceFor } from "../jump-picture";
import { playerActivityText } from "./room-model";
import { numberSuffix } from "./names";
import { gateSaid, gateSecondsLeft, type LivePlateRow } from "./room-jump";
import { useServerNow } from "./use-server-now";
import { formatDistance } from "../number-text";
import { roomName } from "./room-name";

/** The way out of a room jump in its menu, saying that the round goes on for the others meanwhile. */
export function RoomJumpExit({ onLeave }: { onLeave: () => void }) {
  const noteId = useId();
  return (
    <>
      <p className="note" id={noteId}>
        {ROOMS_TEXT.jump.roundGoesOn}
      </p>
      <button type="button" className="row pixel-button" aria-describedby={noteId} onClick={onLeave}>
        {ROOMS_TEXT.room.leave}
      </button>
    </>
  );
}

function rowStateText(row: LivePlateRow, halfMetres: boolean): string {
  if (row.state === "distance" && row.distanceM !== null) {
    // Without brackets, as the result tables write a fall: the plate has no room to spare.
    const distance = UI_TEXT.competition.distance(formatDistance(row.distanceM, halfMetres));
    return row.fell ? `${distance} ${UI_TEXT.competition.fell}` : distance;
  }
  if (row.state === "distance") return "";
  return playerActivityText(row.state);
}

/** Keeps the plate under the name of the hill, which the picture draws; returns what stops keeping it there. */
function keepInPlace(plate: HTMLElement | null) {
  if (plate === null) return undefined;
  const picture = plate.closest(".jump-picture");
  const place = () => {
    const canvas = picture?.querySelector("canvas") ?? null;
    const pause = plate.closest(".game")?.querySelector(".pause-button") ?? null;
    if (!(canvas instanceof HTMLCanvasElement)) return;
    const box = canvas.getBoundingClientRect();
    if (box.width === 0 || canvas.width === 0) return;
    const title = titlePlaceFor(canvas, pause instanceof HTMLElement ? pause : null, canvas.width);
    const scale = box.width / canvas.width;
    plate.style.setProperty("--plate-left", `${Math.round(Math.max(5, title.insetPx) * scale)}px`);
    plate.style.setProperty("--plate-top", `${Math.round(((title.topPx ?? 5) + 12) * scale)}px`);
  };
  place();
  const observer = new ResizeObserver(place);
  if (picture !== null) observer.observe(picture);
  globalThis.addEventListener("resize", place);
  return () => {
    observer.disconnect();
    globalThis.removeEventListener("resize", place);
  };
}

/** The last seconds to start, which the plate shows brighter. */
const LAST_SECONDS = 10;

/** False until the screen has been painted once: what a status says must come after the status itself. */
function useAfterPaint(): boolean {
  const [painted, setPainted] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setPainted(true));
    return () => cancelAnimationFrame(frame);
  }, []);
  return painted;
}

/** The seconds left to start the jump, null once over or off the gate, and the words a screen reader is told. */
function useGateTime(
  link: Pick<RoomLink, "serverNowMs">,
  lastStartMs: number | null,
): { left: number | null; words: string } {
  const now = useServerNow(link, lastStartMs !== null);
  const left = lastStartMs === null ? null : gateSecondsLeft(lastStartMs, now);
  const [said, setSaid] = useState<number | null>(null);
  const painted = useAfterPaint();
  const next = painted && left !== null ? gateSaid(said, left) : said;
  if (next !== said) setSaid(next);
  const words =
    left === null || said === null ? "" : `${ROOMS_TEXT.jump.timeToStart} ${ROOMS_TEXT.countdown.seconds(said)}`;
  return { left, words };
}

/**
 * The small plate over the picture of a room jump: while on the gate the time to start and, among several
 * competitions, which one this is; then up to three others, by name and what they do. Each line of the gate takes
 * the place of one of them when they do not all fit, so the plate never grows over the picture or the touch zones.
 */
export function LivePlate({
  rows,
  halfMetres,
  link,
  lastStartMs,
  competition,
}: {
  rows: readonly LivePlateRow[];
  halfMetres: boolean;
  link: Pick<RoomLink, "serverNowMs">;
  lastStartMs: number | null;
  /** Which competition of how many this is, or null in a room of one. */
  competition: string | null;
}) {
  const { left, words } = useGateTime(link, lastStartMs);
  const where = left === null || competition === null ? null : competition;
  const gateRows = (left === null ? 0 : 1) + (where === null ? 0 : 1);
  const shown = rows.length <= Math.min(3, 4 - gateRows) ? rows : rows.slice(0, 3 - gateRows);
  const rest = rows.length - shown.length;
  const plate = (
    <ul className="live-plate" aria-hidden="true" ref={keepInPlace}>
      {where !== null && (
        <li className="live-plate-row live-plate-time">
          <span className="live-plate-name">{ROOMS_TEXT.series.competition}</span>
          <span className="live-plate-state">{where}</span>
        </li>
      )}
      {left !== null && (
        <li className={`live-plate-row live-plate-time${left <= LAST_SECONDS ? " live-plate-last" : ""}`}>
          <span className="live-plate-name">{ROOMS_TEXT.jump.timeToStart}</span>
          <span className="live-plate-state">{ROOMS_TEXT.countdown.seconds(left)}</span>
        </li>
      )}
      {shown.map((row) => (
        <li key={row.id} className="live-plate-row">
          {/* The number stands beside the name, not in it, so that no ellipsis takes it. */}
          <span className="live-plate-who">
            <span className="live-plate-name" data-ellipsis="">
              <span className="live-plate-text">{roomName(row.name)}</span>
            </span>
            {row.number > 1 && <span className="live-plate-number">{numberSuffix(row.number)}</span>}
          </span>
          <span className="live-plate-state">{rowStateText(row, halfMetres)}</span>
        </li>
      ))}
      {rest > 0 && (
        <li className="live-plate-row live-plate-rest">
          <span className="live-plate-name">+{rest}</span>
        </li>
      )}
    </ul>
  );
  return (
    <>
      {(left !== null || shown.length > 0) && plate}
      <p className="sr-only" role="status">
        {where === null || words === ""
          ? words
          : `${ROOMS_TEXT.series.competition} ${where}${UI_TEXT.punctuation.list}${words}`}
      </p>
    </>
  );
}
