import { useEffect, useRef, type CSSProperties } from "react";
import {
  ROUND_COUNT,
  currentJumper,
  standings,
  type CompetitionSettings,
  type StandingRow,
} from "../../game/competition";
import { contestJumpHud } from "../../game/competition-board";
import { RIVALS } from "../../game/competition-rivals";
import { competitionOf, roundJustEnded, type CompetitionRun } from "../../game/competition-run";
import { keptOf, type SavedContest } from "../../game/contest-save";
import type { HillChoice } from "../../game/hill-choice";
import type { HillRecord } from "../../storage/save-data";
import {
  TURNS_MIN_PLAYERS,
  TURNS_PLAYER_COUNT,
  turnsCanStart,
  turnsHill,
  turnsPlayerCount,
  turnsResult,
  turnsStageOf,
  type TurnsSetup,
} from "../../game/turns";
import { UI_TEXT } from "../../text/ui-text";
import type { Screen } from "../app-screen";
import { ChoiceSelect } from "../choice-select";
import { chosenOf, competitorName, rivalsOf } from "../competition-names";
import { JumpCell, JumpHead, TotalCell } from "../contest-cells";
import { CompetitionScreen } from "../competition-screen";
import { PlaceHead } from "../contest-parts";
import { EntryRow, FoldSection, replaced, type SetupFolds } from "../setup-parts";
import { ScreenFrame } from "../screen-frame";
import { TOUCH_QUERY, useMediaQuery } from "../use-media-query";
import { guardHeldPress } from "../held-key";
import { useFocusReturn } from "../use-focus-return";
import { formatExactDistance, formatPoints } from "../number-text";
import { hyphenateName } from "../name-hyphens";
import { longestWordEm, twoLineEm } from "./name-fit";

const T = () => UI_TEXT.competition;
const N = () => UI_TEXT.turns;

/** The props the application hands the turns screens, loaded in their own chunk when one is opened. */
export interface TurnsProps {
  screen: Extract<Screen, { kind: "turns-setup" | "turns" }>;
  hills: readonly HillChoice[];
  /** The individual competition's names and rules, which a game of turns shares. */
  competition: CompetitionSettings;
  turns: TurnsSetup;
  records: Readonly<Record<string, HillRecord>>;
  folds: SetupFolds;
  onTurnsChange: (turns: TurnsSetup) => void;
  onStart: (hill: HillChoice, setup: TurnsSetup) => void;
  onEditPlayer: (slot: number) => void;
  onBack: () => void;
  focusOnEntry: boolean;
  focusId: string | null;
  onFocusReturned: () => void;
  run: CompetitionRun | null;
  halfMetres: boolean;
  tableOpen: boolean;
  onJump: () => void;
  onOpenTable: () => void;
  onCloseTable: () => void;
  onNextRound: () => void;
  onLeave: (returnId: "turns-leave" | "contest-leave") => void;
  onAgain: () => void;
  onChangePlayers: () => void;
  onChangeHill: () => void;
  onMenu: () => void;
  onResultDrawn: (game: SavedContest) => void;
}

/** The eight places of the players, each with its fixed row id. */
const PLAYER_PLACES = Array.from({ length: TURNS_PLAYER_COUNT }, (_value, slot) => ({
  id: `turns-player-${slot}`,
  slot,
}));

/** The names of the hills, by id, as the list shows them. */
function hillNames(hills: readonly HillChoice[]): Record<string, string> {
  const names: Record<string, string> = {};
  for (const hill of hills) names[hill.id] = UI_TEXT.hillLabel(hill.name, hill.kPointM);
  return names;
}

/** Hands a width of names to the styles, which size the columns or the letters by it. */
function nameWidth(em: number): CSSProperties {
  const style: CSSProperties & Record<"--name-em", number> = { "--name-em": em };
  return style;
}

/** The players of a game of turns, in a two-column grid, each with its box and the row that opens its editor. */
function TurnsPlayers(p: {
  setup: TurnsSetup;
  competition: CompetitionSettings;
  folds: SetupFolds;
  onChange: (setup: TurnsSetup) => void;
  onEdit: (slot: number) => void;
}) {
  const active = turnsPlayerCount(p.setup);
  const names = PLAYER_PLACES.map(({ slot }) => competitorName({ kind: "player", slot }, RIVALS, p.competition));
  return (
    <FoldSection
      id="turns-players"
      title={T().players}
      count={UI_TEXT.screenBar.usedOf(String(active), String(TURNS_PLAYER_COUNT))}
      view={p.folds}
      className="turns-players"
    >
      <ul className="contest-entry-list turns-players-list" style={nameWidth(twoLineEm(names))}>
        {PLAYER_PLACES.map(({ id, slot }) => (
          <EntryRow
            key={id}
            id={id}
            name={names[slot] ?? ""}
            checked={p.setup.players[slot] === true}
            onChange={(on) => p.onChange({ ...p.setup, players: replaced(p.setup.players, slot, on) })}
            onOpen={() => p.onEdit(slot)}
          />
        ))}
      </ul>
      <p className="note">{N().pickNote}</p>
    </FoldSection>
  );
}

/** The setup of a game of turns: who jumps, the one hill, and the start button with its reasons it cannot start. */
function TurnsSetupScreen(p: TurnsProps) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const startRef = useRef<HTMLButtonElement>(null);
  const focusPart = p.screen.kind === "turns-setup" ? p.screen.focus : undefined;
  useFocusReturn(headingRef, p.focusOnEntry && focusPart === undefined, p.focusId, p.onFocusReturned);
  // The focus goes to the part named by the screen that opened the setup, unless an editor is returning it to a row.
  const partFocus = useRef(focusPart !== undefined && p.focusId === null);
  useEffect(() => {
    if (!partFocus.current) return;
    partFocus.current = false;
    if (focusPart === undefined) return;
    const part = focusPart === "hill" ? "#turns-hill-select" : ".turns-players .fold-heading-button";
    const target = document.querySelector<HTMLElement>(part);
    guardHeldPress(target);
    target?.focus();
  }, [focusPart]);
  const count = turnsPlayerCount(p.turns);
  const hill = turnsHill(p.turns, p.hills);
  const ready = turnsCanStart(p.turns) && hill !== undefined;
  const needTwo = count < TURNS_MIN_PLAYERS;
  const noHill = hill === undefined;
  const describedBy = [needTwo && "turns-need-two", noHill && "turns-no-hill"].filter(Boolean).join(" ") || undefined;
  const begin = () => {
    if (ready) p.onStart(hill, p.turns);
    else startRef.current?.focus();
  };
  const names = hillNames(p.hills);
  const ids = p.hills.map((one) => one.id);
  return (
    <ScreenFrame
      title={UI_TEXT.menu.multiplayer}
      className="turns-low-screen"
      headingRef={headingRef}
      bottom={{
        // The reasons the game cannot start stand in the bar with the button, in sight without scrolling.
        action: (
          <>
            <p className={needTwo ? "note error turns-problem" : "sr-only"} id="turns-need-two" role="status">
              {needTwo ? N().needTwo : ""}
            </p>
            {noHill && (
              <p className="note error turns-problem" id="turns-no-hill">
                {T().noHill}
              </p>
            )}
            <button
              type="button"
              id="turns-start"
              className="row pixel-button main-action"
              aria-disabled={!ready}
              aria-describedby={describedBy}
              onClick={begin}
              ref={startRef}
            >
              <span>{N().start}</span>
              <span className="row-value">{N().playerCount(count)}</span>
            </button>
          </>
        ),
      }}
    >
      <div className="turns-setup">
        <div className="turns-setup-col">
          <div>
            <h2 className="screen-subtitle">{N().subtitle}</h2>
            <p className="note">{N().note}</p>
          </div>
          <TurnsPlayers
            setup={p.turns}
            competition={p.competition}
            folds={p.folds}
            onChange={p.onTurnsChange}
            onEdit={p.onEditPlayer}
          />
        </div>
        <div className="turns-setup-col turns-competition">
          <h2>{T().boardTitle}</h2>
          <label className="row row-select turns-hill-row">
            <span className="row-select-label">{UI_TEXT.hills.columnHill}</span>
            <span className="row-value">{hill === undefined ? "" : UI_TEXT.hillLabel(hill.name, hill.kPointM)}</span>
            <ChoiceSelect
              id="turns-hill-select"
              className="pixel-select row-select-native"
              label={UI_TEXT.hills.columnHill}
              choices={ids}
              names={names}
              value={hill?.id ?? ""}
              onChange={(id) => p.onTurnsChange({ ...p.turns, hillId: id })}
            />
          </label>
          <div className="row turns-plain-row">
            <span className="row-select-label">{N().rounds}</span>
            <span className="row-value">{ROUND_COUNT}</span>
          </div>
          <div className="row turns-plain-row">
            <span className="row-select-label">{T().cpus}</span>
            <span className="row-value">{N().noRivals}</span>
          </div>
          <button type="button" className="row pixel-button turns-back" onClick={p.onBack}>
            {UI_TEXT.back}
          </button>
        </div>
      </div>
    </ScreenFrame>
  );
}

/** The name of a competitor of the run. */
function nameOf(run: CompetitionRun, competitor: number): string {
  const state = competitionOf(run);
  return competitorName(state.competitors[competitor], rivalsOf(state), chosenOf(run.settings));
}

/** One fact of the hand over screen: its label and its value. */
function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="turns-fact">
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

/** What a jumper needs before the next jump: the leader, the leader's points, what is missing and the first jump. */
function TurnFacts({ run, competitor, halfMetres }: { run: CompetitionRun; competitor: number; halfMetres: boolean }) {
  const state = competitionOf(run);
  const rows = standings(state);
  const leaderPlace = rows[0]?.place;
  const leaders = leaderPlace === undefined ? [] : rows.filter((row) => row.place === leaderPlace);
  const leaderTotal = rows[0]?.totalPoints ?? null;
  const hud = contestJumpHud(state, competitor, run.hill.kPointM);
  const first = state.round > 1 ? (state.scores[0]?.[competitor] ?? null) : null;
  return (
    <dl className="turns-facts">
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
            first.distanceM > 0 ? T().distance(formatExactDistance(first.distanceM, halfMetres)) : T().disqualifiedShort
          }
        />
      )}
    </dl>
  );
}

/** The hand over before a jump: who jumps now, who leads, and the way to jump or see the table. */
function TurnsTurn(p: TurnsProps & { run: CompetitionRun }) {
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
      title={UI_TEXT.menu.multiplayer}
      className="turns-low-screen"
      bottom={{ name: touch ? N().handOverPhone : N().handOverSeat, value: name }}
    >
      <div className="turns-turn">
        <h2 className="turns-turn-hill">{UI_TEXT.hillLabel(run.hill.name, run.hill.kPointM)}</h2>
        <p className="note turns-turn-round">
          {`${T().round(state.round)}${UI_TEXT.punctuation.list}${N().jumpOf(state.position + 1, state.order.length)}`}
        </p>
        <p className="note turns-now">{N().nowJumps}</p>
        <h2 className="turns-current" id="turns-current-jumper" style={nameWidth(longestWordEm([name]))}>
          {name}
        </h2>
        <TurnFacts run={run} competitor={jumper} halfMetres={p.halfMetres} />
        <div className="screen-actions turns-turn-actions">
          <button
            type="button"
            id="turns-jump"
            className="row pixel-button main-action"
            ref={primaryRef}
            aria-describedby="turns-current-jumper"
            onClick={p.onJump}
          >
            {N().jump}
          </button>
          <button type="button" id="turns-table" className="row pixel-button" onClick={p.onOpenTable}>
            {N().table}
          </button>
          <button type="button" id="turns-leave" className="row pixel-button" onClick={() => p.onLeave("turns-leave")}>
            {T().leaveJump}
          </button>
        </div>
      </div>
    </ScreenFrame>
  );
}

/** The board between the jumps of a game of turns: after the first round, or opened from the table row. */
function TurnsBoard(p: TurnsProps & { run: CompetitionRun }) {
  const { run } = p;
  const between = roundJustEnded(run);
  return (
    <CompetitionScreen
      run={run}
      record={p.records[run.hill.id]}
      onNext={between ? p.onNextRound : p.onCloseTable}
      onAgain={() => undefined}
      onStandings={() => undefined}
      onMenu={() => undefined}
      onLeave={() => p.onLeave("contest-leave")}
      focusOnEntry={p.focusOnEntry}
      halfMetres={p.halfMetres}
      focusId={p.focusId}
      onFocusReturned={p.onFocusReturned}
    />
  );
}

/** The rows of the final table of a game of turns, in the classification order and without any row marked as own. */
function ResultTable({
  run,
  rows,
  halfMetres,
}: {
  run: CompetitionRun;
  rows: readonly StandingRow[];
  halfMetres: boolean;
}) {
  return (
    <table role="table" className="contest-table turns-result-table rounds-2" aria-label={N().finalNote}>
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
        {rows.map((row) => (
          <tr role="row" key={row.competitor} className="contest-row">
            <td role="cell" className="contest-place">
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
              exact
            />
            <JumpCell
              score={row.scores[1] ?? null}
              rule={run.pointsRule}
              halfMetres={halfMetres}
              roundClass="contest-jump-2"
              exact
            />
            <TotalCell points={row.totalPoints} rule={run.pointsRule} />
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** The end of a game of turns: every winner, the table of both jumps, and the ways to play again or change it. */
function TurnsResult(p: TurnsProps & { run: CompetitionRun }) {
  const { run } = p;
  const result = turnsResult(competitionOf(run));
  const winnerRef = useRef<HTMLHeadingElement>(null);
  useFocusReturn(winnerRef, p.focusOnEntry, p.focusId, p.onFocusReturned);
  const { onResultDrawn } = p;
  useEffect(() => onResultDrawn(keptOf(run, "board")), [run, onResultDrawn]);
  const winnerNames = result.longest === null ? [] : result.winners.map((row) => nameOf(run, row.competitor));
  const winner = winnerNames.length > 0 ? winnerNames.join(UI_TEXT.punctuation.list) : N().noJumps;
  // Shared winners have a comma after each name but the last.
  const comma = winnerNames.length > 1 ? 0.75 : 0;
  const winnerEm = longestWordEm(winnerNames.length > 0 ? winnerNames : [winner]) + comma;
  const longest = result.longest;
  const longestValue =
    longest === null
      ? N().noJumps
      : `${T().distance(formatExactDistance(longest.distanceM, p.halfMetres))}${UI_TEXT.punctuation.list}${nameOf(run, longest.competitor)}`;
  return (
    <ScreenFrame title={UI_TEXT.menu.multiplayer} bottom={{ name: N().longest, value: longestValue }}>
      <div className="turns-result">
        <h2 className="turns-result-hill">{UI_TEXT.hillLabel(run.hill.name, run.hill.kPointM)}</h2>
        <p className="note turns-result-note">{N().finalNote}</p>
        <p className="turns-winner-label" id="turns-winner-label">
          {UI_TEXT.screenBar.winner}
        </p>
        <h2
          className="turns-winner"
          ref={winnerRef}
          tabIndex={-1}
          aria-describedby="turns-winner-label"
          style={nameWidth(winnerEm)}
        >
          {winner}
        </h2>
        <ResultTable run={run} rows={result.rows} halfMetres={p.halfMetres} />
        <div className="screen-actions turns-result-actions">
          <button type="button" id="turns-rematch" className="row pixel-button main-action" onClick={p.onAgain}>
            {N().rematch}
          </button>
          <button type="button" id="turns-change-players" className="row pixel-button" onClick={p.onChangePlayers}>
            {N().changePlayers}
          </button>
          <button type="button" id="turns-change-hill" className="row pixel-button" onClick={p.onChangeHill}>
            {UI_TEXT.jumpScreen.changeHill}
          </button>
          <button type="button" id="turns-menu" className="row pixel-button" onClick={p.onMenu}>
            {UI_TEXT.jumpScreen.exit}
          </button>
        </div>
      </div>
    </ScreenFrame>
  );
}

/** The screens of turns on one device: the setup, then the game's hand over, board or result. */
export function TurnsApp(p: TurnsProps) {
  if (p.screen.kind === "turns-setup") return <TurnsSetupScreen {...p} />;
  if (p.run === null) return null;
  const stage = turnsStageOf(p.run);
  if (stage === "result") return <TurnsResult {...p} run={p.run} />;
  if (stage === "board" || p.tableOpen) return <TurnsBoard {...p} run={p.run} />;
  return <TurnsTurn {...p} run={p.run} />;
}
