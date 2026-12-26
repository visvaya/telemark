import { useRef, useState } from "react";
import { fetchReplay } from "../challenge/challenge-client";
import { CHALLENGE } from "../challenge/challenge-rules";
import type { DayTable, TableRow } from "../challenge/protocol";
import { OWN_HILLS } from "../game/hill-choice";
import { UI_TEXT } from "../text/ui-text";
import { challengeReplay, type ChallengeReplay } from "./challenge-replay";
import { FoldHeading } from "./fold-heading";
import { formatDistance, formatPoints } from "./number-text";
import { typeset } from "./typeset";
import { send } from "./use-challenge";
import { useOnScreen } from "./use-on-screen";

const T = () => UI_TEXT.challenge;

/** A result of a jump of the challenge, as its rows and the note after a jump tell it. */
export function resultText(result: { distanceM: number; points: number; fell: boolean }, halfMetres: boolean): string {
  const distance = UI_TEXT.replays.distance(formatDistance(result.distanceM, halfMetres), result.fell);
  return [distance, T().points(formatPoints(result.points, "centimetre"))].join(UI_TEXT.punctuation.parts);
}

interface Props {
  table: DayTable;
  /** Whether the day's jumps can be watched by now. */
  watchable: boolean;
  folded: boolean;
  onFold: (folded: boolean) => void;
  halfMetres: boolean;
  onWatch: (watched: ChallengeReplay) => void;
}

/** Fetches a row's jump to watch it; what went wrong is said under the row. */
function useWatch(day: string, onWatch: Props["onWatch"]) {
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

/** The best jumps of a day, and the player's own wherever it is. A long section, so it folds from its heading. */
export function ChallengeTable(props: Props) {
  const { table, folded, onFold } = props;
  return (
    <section className="replay-group" aria-label={T().tableName}>
      <FoldHeading open={!folded} onToggle={() => onFold(!folded)}>
        {UI_TEXT.replays.groupTitle(T().tableName, table.playerCount)}
      </FoldHeading>
      {/* New for each day, so that nothing said of one day's row stays; the heading keeps its focus. */}
      <TableRows key={table.day} {...props} />
    </section>
  );
}

function TableRows({ table, watchable, folded, halfMetres, onWatch }: Props) {
  const { problem, watch } = useWatch(table.day, onWatch);
  const { rows } = table;
  return (
    <>
      {/* There before anything goes wrong, so that a screen reader hears what the row says. */}
      <p className="sr-only" role="status">
        {problem?.text}
      </p>
      {!folded && rows.length === 0 && <p className="note">{T().empty}</p>}
      {!folded && rows.length > 0 && !watchable && (
        <p className="note">{T().watchLater(CHALLENGE.ATTEMPT_LIFETIME_MS / 60_000)}</p>
      )}
      {!folded && rows.length > 0 && (
        <ul className="replay-list">
          {rows.map((row, at) => {
            const name = T().placeName(row.place, row.name);
            const tag = row.tag === null ? "" : UI_TEXT.punctuation.parts + row.tag;
            // The server sends the player's own row after the best ones when it is further down.
            const further = at >= CHALLENGE.TABLE_ROW_COUNT;
            return (
              <li key={row.id} className={further ? "replay-row challenge-further" : "replay-row"}>
                <span className="replay-row-hill">
                  {row.own ? T().ownName(name) : name}
                  {/* In a colour of its own, which a name that looks like a tag cannot have. */}
                  <span className="challenge-tag">{tag}</span>
                </span>
                <span className="replay-row-detail">{resultText(row, halfMetres)}</span>
                {watchable && (
                  <span className="replay-row-actions challenge-watch">
                    <button
                      type="button"
                      className="pixel-button small-button"
                      aria-label={T().watchJump(name + tag)}
                      onClick={() => void watch(row)}
                    >
                      {T().watch}
                    </button>
                  </span>
                )}
                {problem?.id === row.id && <p className="note error">{problem.text}</p>}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
