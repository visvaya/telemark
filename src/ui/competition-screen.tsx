import { useEffect, useRef, type RefObject } from "react";
import { currentJumper, isDisqualified, type Competitor, type JumpScore } from "../game/competition";
import { boardRows, placeBeforeJump, teamBoardRows, type BoardRow, type TeamBoardRow } from "../game/competition-board";
import type { Rival } from "../game/competition-rivals";
import { competitionOf, isCup, roundJustEnded, type CompetitionRun } from "../game/competition-run";
import { keptOf } from "../game/contest-save";
import { cupPhase } from "../game/cup";
import type { PointsRule } from "../sim/jump-logic";
import type { HillRecord } from "../storage/save-data";
import { UI_TEXT } from "../text/ui-text";
import {
  chosenOf,
  competitorCountry,
  competitorName,
  rivalsOf,
  tableShortNames,
  type Chosen,
} from "./competition-names";
import { AbandonChoice } from "./abandon-question";
import { ContestFileButton } from "./contest-file-button";
import { NameInTable } from "./cut-name";
import { FlagIcon } from "./flag-icon";
import { Fitted } from "./fitted";
import { formatDistance, formatPoints } from "./number-text";
import { TeamTitle } from "./team-title";
import { ScreenFrame } from "./screen-frame";
import { useEntryFocus } from "./use-entry-focus";
import { TOUCH_QUERY } from "./use-media-query";

const T = () => UI_TEXT.competition;

/** The record of the hill, with its holder when one was kept. */
function recordLine({ distanceM, holder }: HillRecord): string {
  const name = typeof holder === "number" ? T().playerName(holder) : holder;
  return T().hillRecord(formatDistance(distanceM, false), name);
}
/** The table's caption, which describes the board's way on and, with the heading, the screen's result. */
const CAPTION_ID = "contest-caption";
/** From this many competitors places take two digits, and their column is wider. */
const MANY_COMPETITORS = 10;

interface Props {
  run: CompetitionRun;
  /** The hill's record, as kept by the game; absent when the hill has none. */
  record: HillRecord | undefined;
  /** Goes on: the next jump, or the next round. */
  onNext: () => void;
  onAgain: () => void;
  /** After a competition of a cup with more to come: the cup standings. */
  onStandings: () => void;
  /** After the last competition of a cup: the end screen. */
  onEnd: () => void;
  /** After the competitions are over: to the menu, with nothing kept any more. */
  onMenu: () => void;
  /** Out of a competition under way: to the menu with it kept, or ended. */
  onLeave: () => void;
  onFinish: () => void;
  focusOnEntry: boolean;
  /** Whether the board writes distances in half metres, as DSJ2 does. */
  halfMetres: boolean;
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

/**
 * Points with their unit, kept on one line. Points to the hundredth are a digit longer and take the short unit at
 * every width, so they stay in their columns.
 */
function Points({ points, rule }: { points: number; rule: PointsRule }) {
  return (
    <>
      {`${formatPoints(points, rule)} `}
      {rule === "centimetre" ? (
        <>
          <span className="sr-only">{T().pointsUnit}</span>
          <span aria-hidden="true">{T().pointsUnitShort}</span>
        </>
      ) : (
        <Fitted long={T().pointsUnit} short={T().pointsUnitShort} />
      )}
    </>
  );
}

/** A total in its cell; a dash before the first jump. */
function TotalCell({ points, rule }: { points: number | null; rule: PointsRule }) {
  return (
    <td className="contest-total">
      {points === null ? (
        T().noJump
      ) : (
        <span className="contest-total-value">
          <Points points={points} rule={rule} />
        </span>
      )}
    </td>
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
 * A jump in its round's cell: the distance over the points, two lines. A fall sets the distance in slanted letters
 * and is read out as a word; a disqualified jump (no distance) says so in place of the distance, in the red the jump
 * view writes it in, over the points it costs (the original's penalty, or 0 under the fis rule).
 */
function JumpCell({ score, rule, halfMetres }: { score: JumpScore | null; rule: PointsRule; halfMetres: boolean }) {
  if (score === null) return <td className="contest-jump">{T().noJump}</td>;
  const disqualified = isDisqualified(score);
  const fell = score.fell && !disqualified;
  return (
    <td className={fell ? "contest-jump contest-fell" : "contest-jump"}>
      {disqualified ? (
        <Disqualified />
      ) : (
        <span className="contest-distance">{T().distance(formatDistance(score.distanceM, halfMetres))}</span>
      )}
      <span className="contest-points">
        <Points points={score.points} rule={rule} />
        {fell && <span className="sr-only">{`${UI_TEXT.punctuation.list}${T().fell}`}</span>}
      </span>
    </td>
  );
}

/** The competitor's name: the full one, and the short one that takes its place on a narrow screen. */
function NameCell(p: {
  competitor: Competitor | undefined;
  rivals: readonly Rival[];
  chosen: Chosen;
  /** The short name as this table tells it from the others. */
  short: string;
  next: boolean;
}) {
  const { competitor, rivals, chosen, short, next } = p;
  const full = competitorName(competitor, rivals, chosen);
  const country = competitorCountry(competitor, rivals, chosen);
  return (
    <th scope="row" className="contest-name">
      <NameInTable full={full} short={short}>
        {country !== null && <FlagIcon country={country} />}
      </NameInTable>
      {next && <Mark long={T().nextJumper} short={T().nextJumperShort} />}
    </th>
  );
}

/**
 * The place, or before a competitor's first jump their start number where the table has no column for it (as the
 * original's table does): without the dot of a place, so it does not read as one, and read out as what it is. A
 * jumper of a team has no place, so after a jump the cell is empty.
 */
function PlaceCell({ row }: { row: BoardRow }) {
  const early = row.totalPoints === null ? <EarlyNumber row={row} /> : null;
  return <td className="contest-place">{row.place === null ? early : T().place(row.place)}</td>;
}

function EarlyNumber({ row }: { row: BoardRow }) {
  return (
    <span className="contest-early-number">
      <span aria-hidden="true">{row.startNumber}</span>
      <span className="sr-only">{T().startNumberSpoken(row.startNumber)}</span>
    </span>
  );
}

/** What the table is: the start list, the results during or after a round, or the final classification. */
function captionOf(run: CompetitionRun): string {
  const state = competitionOf(run);
  if (state.finished) return T().finalTitle;
  if (roundJustEnded(run)) return T().afterRound(state.round - 1);
  const jumped = state.scores.some((round) => round.some((s) => s !== null));
  return jumped ? T().duringRound(state.round) : T().startList;
}

/** A competitor's row. The next jumper's row of a team competition takes `nextRef`, and stands out. */
function CompetitorRow({
  run,
  row,
  halfMetres,
  nextRef,
}: {
  run: CompetitionRun;
  row: BoardRow;
  halfMetres: boolean;
  nextRef?: RefObject<HTMLTableRowElement | null>;
}) {
  const state = competitionOf(run);
  const competitor = state.competitors[row.competitor];
  const rivals = rivalsOf(state);
  const chosen = chosenOf(run.settings);
  const next = row.competitor === currentJumper(state);
  const highlighted = next && nextRef !== undefined;
  const classes = ["contest-row", competitor?.kind === "player" && "contest-player", highlighted && "contest-next"];
  return (
    <tr className={classes.filter(Boolean).join(" ")} ref={highlighted ? nextRef : undefined}>
      <PlaceCell row={row} />
      <td className="contest-number">{row.startNumber}</td>
      <NameCell
        competitor={competitor}
        rivals={rivals}
        chosen={chosen}
        short={tableShortNames(state.competitors, rivals, chosen)[row.competitor] ?? ""}
        next={next}
      />
      {row.scores.map((s, i) => (
        // oxlint-disable-next-line react/no-array-index-key -- one cell per round, in round order
        <JumpCell key={i} score={s} rule={run.pointsRule} halfMetres={halfMetres} />
      ))}
      <TotalCell points={row.totalPoints} rule={run.pointsRule} />
    </tr>
  );
}

/**
 * A team as a group of rows of its own, named by the team: its place and total, and its jumpers under them. The group
 * and its header carry the team's name to a screen reader.
 */
function TeamRows({
  run,
  team,
  halfMetres,
  nextRef,
}: {
  run: CompetitionRun;
  team: TeamBoardRow;
  halfMetres: boolean;
  nextRef: RefObject<HTMLTableRowElement | null>;
}) {
  const nameId = `contest-team-${team.slot}`;
  const competitors = competitionOf(run).competitors;
  const played = team.members.some((m) => competitors[m.competitor]?.kind === "player");
  return (
    <tbody aria-labelledby={nameId}>
      <tr className={played ? "contest-row contest-team contest-player" : "contest-row contest-team"}>
        <td className="contest-place">{team.place === null ? null : T().place(team.place)}</td>
        {/* oxlint-disable-next-line jsx-a11y/control-has-associated-label -- an empty cell of the table: a team has no start number */}
        <td className="contest-number" />
        {/* The name takes the columns of the jumpers' names and jumps. */}
        <th scope="rowgroup" colSpan={3} className="contest-name">
          <span className="contest-who" id={nameId}>
            <TeamTitle slot={team.slot} teams={run.settings.team.teams} />
          </span>
        </th>
        <TotalCell points={team.totalPoints} rule={run.pointsRule} />
      </tr>
      {team.members.map((row) => (
        <CompetitorRow key={row.competitor} run={run} row={row} halfMetres={halfMetres} nextRef={nextRef} />
      ))}
    </tbody>
  );
}

/** The width of the places: two digits from ten competitors on; the places of teams take one. */
function tableClass(run: CompetitionRun): string {
  const state = competitionOf(run);
  const size = state.competitors.length >= MANY_COMPETITORS ? " contest-many" : "";
  const layout = state.team === undefined ? size : " contest-teams-table";
  return `contest-table${layout}${run.pointsRule === "centimetre" ? " contest-hundredths" : ""}`;
}

/**
 * Every competitor in one table: place, start number (where the table is wide enough), name, a column per round
 * and the total; those still to jump below with no place. A team competition groups the rows by team, the teams in
 * the order of their places. The jumps since the board was last shown and the next jumper are marked in words, not
 * colour alone.
 */
function Board({
  run,
  halfMetres,
  nextRef,
}: {
  run: CompetitionRun;
  halfMetres: boolean;
  nextRef: RefObject<HTMLTableRowElement | null>;
}) {
  const state = competitionOf(run);
  return (
    <table className={tableClass(run)}>
      <caption id={CAPTION_ID}>{captionOf(run)}</caption>
      <thead>
        <tr>
          <th scope="col" className="contest-place">
            <span aria-hidden="true">{T().columns.placeShort}</span>
            <span className="sr-only">{T().columns.place}</span>
          </th>
          <th scope="col" className="contest-number">
            <span aria-hidden="true">{T().columns.startNumberShort}</span>
            <span className="sr-only">{T().columns.startNumber}</span>
          </th>
          <th scope="col">{T().columns.name}</th>
          <th scope="col" className="contest-jump">
            {T().columns.jump(1)}
          </th>
          <th scope="col" className="contest-jump">
            {T().columns.jump(2)}
          </th>
          <th scope="col" className="contest-total">
            {T().columns.total}
          </th>
        </tr>
      </thead>
      {state.team === undefined ? (
        <tbody>
          {boardRows(state).map((row) => (
            <CompetitorRow key={row.competitor} run={run} row={row} halfMetres={halfMetres} />
          ))}
        </tbody>
      ) : (
        teamBoardRows(state).map((team) => (
          <TeamRows key={team.slot} run={run} team={team} halfMetres={halfMetres} nextRef={nextRef} />
        ))
      )}
    </table>
  );
}

/** The label of the board's button: the next round, or the next jumper with the place in the second round. */
function nextLabel(run: CompetitionRun): string {
  const state = competitionOf(run);
  if (roundJustEnded(run)) return T().nextRound(state.round);
  const next = currentJumper(state);
  const name = competitorName(state.competitors[next ?? -1], rivalsOf(state), chosenOf(run.settings));
  const place = state.round > 1 && next !== null ? placeBeforeJump(state, next) : null;
  return place === null ? T().next(name) : T().nextWithPlace(name, place);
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
  onEnd,
  onMenu,
  onLeave,
  onFinish,
  focusOnEntry,
  halfMetres,
}: Props) {
  const primaryRef = useRef<HTMLButtonElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const { hill, cup } = run;
  const state = competitionOf(run);
  // A single competition that is over offers "again" with its results still on the screen: the focus rests on
  // them, as a button that replaces them would give them up on one press of Enter.
  const resultsFirst = state.finished && !isCup(run);
  useEntryFocus(resultsFirst ? headingRef : primaryRef, focusOnEntry);
  // On a phone the board of teams is taller than the screen: the next jumper's row comes into view, after the focus
  // has brought the button under the board there.
  const nextRef = useRef<HTMLTableRowElement>(null);
  useEffect(() => {
    if (globalThis.matchMedia(TOUCH_QUERY).matches) nextRef.current?.scrollIntoView({ block: "center" });
  }, []);
  const cupNext = cupPhase(cup) === "standings";
  const next = currentJumper(state);
  const nextName =
    next === null ? null : competitorName(state.competitors[next], rivalsOf(state), chosenOf(run.settings));
  const bottom = state.finished
    ? {
        name: T().boardTitle,
        value: isCup(run) ? UI_TEXT.screenBar.event(cup.index + 1, cup.schedule.length) : T().finalTitle,
      }
    : isCup(run)
      ? { name: T().boardTitle, value: UI_TEXT.screenBar.event(cup.index + 1, cup.schedule.length) }
      : {
          name: T().round(state.round),
          value: nextName === null ? captionOf(run) : UI_TEXT.screenBar.starts(nextName),
        };
  return (
    <ScreenFrame
      header={
        <header className="contest-header">
          <h1 className="screen-title" tabIndex={-1} ref={headingRef} aria-describedby={CAPTION_ID}>
            {T().boardTitle}
          </h1>
          <p className="note">{UI_TEXT.hillLabel(hill.name, hill.kPointM)}</p>
          {isCup(run) && <p className="note">{T().competitionOf(cup.index + 1, cup.schedule.length)}</p>}
        </header>
      }
      bottom={bottom}
    >
      <section className="contest-section">
        <Board run={run} halfMetres={halfMetres} nextRef={nextRef} />
        <p className="note contest-record">{record === undefined ? T().noHillRecord : recordLine(record)}</p>
      </section>
      <div className="menu">
        {state.finished && isCup(run) ? (
          <>
            <button
              type="button"
              className="row pixel-button main-action"
              onClick={cupNext ? onStandings : onEnd}
              ref={primaryRef}
              aria-describedby={CAPTION_ID}
            >
              {cupNext ? T().toCupStandings : T().toCupEnd}
            </button>
            {/* After the last competition nothing is left to abandon: the way on is the end screen. */}
            {cupNext && <AbandonChoice label={T().abandon} onLeave={onLeave} onEnd={onFinish} />}
          </>
        ) : state.finished ? (
          <>
            <button type="button" className="row pixel-button main-action" onClick={onAgain}>
              {T().repeat}
            </button>
            <button type="button" className="row pixel-button" onClick={onMenu}>
              {T().menu}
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
            <AbandonChoice label={T().abandon} onLeave={onLeave} onEnd={onFinish} />
          </>
        )}
        <ContestFileButton contest={keptOf(run, "board")} />
      </div>
    </ScreenFrame>
  );
}
