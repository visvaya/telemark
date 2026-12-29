import { useEffect, useRef, useState, type RefObject } from "react";
import { currentJumper, isDisqualified, type JumpScore } from "../game/competition";
import { boardRows, placeBeforeJump, teamBoardRows, type BoardRow, type TeamBoardRow } from "../game/competition-board";
import { hundredths } from "../game/competition-common";
import { competitionOf, isCup, roundJustEnded, type CompetitionRun } from "../game/competition-run";
import { keptOf } from "../game/contest-save";
import type { PointsRule } from "../sim/jump-logic";
import type { HillRecord } from "../storage/save-data";
import type { CountryCode } from "../render/flags";
import { UI_TEXT } from "../text/ui-text";
import { boardSlice } from "./board-rows";
import { chosenOf, competitorCountry, competitorName, rivalsOf, teamCountry, teamName } from "./competition-names";
import { competitionTitle } from "./contest-description";
import { ContestFileButton } from "./contest-file-button";
import { PlaceHead, PlayerArrow, SkippedRow } from "./contest-parts";
import { FlagIcon } from "./flag-icon";
import { formatDistance, formatPoints } from "./number-text";
import { ScreenFrame } from "./screen-frame";
import { TeamMarker } from "./team-marker";
import { useFocusReturn } from "./use-focus-return";
import { TOUCH_QUERY } from "./use-media-query";

const T = () => UI_TEXT.competition;
/** The table's caption, which describes the board's way on and, with the heading, the screen's result. */
const CAPTION_ID = "contest-caption";
/** The team detail table's id, which its toggles name. */
const TEAM_DETAIL_ID = "contest-team-detail";

/** The record of the hill, with its holder when one was kept. */
function recordLine({ distanceM, holder }: HillRecord): string {
  const name = typeof holder === "number" ? T().playerName(holder) : holder;
  return T().hillRecord(formatDistance(distanceM, false), name);
}

interface Props {
  run: CompetitionRun;
  /** The hill's record, as kept by the game; absent when the hill has none. */
  record: HillRecord | undefined;
  /** Goes on: the next jump, or the next round. */
  onNext: () => void;
  onAgain: () => void;
  /** After a competition of a cup with more to come: the cup standings. */
  onStandings: () => void;
  /** After the competitions are over: to the menu, with nothing kept any more. */
  onMenu: () => void;
  /** Out of a competition under way: to the menu with it kept, or ended. */
  onLeave: () => void;
  focusOnEntry: boolean;
  /** Whether the board writes distances in half metres, as DSJ2 does. */
  halfMetres: boolean;
  /** The control that takes the focus when the screen returns from the leaving question; null otherwise. */
  focusId?: string | null;
  onFocusReturned?: () => void;
}

/** The next jumper's mark under the name; a shorter word where the table has least room. */
function Mark({ long, short }: { long: string; short: string }) {
  return (
    <span className="contest-mark">
      <span className="contest-mark-long">{long}</span>
      <span className="contest-mark-short" aria-hidden="true">
        {short}
      </span>
    </span>
  );
}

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
function JumpCell({
  score,
  rule,
  halfMetres,
  roundClass,
  showPoints = false,
}: {
  score: JumpScore | null;
  rule: PointsRule;
  halfMetres: boolean;
  roundClass: string;
  /** Whether the jump's points show beside its distance, where the table has room for them. */
  showPoints?: boolean;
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
            {formatDistance(score.distanceM, halfMetres)}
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
function TotalCell({ points, rule }: { points: number | null; rule: PointsRule }) {
  return (
    <td role="cell" className="contest-total">
      {points === null ? T().noJump : <span className="contest-total-value">{formatPoints(points, rule)}</span>}
    </td>
  );
}

/** The loss to the leader, in points, or nothing for the leader and before a jump. */
function LossCell({
  totalPoints,
  leaderTotal,
  rule,
}: {
  totalPoints: number | null;
  leaderTotal: number | null;
  rule: PointsRule;
}) {
  const loss =
    totalPoints === null || leaderTotal === null ? null : (hundredths(leaderTotal) - hundredths(totalPoints)) / 100;
  return (
    <td role="cell" className="contest-loss">
      {loss !== null && loss > 0 ? formatPoints(loss, rule) : ""}
    </td>
  );
}

/** A competitor's name with its flag and, when they jump next in the round under way, the mark that says so. */
function NameContent({
  name,
  country,
  flagHidden,
  next,
}: {
  name: string;
  country: CountryCode | null;
  flagHidden?: boolean;
  next: boolean;
}) {
  return (
    <>
      <span className="contest-who">
        {country !== null && (
          <span className="contest-flag" aria-hidden={flagHidden === true ? true : undefined}>
            <FlagIcon country={country} />
          </span>
        )}
        <span className="contest-name-text">{name}</span>
      </span>
      {next && <Mark long={T().nextJumper} short={T().nextJumperShort} />}
    </>
  );
}

/** The place, or before a competitor's first jump their start number, read out as what it is. */
function PlaceCell({ row, player }: { row: BoardRow; player: boolean }) {
  return (
    <td role="cell" className="contest-place">
      {player && <PlayerArrow />}
      {row.totalPoints === null ? (
        <span className="contest-early-number">
          <span aria-hidden="true">{row.startNumber}</span>
          <span className="sr-only">{T().startNumberSpoken(row.startNumber)}</span>
        </span>
      ) : row.place === null ? null : (
        T().place(row.place)
      )}
    </td>
  );
}

/** What the table is: the start list, the results during or after a round. */
function captionOf(run: CompetitionRun): string {
  const state = competitionOf(run);
  if (state.finished) return T().afterRound(state.round);
  if (roundJustEnded(run)) return T().afterRound(state.round - 1);
  const jumped = state.scores.some((round) => round.some((s) => s !== null));
  return jumped ? T().duringRound(state.round) : T().startList;
}

/** The round whose results the board shows: the one just ended, or the one under way. */
function shownRound(run: CompetitionRun): number {
  const state = competitionOf(run);
  if (state.finished) return state.round;
  return roundJustEnded(run) ? Math.max(1, state.round - 1) : state.round;
}

/** The best total on the board, for the loss column; null before any jump. */
function leaderTotalOf(rows: readonly { totalPoints: number | null }[]): number | null {
  let best: number | null = null;
  for (const row of rows) {
    if (row.totalPoints !== null && (best === null || row.totalPoints > best)) best = row.totalPoints;
  }
  return best;
}

/** A round's jump header; a narrow table writes the distances' unit in one heading over both jumps. */
function JumpHead({ round, rounds }: { round: number; rounds: number }) {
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

/** The competitor rows of the individual table, with the skipped places marked. */
function IndividualBoard({
  run,
  rows,
  whole,
  halfMetres,
  nextRef,
}: {
  run: CompetitionRun;
  rows: readonly BoardRow[];
  whole: boolean;
  halfMetres: boolean;
  nextRef: RefObject<HTMLTableRowElement | null>;
}) {
  const state = competitionOf(run);
  const rivals = rivalsOf(state);
  const chosen = chosenOf(run.settings);
  const rounds = shownRound(run);
  const leaderTotal = leaderTotalOf(rows);
  const isPlayer = (row: BoardRow) => state.competitors[row.competitor]?.kind === "player";
  const { items } = boardSlice(rows, isPlayer, whole);
  const columns = rounds + 4;
  return (
    <table role="table" className={`contest-table rounds-${rounds}`}>
      <caption id={CAPTION_ID} className="sr-only">
        {captionOf(run)}
      </caption>
      <thead role="rowgroup">
        <tr role="row">
          <PlaceHead />
          <th role="columnheader" scope="col" className="contest-name">
            {T().columns.jumper}
          </th>
          {Array.from({ length: rounds }, (_v, index) => index + 1).map((round) => (
            <JumpHead key={round} round={round} rounds={rounds} />
          ))}
          <th role="columnheader" scope="col" className="contest-total">
            {T().cupPoints}
          </th>
          <th role="columnheader" scope="col" className="contest-loss">
            {T().columns.loss}
          </th>
        </tr>
      </thead>
      <tbody role="rowgroup">
        {items.map((item) => {
          if (item.kind === "skipped") return <SkippedRow key={`skipped-${item.after}`} colSpan={columns} />;
          const { row } = item;
          const competitor = state.competitors[row.competitor];
          const next = row.competitor === currentJumper(state);
          const player = competitor?.kind === "player";
          const classes = ["contest-row", player && "contest-player", next && "contest-next"];
          return (
            <tr
              role="row"
              key={row.competitor}

              className={classes.filter(Boolean).join(" ")}
              ref={next ? nextRef : undefined}
            >
              <PlaceCell row={row} player={player} />
              <th role="rowheader" scope="row" className="contest-name">
                <NameContent
                  name={competitorName(competitor, rivals, chosen)}
                  country={competitorCountry(competitor, rivals, chosen)}
                  next={next && !roundJustEnded(run)}
                />
              </th>
              {Array.from({ length: rounds }, (_v, index) => index + 1).map((round) => (
                <JumpCell
                  key={round}
                  score={row.scores[round - 1] ?? null}
                  rule={run.pointsRule}
                  halfMetres={halfMetres}
                  roundClass={`contest-jump-${round}`}
                />
              ))}
              <TotalCell points={row.totalPoints} rule={run.pointsRule} />
              <LossCell totalPoints={row.totalPoints} leaderTotal={leaderTotal} rule={run.pointsRule} />
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** A team's per-round points: the sum of its jumpers' jumps in the round, or null before any of them jumped. */
function teamRoundPoints(team: TeamBoardRow, roundIndex: number): number | null {
  let sum = 0;
  let any = false;
  for (const member of team.members) {
    const score = member.scores[roundIndex] ?? null;
    if (score === null) continue;
    sum += hundredths(score.points);
    any = true;
  }
  return any ? sum / 100 : null;
}

/** The team summary's round header. */
function SeriesHead({ round, rounds }: { round: number; rounds: number }) {
  const label = T().columns.series(round);
  return (
    <th role="columnheader" scope="col" className={`contest-jump contest-jump-${round}`} aria-label={label}>
      {rounds === 1 ? (
        <span aria-hidden="true">{label}</span>
      ) : (
        <>
          <span className="contest-jump-label" aria-hidden="true">
            {label}
          </span>
          {round === 1 && (
            <span className="contest-jumps-label" aria-hidden="true">
              {T().columns.rounds}
            </span>
          )}
        </>
      )}
    </th>
  );
}

/** The row of a team in the team table; its name opens the team's jumpers below. */
function TeamRow({
  run,
  team,
  rounds,
  selected,
  leaderTotal,
  onSelect,
}: {
  run: CompetitionRun;
  team: TeamBoardRow;
  rounds: number;
  selected: boolean;
  leaderTotal: number | null;
  onSelect: () => void;
}) {
  const state = competitionOf(run);
  const teams = run.settings.team.teams;
  const played = team.members.some((m) => state.competitors[m.competitor]?.kind === "player");
  return (
    <tr role="row" className={`contest-row contest-team${played ? " contest-player" : ""}`}>
      <td role="cell" className="contest-place">
        {played && <PlayerArrow />}
        {team.place === null ? null : T().place(team.place)}
      </td>
      <th role="rowheader" scope="row" className="contest-name">
        <button
          type="button"
          className="contest-team-toggle"
          aria-expanded={selected}
          aria-controls={TEAM_DETAIL_ID}
          onClick={onSelect}
        >
          <NameContent
            name={teamName(team.slot, teams)}
            country={teamCountry(team.slot, teams)}
            flagHidden={teams[team.slot]?.name === undefined}
            next={false}
          />
          {selected && <TeamMarker />}
        </button>
      </th>
      {Array.from({ length: rounds }, (_v, index) => index + 1).map((round) => (
        <td role="cell" key={round} className={`contest-jump contest-jump-${round}`}>
          {formatRoundPoints(teamRoundPoints(team, round - 1), run.pointsRule)}
        </td>
      ))}
      <TotalCell points={team.totalPoints} rule={run.pointsRule} />
      <LossCell totalPoints={team.totalPoints} leaderTotal={leaderTotal} rule={run.pointsRule} />
    </tr>
  );
}

const formatRoundPoints = (points: number | null, rule: PointsRule): string =>
  points === null ? T().noJump : formatPoints(points, rule);

/** A jumper of the selected team in the team detail table. */
function TeamMemberRow({
  run,
  row,
  memberNumber,
  rounds,
  halfMetres,
  nextRef,
}: {
  run: CompetitionRun;
  row: BoardRow;
  memberNumber: number;
  rounds: number;
  halfMetres: boolean;
  nextRef: RefObject<HTMLTableRowElement | null>;
}) {
  const state = competitionOf(run);
  const competitor = state.competitors[row.competitor];
  const rivals = rivalsOf(state);
  const chosen = chosenOf(run.settings);
  const next = row.competitor === currentJumper(state);
  const player = competitor?.kind === "player";
  const classes = ["contest-row", player && "contest-player", next && "contest-next"];
  return (
    <tr role="row" className={classes.filter(Boolean).join(" ")} ref={next ? nextRef : undefined}>
      <td role="cell" className="contest-place">
        {player && <PlayerArrow />}
        <span aria-hidden="true">{`${memberNumber}.`}</span>
        <span className="sr-only">{T().startNumberSpoken(memberNumber)}</span>
      </td>
      <th role="rowheader" scope="row" className="contest-name">
        <NameContent
          name={competitorName(competitor, rivals, chosen)}
          country={competitorCountry(competitor, rivals, chosen)}
          next={next && !roundJustEnded(run)}
        />
      </th>
      {Array.from({ length: rounds }, (_v, index) => index + 1).map((round) => (
        <JumpCell
          key={round}
          score={row.scores[round - 1] ?? null}
          rule={run.pointsRule}
          halfMetres={halfMetres}
          roundClass={`contest-jump-${round}`}
          showPoints={rounds > 1}
        />
      ))}
      <TotalCell points={row.totalPoints} rule={run.pointsRule} />
    </tr>
  );
}

/** The jumpers of the selected team, below the team table. */
function TeamDetail({
  run,
  team,
  rounds,
  halfMetres,
  nextRef,
}: {
  run: CompetitionRun;
  team: TeamBoardRow;
  rounds: number;
  halfMetres: boolean;
  nextRef: RefObject<HTMLTableRowElement | null>;
}) {
  const roundLabel = T().teamRound(rounds);
  return (
    <div className="contest-team-detail" id={TEAM_DETAIL_ID}>
      <h2 className="contest-team-heading">
        {teamName(team.slot, run.settings.team.teams)}
        <span className="contest-round-suffix">{`, ${roundLabel}`}</span>
      </h2>
      <table role="table" className={`contest-table contest-team-detail-table rounds-${rounds}`}>
        <caption className="sr-only">{T().teamJumps}</caption>
        <thead role="rowgroup">
          <tr role="row">
            <th role="columnheader" scope="col" className="contest-place" aria-label={T().columns.startNumber}>
              <span className="contest-phone" aria-hidden="true">
                {T().columns.placeShort}
              </span>
              <span className="contest-desk" aria-hidden="true">
                {T().columns.startNumberShort}
              </span>
            </th>
            <th role="columnheader" scope="col" className="contest-name">
              {T().columns.name}
            </th>
            {Array.from({ length: rounds }, (_v, index) => index + 1).map((round) =>
              rounds === 1 ? (
                <th
                  role="columnheader"
                  key={round}
                  scope="col"
                  className="contest-jump contest-jump-1"
                  aria-label={T().columns.distance}
                >
                  <span aria-hidden="true">{T().columns.distance}</span>
                </th>
              ) : (
                <JumpHead key={round} round={round} rounds={rounds} />
              ),
            )}
            <th role="columnheader" scope="col" className="contest-total">
              {T().cupPoints}
            </th>
          </tr>
        </thead>
        <tbody role="rowgroup">
          {team.members.map((row, i) => (
            <TeamMemberRow
              key={row.competitor}
              run={run}
              row={row}
              memberNumber={i + 1}
              rounds={rounds}
              halfMetres={halfMetres}
              nextRef={nextRef}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** A team table: the teams, and the jumpers of the team whose name was last opened. */
function TeamBoard({
  run,
  teams,
  halfMetres,
  nextRef,
}: {
  run: CompetitionRun;
  teams: readonly TeamBoardRow[];
  halfMetres: boolean;
  nextRef: RefObject<HTMLTableRowElement | null>;
}) {
  const state = competitionOf(run);
  // After a round the player's team, not the one that starts the next: the same after the page is loaded again.
  const current = roundJustEnded(run) ? null : currentJumper(state);
  const defaultSlot =
    (current === null ? undefined : teams.find((team) => team.members.some((m) => m.competitor === current))?.slot) ??
    teams.find((team) => team.members.some((m) => state.competitors[m.competitor]?.kind === "player"))?.slot ??
    teams[0]?.slot ??
    0;
  const [selected, setSelected] = useState(defaultSlot);
  const team = teams.find((t) => t.slot === selected) ?? teams[0];
  const rounds = shownRound(run);
  const leaderTotal = leaderTotalOf(teams);
  return (
    <>
      <table role="table" className={`contest-table contest-team-table rounds-${rounds}`}>
        <caption id={CAPTION_ID} className="sr-only">
          {captionOf(run)}
        </caption>
        <thead role="rowgroup">
          <tr role="row">
            <PlaceHead />
            <th role="columnheader" scope="col" className="contest-name">
              {T().columns.team}
            </th>
            {Array.from({ length: rounds }, (_v, index) => index + 1).map((round) => (
              <SeriesHead key={round} round={round} rounds={rounds} />
            ))}
            <th role="columnheader" scope="col" className="contest-total">
              {T().cupPoints}
            </th>
            <th role="columnheader" scope="col" className="contest-loss">
              {T().columns.loss}
            </th>
          </tr>
        </thead>
        <tbody role="rowgroup">
          {teams.map((entry) => (
            <TeamRow
              key={entry.slot}
              run={run}
              team={entry}
              rounds={rounds}
              selected={entry.slot === team?.slot}
              leaderTotal={leaderTotal}
              onSelect={() => setSelected(entry.slot)}
            />
          ))}
        </tbody>
      </table>
      {team !== undefined && (
        <TeamDetail run={run} team={team} rounds={rounds} halfMetres={halfMetres} nextRef={nextRef} />
      )}
    </>
  );
}

/** The label of the board's button: the next round, or the next jumper with the place in the second round. */
function nextLabel(run: CompetitionRun): string {
  const state = competitionOf(run);
  if (roundJustEnded(run)) return T().nextRound;
  const next = currentJumper(state);
  const name = competitorName(state.competitors[next ?? -1], rivalsOf(state), chosenOf(run.settings));
  const place = state.round > 1 && next !== null ? placeBeforeJump(state, next) : null;
  return place === null ? T().next(name) : T().nextWithPlace(name, place);
}

/** The competition's title: the kind of competition, or the cup it belongs to. */
function titleOf(run: CompetitionRun): string {
  return competitionTitle(competitionOf(run).team !== undefined, isCup(run));
}

/** The choices below the board: the way on, the whole table, leaving and saving. */
function BoardActions({
  run,
  canExpand,
  whole,
  onWhole,
  primaryRef,
  onNext,
  onAgain,
  onStandings,
  onMenu,
  onLeave,
}: {
  run: CompetitionRun;
  canExpand: boolean;
  whole: boolean;
  onWhole: () => void;
  primaryRef: RefObject<HTMLButtonElement | null>;
  onNext: () => void;
  onAgain: () => void;
  onStandings: () => void;
  onMenu: () => void;
  onLeave: () => void;
}) {
  const state = competitionOf(run);
  return (
    <div className="screen-actions">
      {state.finished && isCup(run) ? (
        <>
          <button
            type="button"
            className="row pixel-button main-action"
            onClick={onStandings}
            ref={primaryRef}
            aria-describedby={CAPTION_ID}
          >
            {T().classification}
          </button>
          {canExpand && (
            <button type="button" className="row pixel-button" aria-expanded={whole} onClick={onWhole}>
              {whole ? T().less : T().wholeTable}
            </button>
          )}
          <button type="button" id="contest-leave" className="row pixel-button" onClick={onLeave}>
            {T().leaveJump}
          </button>
        </>
      ) : state.finished ? (
        <>
          <button type="button" className="row pixel-button main-action" onClick={onAgain}>
            {T().repeat}
          </button>
          {canExpand && (
            <button type="button" className="row pixel-button" aria-expanded={whole} onClick={onWhole}>
              {whole ? T().less : T().wholeTable}
            </button>
          )}
          <button type="button" id="contest-leave" className="row pixel-button" onClick={onMenu}>
            {UI_TEXT.jumpScreen.exit}
          </button>
        </>
      ) : (
        <>
          <button
            type="button"
            className="row pixel-button main-action"
            onClick={onNext}
            ref={primaryRef}
            aria-describedby={CAPTION_ID}
          >
            {nextLabel(run)}
          </button>
          {canExpand && (
            <button type="button" className="row pixel-button" aria-expanded={whole} onClick={onWhole}>
              {whole ? T().less : T().wholeTable}
            </button>
          )}
          <button type="button" id="contest-leave" className="row pixel-button" onClick={onLeave}>
            {T().leaveJump}
          </button>
        </>
      )}
      <ContestFileButton contest={keptOf(run, "board")} />
    </div>
  );
}

/**
 * The board between the jumps of a competition, the results after a round and the final classification. The focus
 * goes to the way on (the next jump or round), so the keyboard goes through a competition with Enter alone; at the
 * end of a single competition it goes to the heading, so one more Enter does not start another. The table's caption
 * describes the focused control, which a screen reader says with it.
 */
export function CompetitionScreen({
  run,
  record,
  onNext,
  onAgain,
  onStandings,
  onMenu,
  onLeave,
  focusOnEntry,
  halfMetres,
  focusId = null,
  onFocusReturned,
}: Props) {
  const primaryRef = useRef<HTMLButtonElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const nextRef = useRef<HTMLTableRowElement>(null);
  const [whole, setWhole] = useState(false);
  const { hill, cup } = run;
  const state = competitionOf(run);
  const team = state.team !== undefined;
  const resultsFirst = state.finished && !isCup(run);
  const entryTarget = resultsFirst ? headingRef : primaryRef;
  useFocusReturn(entryTarget, focusOnEntry, focusId, onFocusReturned);
  // On a phone the board of teams is taller than the screen: the next jumper's row comes into view, after the focus
  // has brought the button under the board there.
  useEffect(() => {
    if (globalThis.matchMedia(TOUCH_QUERY).matches) nextRef.current?.scrollIntoView({ block: "center" });
  }, []);
  const rounds = shownRound(run);
  const roundLabel = T().round(rounds);
  const teamRoundLabel = T().afterRoundShort(rounds);
  const recordText = record === undefined ? T().noHillRecord : recordLine(record);
  const teamRows = team ? teamBoardRows(state) : [];
  const individualRows = team ? [] : boardRows(state);
  const canExpand =
    !team && boardSlice(individualRows, (row) => state.competitors[row.competitor]?.kind === "player", whole).canExpand;
  const title = titleOf(run);
  const bottom = state.finished
    ? {
        name: T().boardTitle,
        value: isCup(run) ? UI_TEXT.screenBar.event(cup.index + 1, cup.schedule.length) : T().finalTitle,
      }
    : isCup(run)
      ? { name: T().boardTitle, value: UI_TEXT.screenBar.event(cup.index + 1, cup.schedule.length) }
      : {
          name: T().round(state.round),
          value: nextValue(run),
        };
  return (
    <ScreenFrame
      className={team ? "contest-team-screen" : ""}
      header={
        <header className="screen-header">
          <h1 className="screen-title" tabIndex={-1} ref={headingRef} aria-describedby={CAPTION_ID}>
            {title}
          </h1>
        </header>
      }
      bottom={bottom}
    >
      <section className="contest-section">
        <div className="contest-heading">
          <h2 className="contest-heading-title">
            <span className="contest-phone">{UI_TEXT.hillLabel(hill.name, hill.kPointM)}</span>
            <span className="contest-desk">
              {team
                ? UI_TEXT.hillLabel(hill.name, hill.kPointM)
                : `${UI_TEXT.hillLabel(hill.name, hill.kPointM)}, ${roundLabel}`}
            </span>
          </h2>
          <p className="note contest-record">
            {team ? (
              `${teamRoundLabel}, ${recordText}`
            ) : (
              <>
                <span className="contest-phone">{`${roundLabel}, ${recordText}`}</span>
                <span className="contest-desk">{recordText}</span>
              </>
            )}
          </p>
        </div>
        {team ? (
          <TeamBoard run={run} teams={teamRows} halfMetres={halfMetres} nextRef={nextRef} />
        ) : (
          <IndividualBoard run={run} rows={individualRows} whole={whole} halfMetres={halfMetres} nextRef={nextRef} />
        )}
      </section>
      <BoardActions
        run={run}
        canExpand={canExpand}
        whole={whole}
        onWhole={() => setWhole(!whole)}
        primaryRef={primaryRef}
        onNext={onNext}
        onAgain={onAgain}
        onStandings={onStandings}
        onMenu={onMenu}
        onLeave={onLeave}
      />
    </ScreenFrame>
  );
}

/** The bottom bar's value while a competition runs: who jumps next, or what the table shows. */
function nextValue(run: CompetitionRun): string {
  const state = competitionOf(run);
  const next = currentJumper(state);
  if (next === null) return captionOf(run);
  return UI_TEXT.screenBar.starts(competitorName(state.competitors[next], rivalsOf(state), chosenOf(run.settings)));
}
