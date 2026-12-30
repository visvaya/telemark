import { Fragment, useRef, useState, type RefObject } from "react";
import { fetchReplay } from "../challenge/challenge-client";
import type { DayTable, TableRow } from "../challenge/protocol";
import { CHALLENGE } from "../challenge/challenge-rules";
import { OWN_HILLS } from "../game/hill-choice";
import { UI_TEXT } from "../text/ui-text";
import { boardSlice } from "./board-rows";
import { challengeReplay, type ChallengeReplay } from "./challenge-replay";
import { FoldHeading } from "./fold-heading";
import { formatDistance, formatPoints } from "./number-text";
import { typeset } from "./typeset";
import { send } from "./use-challenge";
import { useOnScreen } from "./use-on-screen";

const T = () => UI_TEXT.challenge;

/** A result of a jump of the challenge, as its rows and the note after a jump tell it. */
export function resultText(result: { distanceM: number; points: number; fell: boolean }, halfMetres: boolean): string {
  const distance = UI_TEXT.replays.distance(formatDistance(result.distanceM, halfMetres), false);
  const fall = result.fell ? UI_TEXT.competition.fell : "";
  return [distance, fall, T().points(formatPoints(result.points, "centimetre"))]
    .filter((part) => part !== "")
    .join(UI_TEXT.punctuation.parts);
}

interface RowsProps {
  table: DayTable;
  /** Whether the day's jumps can be watched by now. */
  watchable: boolean;
  halfMetres: boolean;
  onWatch: (watched: ChallengeReplay) => void;
  /** Whether the whole long table is shown, rather than the top rows, the player's own and the last. */
  whole: boolean;
  /** The player's own row, for a screen that scrolls to it. */
  ownRowRef?: RefObject<HTMLTableRowElement | null>;
}

const OWN_ROW_ARROW = "M0 0h1v7H0zM1 1h1v5H1zM2 2h1v3H2zM3 3h1v1H3z";

/** Fetches a row's jump to watch it; what went wrong is said under the row. */
function useWatch(day: string, onWatch: RowsProps["onWatch"]) {
  const [problem, setProblem] = useState<{ id: number; text: string } | null>(null);
  const busy = useRef(false);
  const onScreen = useOnScreen();
  const watch = async ({ id }: TableRow) => {
    if (busy.current) return;
    busy.current = true;
    setProblem(null);
    const answer = await fetchReplay(send, day, id);
    busy.current = false;
    // Left meanwhile: a replay must not open over another screen.
    if (!onScreen.current) return;
    if (!answer.ok) {
      const { offline, tooMany, failed } = T().errors;
      const text = answer.error === "offline" ? offline : answer.error === "tooMany" ? tooMany : failed;
      return setProblem({ id, text });
    }
    const watched = challengeReplay(answer.value, OWN_HILLS);
    return watched === null ? setProblem({ id, text: typeset(UI_TEXT.replays.notTrue) }) : onWatch(watched);
  };
  return { problem, watch };
}

/** The widest place with its full stop and the width class of the place column on a phone. */
function placeChars(rows: readonly TableRow[]): number {
  return Math.min(6, Math.max(1, ...rows.map((row) => `${row.place}.`.length)));
}

/** The place, the name, distance and points of a day: the best rows, with the player's own wherever it is. */
export function ChallengeTableRows({ table, watchable, halfMetres, onWatch, whole, ownRowRef }: RowsProps) {
  const { problem, watch } = useWatch(table.day, onWatch);
  const { rows } = table;
  const { items } = boardSlice(rows, (row) => row.own, whole);
  return (
    <>
      {/* There before anything goes wrong, so that a screen reader hears what the row says. */}
      <p className="sr-only" role="status">
        {problem?.text}
      </p>
      {rows.length === 0 && <p className="note">{T().empty}</p>}
      {rows.length > 0 && (
        <table role="table" className="challenge-table" aria-label={T().tableOfDay} data-place-chars={placeChars(rows)}>
          <thead role="rowgroup">
            <tr role="row">
              <th role="columnheader" scope="col" className="challenge-place-head">
                {UI_TEXT.competition.columns.placeShort}
              </th>
              <th role="columnheader" scope="col" className="challenge-name-head">
                {T().jumperColumn}
              </th>
              <th role="columnheader" scope="col" className="challenge-distance-head">
                {T().distanceColumn}
              </th>
              <th role="columnheader" scope="col" className="challenge-points-head">
                {UI_TEXT.competition.cupPoints}
              </th>
            </tr>
          </thead>
          <tbody role="rowgroup">
            {items.map((item) => {
              if (item.kind === "skipped") {
                return (
                  <tr role="row" key={`skipped-${item.after}`} className="challenge-skipped-row">
                    <td role="cell" colSpan={4}>
                      <svg
                        role="img"
                        aria-label={UI_TEXT.competition.skippedPlaces}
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
              const { row } = item;
              const name = T().placeName(row.place, row.name);
              const tag = row.tag;
              return (
                <Fragment key={row.id}>
                  <tr
                    role="row"
                    className={row.own ? "challenge-row challenge-own-row" : "challenge-row"}
                    ref={row.own ? ownRowRef : undefined}
                    tabIndex={row.own ? -1 : undefined}
                  >
                    <td role="cell" className="challenge-place">
                      {row.own && (
                        <svg
                          className="challenge-own-arrow"
                          role="img"
                          aria-label={UI_TEXT.competition.yourRow}
                          width="8"
                          height="14"
                          viewBox="0 0 4 7"
                          shapeRendering="crispEdges"
                        >
                          <path fill="currentColor" d={OWN_ROW_ARROW} />
                        </svg>
                      )}
                      <span>{`${row.place}.`}</span>
                    </td>
                    <td role="cell" className="challenge-name-cell">
                      <span className="challenge-name-text">{row.name}</span>
                      {tag !== null && <span className="challenge-tag">{` ${tag}`}</span>}
                      {watchable && (
                        <button
                          type="button"
                          className="row pixel-button small-button"
                          aria-label={T().watchJump(name + (tag === null ? "" : UI_TEXT.punctuation.parts + tag))}
                          onClick={() => void watch(row)}
                        >
                          {T().watch}
                        </button>
                      )}
                    </td>
                    <td role="cell" className="challenge-distance">
                      {UI_TEXT.replays.distance(formatDistance(row.distanceM, halfMetres), row.fell)}
                    </td>
                    <td role="cell" className="challenge-points">
                      {formatPoints(row.points, "centimetre")}
                    </td>
                  </tr>
                  {problem?.id === row.id && (
                    <tr role="row" className="challenge-problem-row">
                      <td role="cell" colSpan={4}>
                        <p className="note error">{problem.text}</p>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      )}
      {rows.length > 0 && !watchable && (
        <p className="note">{T().watchAfter(CHALLENGE.ATTEMPT_LIFETIME_MS / 60_000)}</p>
      )}
    </>
  );
}

interface Props {
  table: DayTable;
  /** Whether the day's jumps can be watched by now. */
  watchable: boolean;
  folded: boolean;
  onFold: () => void;
  halfMetres: boolean;
  onWatch: (watched: ChallengeReplay) => void;
}

/** The best jumps of a day, and the player's own wherever it is. A long section, so it folds from its heading. */
export function ChallengeTable(props: Props) {
  const { table, folded, onFold } = props;
  const [whole, setWhole] = useState(false);
  const canExpand = boardSlice(table.rows, (row) => row.own, false).canExpand;
  return (
    <section className="challenge-section" aria-label={T().tableName}>
      <FoldHeading open={!folded} count={table.playerCount} onToggle={onFold}>
        {T().tableName}
      </FoldHeading>
      {/* New for each day, so that nothing said of one day's row stays; the heading keeps its focus. */}
      {!folded && (
        <div key={table.day} className="challenge-table-wrap">
          <ChallengeTableRows
            table={table}
            watchable={props.watchable}
            halfMetres={props.halfMetres}
            onWatch={props.onWatch}
            whole={whole}
          />
          {canExpand && (
            <button type="button" className="row pixel-button" aria-expanded={whole} onClick={() => setWhole(!whole)}>
              {whole ? UI_TEXT.competition.less : UI_TEXT.competition.wholeTable}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
