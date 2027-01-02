import { ROOMS_TEXT, UI_TEXT } from "../../text/ui-text";
import { PlaceHead, PlayerArrow } from "../contest-parts";
import { FlagIcon } from "../flag-icon";
import { NameWords } from "./name-words";
import type { RoomTableRow } from "./room-results";

/** A round column of the table: which round it reads and the heading over it. */
interface RoomTableColumn {
  readonly round: number;
  readonly label: string;
}

interface Props {
  rows: readonly RoomTableRow[];
  columns: readonly RoomTableColumn[];
  /** The table's name for a screen reader. */
  caption: string;
  /** Opens a player's screen; the player's own row and a computer jumper's stay plain text. */
  onOpenPlayer: (id: string) => void;
  /** A second table on one screen, whose own row leaves the id to the first. */
  second?: boolean;
}

/** The name in the table row: the host as the lobby names them, with the lost connection as a state of its own. */
function RowName({ row }: { row: RoomTableRow }) {
  const named = row.leader ? ROOMS_TEXT.room.host(row.name) : row.name;
  // One box around it all: the name's own box centres it, and its words must flow as text inside.
  return (
    <span>
      {row.country !== null && (
        <span className="contest-flag">
          <FlagIcon country={row.country} />
        </span>
      )}
      <NameWords text={named} />
      {row.away && <span className="rooms-table-away">{`${UI_TEXT.punctuation.list}${ROOMS_TEXT.state.offline}`}</span>}
    </span>
  );
}

/** The one table of the three result screens: a real table, two lines a person on a phone, one line on a computer. */
export function RoomTable({ rows, columns, caption, onOpenPlayer, second = false }: Props) {
  if (rows.length === 0) return null;
  return (
    <table role="table" className={`contest-table rooms-table rounds-${columns.length}`} aria-label={caption}>
      <thead role="rowgroup">
        <tr role="row">
          <PlaceHead />
          <th role="columnheader" scope="col" className="contest-name">
            {UI_TEXT.competition.columns.jumper}
          </th>
          {columns.map((column, index) => {
            const position = index + 1;
            return (
              <th
                key={column.round}
                role="columnheader"
                scope="col"
                className={`contest-jump contest-jump-${position}`}
                aria-label={columns.length === 1 ? column.label : `${column.label} (m)`}
              >
                <span className={columns.length === 1 ? undefined : "contest-jump-label"} aria-hidden="true">
                  {column.label}
                </span>
                {columns.length > 1 && position === 1 && (
                  <span className="contest-jumps-label" aria-hidden="true">
                    {UI_TEXT.competition.columns.jumps}
                  </span>
                )}
              </th>
            );
          })}
          <th role="columnheader" scope="col" className="contest-total">
            {UI_TEXT.competition.cupPoints}
          </th>
        </tr>
      </thead>
      <tbody role="rowgroup">
        {rows.map((row) => (
          <tr
            role="row"
            key={row.id}
            id={row.own && !second ? "rooms-own-row" : undefined}
            className={row.own ? "contest-row contest-player rooms-own-row" : "contest-row"}
          >
            <td role="cell" className="contest-place">
              {row.own && <PlayerArrow />}
              {row.place === null ? UI_TEXT.competition.noJump : UI_TEXT.competition.place(row.place)}
            </td>
            <th role="rowheader" scope="row" className="contest-name">
              {row.own || row.country !== null ? (
                <span className="rooms-table-name">
                  <RowName row={row} />
                </span>
              ) : (
                <button
                  type="button"
                  className="rooms-table-name rooms-table-open"
                  data-room-player={row.id}
                  onClick={() => onOpenPlayer(row.id)}
                >
                  <RowName row={row} />
                </button>
              )}
            </th>
            {columns.map((column, index) => {
              const cell = row.cells[column.round - 1];
              return (
                <td role="cell" key={column.round} className={`contest-jump contest-jump-${index + 1}`}>
                  {cell?.kind === "score" ? (
                    <>
                      <span className="contest-distance">
                        {cell.distanceText}
                        <span className="contest-unit">{UI_TEXT.competition.distance("")}</span>
                      </span>
                      {cell.fell && (
                        <>
                          {" "}
                          <span className="contest-fell">{UI_TEXT.competition.fell}</span>
                        </>
                      )}
                    </>
                  ) : cell?.kind === "noJump" ? (
                    <span className="rooms-table-no-jump">{cell.text}</span>
                  ) : (
                    (cell?.text ?? "")
                  )}
                </td>
              );
            })}
            <td role="cell" className="contest-total">
              {row.totalText}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
