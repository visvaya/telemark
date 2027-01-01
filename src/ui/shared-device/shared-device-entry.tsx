import { useRef, useState, type CSSProperties } from "react";
import { currentJumper, standings, type StandingRow } from "../../game/competition";
import { contestJumpHud } from "../../game/competition-board";
import { competitionOf, isCup, type CompetitionRun } from "../../game/competition-run";
import { keptOf } from "../../game/contest-save";
import { contestResult, type ContestStage } from "../../game/contest-stage";
import { UI_TEXT } from "../../text/ui-text";
import { boardSlice, type BoardItem } from "../board-rows";
import { chosenOf, competitorName, rivalsOf } from "../competition-names";
import { JumpCell, JumpHead, TotalCell } from "../contest-cells";
import { competitionTitle } from "../contest-description";
import { ContestFileButton } from "../contest-file-button";
import { PlaceHead, PlayerArrow, SkippedRow } from "../contest-parts";
import { ScreenFrame } from "../screen-frame";
import { TOUCH_QUERY, useMediaQuery } from "../use-media-query";
import { useFocusReturn } from "../use-focus-return";
import { formatDistance, formatPoints } from "../number-text";
import { hyphenateName } from "../name-hyphens";
import { longestWordEm } from "./name-fit";

const T = () => UI_TEXT.competition;
const N = () => UI_TEXT.sharedDevice;

/** The props of the screens for players who share a device, loaded in their own chunk when one is shown. */
export interface SharedDeviceProps {
  stage: Exclude<ContestStage, "board">;
  run: CompetitionRun;
  halfMetres: boolean;
  focusOnEntry: boolean;
  /** The control that takes the focus when the screen returns from the leaving question; null otherwise. */
  focusId: string | null;
  onFocusReturned: () => void;
  onJump: () => void;
  onOpenTable: () => void;
  onLeave: () => void;
  onAgain: () => void;
  onChangePlayers: () => void;
  onChangeHill: () => void;
  onMenu: () => void;
  /** The way out of the frame shown while the screens load. */
  onBack: () => void;
}

/** Hands a width of names to the styles, which size the letters by it. */
function nameWidth(em: number): CSSProperties {
  const style: CSSProperties & Record<"--name-em", number> = { "--name-em": em };
  return style;
}

/** The name of a competitor of the run. */
function nameOf(run: CompetitionRun, competitor: number): string {
  const state = competitionOf(run);
  return competitorName(state.competitors[competitor], rivalsOf(state), chosenOf(run.settings));
}

/** The title of the individual competition, or of the cup it is a part of. */
const titleOf = (run: CompetitionRun): string => competitionTitle(false, isCup(run));

/** One fact of the hand over screen: its label and its value. */
function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="hand-over-fact">
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

/** What a jumper needs before the next jump: the leader, the leader's points, what is missing and the first jump. */
function JumpFacts({ run, competitor, halfMetres }: { run: CompetitionRun; competitor: number; halfMetres: boolean }) {
  const state = competitionOf(run);
  const rows = standings(state);
  const leaderPlace = rows[0]?.place;
  const leaders = leaderPlace === undefined ? [] : rows.filter((row) => row.place === leaderPlace);
  const leaderTotal = rows[0]?.totalPoints ?? null;
  const hud = contestJumpHud(state, competitor, run.hill.kPointM);
  const first = state.round > 1 ? (state.scores[0]?.[competitor] ?? null) : null;
  return (
    <dl className="hand-over-facts">
      {leaders.length > 0 && (
        <Fact
          label={N().leads}
          value={leaders.map((row) => nameOf(run, row.competitor)).join(UI_TEXT.punctuation.list)}
        />
      )}
      {leaderTotal !== null && <Fact label={N().leaderScore} value={formatPoints(leaderTotal, run.pointsRule)} />}
      {hud.neededPoints !== null && (
        <Fact label={N().toLead} value={`${formatPoints(hud.neededPoints, run.pointsRule)} ${T().pointsUnit}`} />
      )}
      {first !== null && (
        <Fact
          label={T().columns.jump(1)}
          value={
            first.distanceM > 0 ? T().distance(formatDistance(first.distanceM, halfMetres)) : T().disqualifiedShort
          }
        />
      )}
    </dl>
  );
}

/** The hand over before a jump: who jumps now, who leads, and the way to jump or see the table. */
function HandOver(p: SharedDeviceProps) {
  const { run } = p;
  const state = competitionOf(run);
  const jumper = currentJumper(state);
  const primaryRef = useRef<HTMLButtonElement>(null);
  const touch = useMediaQuery(TOUCH_QUERY);
  useFocusReturn(primaryRef, p.focusOnEntry, p.focusId, p.onFocusReturned);
  if (jumper === null) return null;
  const name = nameOf(run, jumper);
  return (
    <ScreenFrame
      title={titleOf(run)}
      className="hand-over-screen"
      bottom={{ name: touch ? N().handOverPhone : N().handOverSeat, value: name }}
    >
      <div className="hand-over">
        <h2 className="hand-over-hill">{UI_TEXT.hillLabel(run.hill.name, run.hill.kPointM)}</h2>
        <p className="note hand-over-round">
          {`${T().round(state.round)}${UI_TEXT.punctuation.list}${N().jumpOf(state.position + 1, state.order.length)}`}
        </p>
        <p className="note hand-over-now">{N().nowJumps}</p>
        <h2 className="hand-over-current" id="hand-over-jumper" style={nameWidth(longestWordEm([name]))}>
          {name}
        </h2>
        <JumpFacts run={run} competitor={jumper} halfMetres={p.halfMetres} />
        <div className="screen-actions hand-over-actions">
          <button
            type="button"
            id="hand-over-jump"
            className="row pixel-button main-action"
            ref={primaryRef}
            aria-describedby="hand-over-jumper"
            onClick={p.onJump}
          >
            {N().jump}
          </button>
          <button type="button" id="hand-over-table" className="row pixel-button" onClick={p.onOpenTable}>
            {N().table}
          </button>
          <button type="button" id="hand-over-leave" className="row pixel-button" onClick={p.onLeave}>
            {T().leaveJump}
          </button>
        </div>
      </div>
    </ScreenFrame>
  );
}

/** The final table, in the classification order; among rivals the players' rows are marked. */
function ResultTable({
  run,
  items,
  halfMetres,
}: {
  run: CompetitionRun;
  items: readonly BoardItem<StandingRow>[];
  halfMetres: boolean;
}) {
  const { competitors } = competitionOf(run);
  const amongRivals = competitors.some(({ kind }) => kind === "cpu");
  const marked = (competitor: number) => amongRivals && competitors[competitor]?.kind === "player";
  return (
    <table role="table" className="contest-table contest-result-table rounds-2" aria-label={N().finalNote}>
      <thead role="rowgroup">
        <tr role="row">
          <PlaceHead />
          <th role="columnheader" scope="col" className="contest-name">
            {T().columns.jumper}
          </th>
          <JumpHead round={1} rounds={2} />
          <JumpHead round={2} rounds={2} />
          <th role="columnheader" scope="col" className="contest-total">
            {T().cupPoints}
          </th>
        </tr>
      </thead>
      <tbody role="rowgroup">
        {items.map((item) => {
          if (item.kind === "skipped") return <SkippedRow key={`after-${item.after}`} colSpan={5} />;
          const { row } = item;
          return (
            <tr
              role="row"
              key={row.competitor}
              className={marked(row.competitor) ? "contest-row contest-player" : "contest-row"}
            >
              <td role="cell" className="contest-place">
                {marked(row.competitor) && <PlayerArrow />}
                {T().place(row.place)}
              </td>
              <th role="rowheader" scope="row" className="contest-name">
                {hyphenateName(nameOf(run, row.competitor))}
              </th>
              <JumpCell
                score={row.scores[0] ?? null}
                rule={run.pointsRule}
                halfMetres={halfMetres}
                roundClass="contest-jump-1"
              />
              <JumpCell
                score={row.scores[1] ?? null}
                rule={run.pointsRule}
                halfMetres={halfMetres}
                roundClass="contest-jump-2"
              />
              <TotalCell points={row.totalPoints} rule={run.pointsRule} />
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** The end of a competition: every winner, the table of both jumps, and the ways to play again or change it. */
function ContestResult(p: SharedDeviceProps) {
  const { run } = p;
  const result = contestResult(competitionOf(run));
  const winnerRef = useRef<HTMLHeadingElement>(null);
  useFocusReturn(winnerRef, p.focusOnEntry, p.focusId, p.onFocusReturned);
  const [whole, setWhole] = useState(false);
  const { competitors } = competitionOf(run);
  const { items, canExpand } = boardSlice(result.rows, (row) => competitors[row.competitor]?.kind === "player", whole);
  const winnerNames = result.longest === null ? [] : result.winners.map((row) => nameOf(run, row.competitor));
  const winner = winnerNames.length > 0 ? winnerNames.join(UI_TEXT.punctuation.list) : N().noJumps;
  // Shared winners have a comma after each name but the last.
  const comma = winnerNames.length > 1 ? 0.75 : 0;
  const winnerEm = longestWordEm(winnerNames.length > 0 ? winnerNames : [winner]) + comma;
  const longest = result.longest;
  const longestValue =
    longest === null
      ? N().noJumps
      : `${T().distance(formatDistance(longest.distanceM, p.halfMetres))}${UI_TEXT.punctuation.list}${nameOf(run, longest.competitor)}`;
  return (
    <ScreenFrame title={titleOf(run)} bottom={{ name: N().longest, value: longestValue }}>
      <div className="contest-result">
        <h2 className="contest-result-hill">{UI_TEXT.hillLabel(run.hill.name, run.hill.kPointM)}</h2>
        <p className="note contest-result-note">{N().finalNote}</p>
        <p className="contest-result-winner-label" id="contest-result-winner-label">
          {UI_TEXT.screenBar.winner}
        </p>
        <h2
          className="contest-result-winner"
          ref={winnerRef}
          tabIndex={-1}
          aria-describedby="contest-result-winner-label"
          style={nameWidth(winnerEm)}
        >
          {winner}
        </h2>
        <ResultTable run={run} items={items} halfMetres={p.halfMetres} />
        <div className="screen-actions contest-result-actions">
          <button
            type="button"
            id="contest-result-rematch"
            className="row pixel-button main-action"
            onClick={p.onAgain}
          >
            {N().rematch}
          </button>
          {canExpand && (
            <button type="button" className="row pixel-button" aria-expanded={whole} onClick={() => setWhole(!whole)}>
              {whole ? T().less : T().wholeTable}
            </button>
          )}
          <button
            type="button"
            id="contest-result-change-players"
            className="row pixel-button"
            onClick={p.onChangePlayers}
          >
            {N().changePlayers}
          </button>
          <button type="button" id="contest-result-change-hill" className="row pixel-button" onClick={p.onChangeHill}>
            {UI_TEXT.jumpScreen.changeHill}
          </button>
          <button type="button" id="contest-result-menu" className="row pixel-button" onClick={p.onMenu}>
            {UI_TEXT.jumpScreen.exit}
          </button>
          <ContestFileButton contest={keptOf(run, "board")} />
        </div>
      </div>
    </ScreenFrame>
  );
}

/** The screens for players who share a device: the hand over before a jump, and the result. */
export function SharedDeviceApp(p: SharedDeviceProps) {
  return p.stage === "result" ? <ContestResult {...p} /> : <HandOver {...p} />;
}
