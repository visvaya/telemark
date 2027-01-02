import type { ReactNode } from "react";
import type { RoomView } from "../../multiplayer/room-protocol";
import { roundOnHill } from "../../multiplayer/room-schedule";
import { ROOMS_TEXT, UI_TEXT } from "../../text/ui-text";
import { Check } from "../setup-controls";
import { FoldSection, type FoldView } from "../setup-parts";
import { competitionsOf, nextHillTitleOf, seriesHillTitleOf } from "./room-model";
import type { RoomResults, WaitingRow } from "./room-results";
import { cupRows, winnersOf } from "./room-results";
import { RoomTable } from "./room-table";
import type { RoomFold } from "./rooms-memory";
import { NameWords } from "./name-words";

interface StageProps {
  view: RoomView;
  results: RoomResults;
  onOpenPlayer: (id: string) => void;
}

/** One jumper who is not in a shown table row, with their state at the right. */
function WaitingRowLine({ row, onOpenPlayer }: { row: WaitingRow; onOpenPlayer: (id: string) => void }) {
  const name = (
    <span>
      <NameWords text={row.name} />
    </span>
  );
  return (
    <li className="rooms-jumping-row">
      {row.computer ? (
        <span className="rooms-table-name">{name}</span>
      ) : (
        <button
          type="button"
          className="rooms-table-name rooms-table-open"
          data-room-player={row.id}
          onClick={() => onOpenPlayer(row.id)}
        >
          {name}
        </button>
      )}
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

type FoldedStageProps = StageProps & { folds: FoldView<RoomFold> };

/** The columns of both jumps of a hill. */
const bothJumps = () => [1, 2].map((round) => ({ round, label: UI_TEXT.competition.columns.jump(round) }));

/** The classification of a room with several competitions, under a heading of its own. */
function CupSection({ view, folds, onOpenPlayer, second }: Omit<FoldedStageProps, "results"> & { second: boolean }) {
  return (
    <FoldSection<RoomFold> id="cup" title={UI_TEXT.competition.classification} view={folds}>
      <RoomTable
        rows={cupRows(view)}
        columns={[{ round: 1, label: UI_TEXT.competition.cupLastPoints }]}
        caption={UI_TEXT.competition.classification}
        onOpenPlayer={onOpenPlayer}
        second={second}
      />
    </FoldSection>
  );
}

/** The table with the sum between the rounds; after a hill also the classification and the hill that comes. */
export function BetweenStage({ view, results, folds, onOpenPlayer }: FoldedStageProps) {
  const next = nextHillTitleOf(view);
  if (next === null) {
    const round = roundOnHill(view.round);
    const caption = UI_TEXT.competition.afterRound(round);
    return (
      <>
        <p className="note">{caption}</p>
        <RoomTable
          rows={results.rows}
          columns={[{ round, label: UI_TEXT.competition.columns.jump(round) }]}
          caption={caption}
          onOpenPlayer={onOpenPlayer}
        />
      </>
    );
  }
  return (
    <>
      <FoldSection<RoomFold> id="hillResults" title={ROOMS_TEXT.series.results} view={folds}>
        <RoomTable
          rows={results.rows}
          columns={bothJumps()}
          caption={ROOMS_TEXT.series.results}
          onOpenPlayer={onOpenPlayer}
        />
      </FoldSection>
      {/* The own row gives the screen's description: a folded table leaves it to the other one. */}
      <CupSection view={view} folds={folds} onOpenPlayer={onOpenPlayer} second={folds.folded["hillResults"] !== true} />
      <div className="rooms-own">
        <p className="rooms-own-label">{ROOMS_TEXT.series.nextHill}</p>
        <p className="note">{next}</p>
      </div>
    </>
  );
}

/**
 * The end of the contest: the winners, the way to another contest and the table of both jumps with their sum. After
 * several competitions the winners of the cup lead, with the classification and then the last hill.
 */
export function FinishedStage({ view, results, folds, onOpenPlayer, rematch }: FinishedStageProps) {
  const total = competitionsOf(view);
  const winners = winnersOf(view);
  const winnerNames = <NameWords text={winners.join(UI_TEXT.punctuation.list)} />;
  const note = total > 1 ? ROOMS_TEXT.series.endNote(total) : ROOMS_TEXT.result.note;
  const hillTable = (
    <RoomTable
      rows={results.rows}
      columns={bothJumps()}
      caption={total > 1 ? ROOMS_TEXT.series.results : note}
      onOpenPlayer={onOpenPlayer}
      second={total > 1 && folds.folded["cup"] !== true}
    />
  );
  return (
    <>
      <p className="note">{note}</p>
      <div className="rooms-own rooms-winner-block">
        {winners.length > 0 && <p className="rooms-winner-label">{ROOMS_TEXT.result.wins}</p>}
        <h2 className={winners.length > 1 ? "rooms-winner rooms-winner-shared" : "rooms-winner"}>
          {winners.length === 0 ? ROOMS_TEXT.result.noWinner : winnerNames}
        </h2>
      </div>
      {rematch}
      {total > 1 ? (
        <>
          <CupSection view={view} folds={folds} onOpenPlayer={onOpenPlayer} second={false} />
          <FoldSection<RoomFold> id="hillResults" title={seriesHillTitleOf(view)} view={folds}>
            {hillTable}
          </FoldSection>
        </>
      ) : (
        hillTable
      )}
    </>
  );
}

type FinishedStageProps = FoldedStageProps & {
  /** The actions for another contest, which stand above the tables so that no phone has to scroll to them. */
  rematch: ReactNode;
};

interface RematchProps {
  leader: boolean;
  live: boolean;
  onRematch: () => void;
  onReady: (ready: boolean) => void;
  ownReady: boolean;
  ready: { readonly ready: number; readonly total: number };
}

/** The leader's rematch with the count of the ready; for everyone else who may start it and their ready check. */
export function RematchActions({ leader, live, onRematch, onReady, ownReady, ready }: RematchProps) {
  return (
    <div className="rooms-room-actions rooms-stage-actions">
      {leader ? (
        <>
          <p className="note">{ROOMS_TEXT.room.readyCount(ready.ready, ready.total)}</p>
          <button type="button" className="row pixel-button main-action" aria-disabled={!live} onClick={onRematch}>
            {ROOMS_TEXT.result.rematch}
          </button>
        </>
      ) : (
        <>
          <p className="note">{ROOMS_TEXT.result.rematchByLeader}</p>
          <Check
            label={ROOMS_TEXT.room.readyCheck}
            checked={ownReady}
            onChange={(on) => {
              if (live) onReady(on);
            }}
          />
        </>
      )}
    </div>
  );
}

interface ActionsProps {
  leader: boolean;
  live: boolean;
  phase: RoomView["phase"];
  onOpenSettings: () => void;
  onLeave: () => void;
  onStart: () => void;
  /** What the leader's button between the rounds or the hills says. */
  nextLabel: string;
}

/** The actions under the table: the leader's next round and settings, and leaving for everyone. */
export function StageActions({ leader, live, phase, onOpenSettings, onLeave, onStart, nextLabel }: ActionsProps) {
  return (
    <div className="rooms-room-actions rooms-stage-actions">
      {leader && phase === "between" && (
        <button
          key="next"
          type="button"
          className="row pixel-button main-action"
          aria-disabled={!live}
          onClick={onStart}
        >
          {nextLabel}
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
  );
}
