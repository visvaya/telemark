import { isDisqualified, type JumpScore } from "../game/competition";
import type { PointsRule } from "../sim/jump-logic";
import { UI_TEXT } from "../text/ui-text";
import { formatDistance, formatExactDistance, formatPoints } from "./number-text";

const T = () => UI_TEXT.competition;

/** A disqualification where a value would stand: a short word in red, read out in full. */
function Disqualified() {
  return (
    <span className="contest-distance contest-dq-word">
      <span aria-hidden="true">{T().disqualifiedShort}</span>
      <span className="sr-only">{T().disqualified}</span>
    </span>
  );
}

/**
 * A jump in its round's cell: the distance, its unit and, for a screen reader, its points. A fall is written as a
 * word, and a disqualified jump in the red of the jump view, with the penalty the rule gives it.
 */
export function JumpCell({
  score,
  rule,
  halfMetres,
  roundClass,
  showPoints = false,
  exact = false,
}: {
  score: JumpScore | null;
  rule: PointsRule;
  halfMetres: boolean;
  roundClass: string;
  /** Whether the jump's points show beside its distance, where the table has room for them. */
  showPoints?: boolean;
  /** Whether the distance keeps both digits of the hundredths, as in a game of turns. */
  exact?: boolean;
}) {
  if (score === null) {
    return (
      <td role="cell" className={`contest-jump ${roundClass}`}>
        {T().noJump}
      </td>
    );
  }
  const disqualified = isDisqualified(score);
  const fell = score.fell && !disqualified;
  return (
    <td role="cell" className={`contest-jump ${roundClass}${fell ? " contest-fell" : ""}`}>
      {disqualified ? (
        <Disqualified />
      ) : (
        <>
          <span className="contest-distance">
            {(exact ? formatExactDistance : formatDistance)(score.distanceM, halfMetres)}
            <span className="contest-unit">{T().distance("")}</span>
          </span>
          {fell && (
            <>
              {" "}
              <span className="contest-fell">{T().fell}</span>
            </>
          )}
        </>
      )}
      {showPoints ? (
        <>
          {" "}
          <span className="contest-jump-points">{`${formatPoints(score.points, rule)} ${T().pointsUnit}`}</span>
        </>
      ) : (
        <span className="sr-only">{` ${formatPoints(score.points, rule)} ${T().pointsUnit}`}</span>
      )}
    </td>
  );
}

/** A total in its cell; a dash before the first jump. */
export function TotalCell({ points, rule }: { points: number | null; rule: PointsRule }) {
  return (
    <td role="cell" className="contest-total">
      {points === null ? T().noJump : <span className="contest-total-value">{formatPoints(points, rule)}</span>}
    </td>
  );
}

/** A round's jump header; a narrow table writes the distances' unit in one heading over both jumps. */
export function JumpHead({ round, rounds }: { round: number; rounds: number }) {
  const label = T().columns.jump(round);
  return (
    <th role="columnheader" scope="col" className={`contest-jump contest-jump-${round}`} aria-label={label}>
      {rounds === 1 ? (
        <>
          <span className="contest-phone" aria-hidden="true">
            {T().columns.distance}
          </span>
          <span className="contest-desk" aria-hidden="true">
            {label}
          </span>
        </>
      ) : (
        <>
          <span className="contest-jump-label" aria-hidden="true">
            {label}
          </span>
          {round === 1 && (
            <span className="contest-jumps-label" aria-hidden="true">
              {T().columns.jumps}
            </span>
          )}
        </>
      )}
    </th>
  );
}
