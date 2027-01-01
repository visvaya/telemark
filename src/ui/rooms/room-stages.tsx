import type { RoomView } from "../../multiplayer/room-protocol";
import { roundOnHill } from "../../multiplayer/room-schedule";
import { ROOMS_TEXT, UI_TEXT } from "../../text/ui-text";
import { Check } from "../setup-controls";
import type { RoomResults } from "./room-results";
import { winnersOf } from "./room-results";
import { RoomTable } from "./room-table";
import { NameWords } from "./name-words";

interface StageProps {
  view: RoomView;
  results: RoomResults;
  onOpenPlayer: (id: string) => void;
}

/** One player who is not in a shown table row, with their state at the right. */
function WaitingRowLine({
  row,
  onOpenPlayer,
}: {
  row: { readonly id: string; readonly name: string; readonly text: string };
  onOpenPlayer: (id: string) => void;
}) {
  return (
    <li className="rooms-jumping-row">
      <button
        type="button"
        className="rooms-table-name rooms-table-open"
        data-room-player={row.id}
        onClick={() => onOpenPlayer(row.id)}
      >
        <span>
          <NameWords text={row.name} />
        </span>
      </button>
      <span className="rooms-jumping-state">{row.text}</span>
    </li>
  );
}

/** What follows the own jump in the running round: the distance, the table so far and those still jumping. */
export function WaitStage({ view, results, onOpenPlayer }: StageProps) {
  const ownRow = results.rows.find((row) => row.own);
  const ownCell = ownRow?.cells.at(-1);
  const ownText = ownCell?.kind === "score" ? ownCell.text : null;
  return (
    <>
      {ownText !== null && (
        <div className="rooms-own">
          <p className="rooms-own-label">{ROOMS_TEXT.wait.ownJump}</p>
          <p className="rooms-own-distance" id="rooms-own-jump">
            {ownText}
          </p>
        </div>
      )}
      <RoomTable
        rows={results.rows}
        columns={[{ round: roundOnHill(view.round), label: UI_TEXT.competition.columns.distance }]}
        caption={ROOMS_TEXT.wait.table}
        onOpenPlayer={onOpenPlayer}
      />
      {results.jumping.length > 0 && (
        <section className="rooms-jumping">
          <h3 className="rooms-stage-title">{ROOMS_TEXT.wait.stillJumping}</h3>
          <ul className="rooms-jumping-list">
            {results.jumping.map((row) => (
              <WaitingRowLine key={row.id} row={row} onOpenPlayer={onOpenPlayer} />
            ))}
          </ul>
        </section>
      )}
      {results.late.length > 0 && (
        <ul className="rooms-jumping-list rooms-late-list">
          {results.late.map((row) => (
            <WaitingRowLine key={row.id} row={row} onOpenPlayer={onOpenPlayer} />
          ))}
        </ul>
      )}
    </>
  );
}

/** The table with the sum between the rounds. */
export function BetweenStage({ view, results, onOpenPlayer }: StageProps) {
  const caption = UI_TEXT.competition.afterRound(view.round);
  return (
    <>
      <p className="note">{caption}</p>
      <RoomTable
        rows={results.rows}
        columns={[{ round: roundOnHill(view.round), label: UI_TEXT.competition.columns.jump(roundOnHill(view.round)) }]}
        caption={caption}
        onOpenPlayer={onOpenPlayer}
      />
    </>
  );
}

/** The end of the contest: the winners and the table of both jumps with their sum. */
export function FinishedStage({ view, results, onOpenPlayer }: StageProps) {
  const winners = winnersOf(view);
  const winnerNames = <NameWords text={winners.join(UI_TEXT.punctuation.list)} />;
  return (
    <>
      <p className="note">{ROOMS_TEXT.result.note}</p>
      <div className="rooms-own rooms-winner-block">
        {winners.length > 0 && <p className="rooms-winner-label">{ROOMS_TEXT.result.wins}</p>}
        <h2 className="rooms-winner">{winners.length === 0 ? ROOMS_TEXT.result.noWinner : winnerNames}</h2>
      </div>
      <RoomTable
        rows={results.rows}
        columns={[
          { round: 1, label: UI_TEXT.competition.columns.jump(1) },
          { round: 2, label: UI_TEXT.competition.columns.jump(2) },
        ]}
        caption={ROOMS_TEXT.result.note}
        onOpenPlayer={onOpenPlayer}
      />
    </>
  );
}

interface ActionsProps {
  leader: boolean;
  live: boolean;
  phase: RoomView["phase"];
  onOpenSettings: () => void;
  onLeave: () => void;
  onStart: () => void;
  onRematch: () => void;
  onReady: (ready: boolean) => void;
  ownReady: boolean;
  ready: { readonly ready: number; readonly total: number };
}

/** The ready check of a player who does not lead, and the count the leader sees at the end of the contest. */
function StageReady({ leader, phase, live, ownReady, ready, onReady }: ActionsProps) {
  if (phase !== "finished") return null;
  if (leader) {
    return <p className="note">{ROOMS_TEXT.room.readyCount(ready.ready, ready.total)}</p>;
  }
  return (
    <Check
      label={ROOMS_TEXT.room.readyCheck}
      checked={ownReady}
      onChange={(on) => {
        if (live) onReady(on);
      }}
    />
  );
}

/** The actions under the table: the leader's next round or rematch, settings, and leaving for everyone else too. */
export function StageActions(props: ActionsProps) {
  const { leader, live, phase, onOpenSettings, onLeave, onStart, onRematch } = props;
  return (
    <>
      <StageReady {...props} />
      <div className="rooms-room-actions rooms-stage-actions">
        {leader && phase === "between" && (
          <button
            key="next"
            type="button"
            className="row pixel-button main-action"
            aria-disabled={!live}
            onClick={onStart}
          >
            {ROOMS_TEXT.between.next}
          </button>
        )}
        {leader && phase === "finished" && (
          <button
            key="rematch"
            type="button"
            className="row pixel-button main-action"
            aria-disabled={!live}
            onClick={onRematch}
          >
            {ROOMS_TEXT.result.rematch}
          </button>
        )}
        {leader && (
          <button key="settings" type="button" className="row pixel-button" onClick={onOpenSettings}>
            {ROOMS_TEXT.room.settings}
          </button>
        )}
        <button key="leave" type="button" className="row pixel-button" onClick={onLeave}>
          {ROOMS_TEXT.room.leave}
        </button>
      </div>
    </>
  );
}
