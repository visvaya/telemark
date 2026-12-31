import { UI_TEXT } from "../text/ui-text";

const T = () => UI_TEXT.competition;

/** The head of a table's place column: short on the screen, full to a screen reader. */
export function PlaceHead({ startNumbers = false }: { startNumbers?: boolean }) {
  const columns = T().columns;
  return (
    <th role="columnheader" scope="col" className="contest-place">
      <span aria-hidden="true">{startNumbers ? columns.startNumberShort : columns.placeShort}</span>
      <span className="sr-only">{startNumbers ? columns.startNumber : columns.place}</span>
    </th>
  );
}

/** The small arrow before a player's place in a table or on the podium. */
export function PlayerArrow({ className }: { className?: string }) {
  return (
    <svg
      className={className ?? "contest-arrow"}
      role="img"
      aria-label={T().yourRow}
      width="8"
      height="14"
      viewBox="0 0 4 7"
      shapeRendering="crispEdges"
    >
      <path fill="currentColor" d="M0 0h1v7H0zM1 1h1v5H1zM2 2h1v3H2zM3 3h1v1H3z" />
    </svg>
  );
}

/** A line of a table where places are left out: three grey squares, read as skipped places. */
export function SkippedRow({ colSpan }: { colSpan: number }) {
  return (
    <tr role="row" className="contest-skipped-row">
      <td role="cell" colSpan={colSpan}>
        <svg
          role="img"
          aria-label={T().skippedPlaces}
          width="30"
          height="6"
          viewBox="0 0 10 2"
          shapeRendering="crispEdges"
        >
          <path fill="currentColor" d="M0 0h2v2H0zM4 0h2v2H4zM8 0h2v2H8z" />
        </svg>
      </td>
    </tr>
  );
}
