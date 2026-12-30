import { useRef, useState } from "react";
import type { CompetitionSettings } from "../game/competition";
import type { CompetitionRun } from "../game/competition-run";
import { keptOf } from "../game/contest-save";
import { cupPhase, cupStandings, cupTeams, tiedOnPoints, type CupStandingRow, type CupState } from "../game/cup";
import { cupPodium } from "../game/cup-podium";
import type { CountryCode } from "../render/flags";
import { UI_TEXT } from "../text/ui-text";
import { boardSlice } from "./board-rows";
import { chosenOf, competitorCountry, competitorName, rivalsOf, teamCountry, teamName } from "./competition-names";
import { hyphenateName } from "./name-hyphens";
import { competitionTitle } from "./contest-description";
import { ContestFileButton } from "./contest-file-button";
import { PlaceHead, PlayerArrow, SkippedRow } from "./contest-parts";
import { FlagIcon } from "./flag-icon";
import { ScreenFrame } from "./screen-frame";
import { useEntryFocus } from "./use-entry-focus";

const T = () => UI_TEXT.competition;
/** The standings screen's note, which describes the way on. */
const STANDINGS_CAPTION_ID = "cup-caption";
/** The line under the heading of the end screen, which describes the heading when it has the focus. */
const END_SUBTITLE_ID = "cup-end-subtitle";
const END_COUNT_ID = "cup-end-count";

/** Who a row of the standings is: a competitor, or in a team cup a team. */
interface CupWho {
  name: string;
  country: CountryCode | null;
  /** The name says the country, as a team's default name does, so the flag is for the eye alone. */
  flagSaid: boolean;
  /** A player, or a team with one. */
  player: boolean;
}

/** Tells who the `entrant` of a row of the standings is. */
function whoOf(cup: CupState, settings: CompetitionSettings): (entrant: number) => CupWho {
  const { competition, entrants } = cup;
  const teamSettings = settings.team.teams;
  const rivals = rivalsOf(competition);
  if (competition.team !== undefined) {
    const teams = cupTeams(competition);
    return (entrant) => {
      const slot = teams[entrant]?.slot ?? 0;
      const name = teamName(slot, teamSettings);
      const player = teams[entrant]?.members.some((m) => entrants[m]?.kind === "player") ?? false;
      const flagSaid = teamSettings[slot]?.name === undefined;
      return { name, country: teamCountry(slot, teamSettings), flagSaid, player };
    };
  }
  const chosen = chosenOf(settings);
  return (entrant) => {
    const c = entrants[entrant];
    return {
      name: competitorName(c, rivals, chosen),
      country: competitorCountry(c, rivals, chosen),
      flagSaid: false,
      player: c?.kind === "player",
    };
  };
}

/** The name read out where the flag is not: with the country when the name does not say it. */
const spokenName = (who: CupWho): string =>
  who.flagSaid || who.country === null
    ? who.name
    : [who.name, UI_TEXT.flags.countryName[who.country]].join(UI_TEXT.punctuation.list);

/** A name in a table, with its flag. */
function Who({ who }: { who: CupWho }) {
  return (
    <span className="contest-who">
      {who.country !== null && (
        <span className="contest-flag" aria-hidden={who.flagSaid ? true : undefined}>
          <FlagIcon country={who.country} />
        </span>
      )}
      <span className="contest-name-text">{who.name}</span>
    </span>
  );
}

const rowClass = (who: CupWho): string => (who.player ? "contest-row contest-player" : "contest-row");

/** How entrants on the same points were ordered, under standings that have any. */
function TieRule({ rows, teams }: { rows: readonly CupStandingRow[]; teams: boolean }) {
  if (!tiedOnPoints(rows)) return null;
  return <p className="note cup-tie-rule">{teams ? T().teamCupTieRule : T().cupTieRule}</p>;
}

/** The standings table, cut to the best eight, the player's rows and the last place unless shown whole. */
function StandingsTable({
  rows,
  who,
  whole,
  tableName,
  teams,
}: {
  rows: readonly CupStandingRow[];
  who: (entrant: number) => CupWho;
  whole: boolean;
  tableName: string;
  teams: boolean;
}) {
  const slice = boardSlice(rows, (row) => who(row.entrant).player, whole);
  const columns = 5;
  return (
    <table role="table" aria-label={tableName} className="contest-table cup-table">
      <thead role="rowgroup">
        <tr role="row">
          <PlaceHead />
          <th role="columnheader" scope="col" className="contest-name">
            {teams ? T().columns.team : T().columns.jumper}
          </th>
          <th role="columnheader" scope="col" className="cup-wins">
            {T().columns.wins}
          </th>
          <th role="columnheader" scope="col" className="cup-last">
            {T().cupLastPoints}
          </th>
          <th role="columnheader" scope="col" className="contest-total">
            {T().cupPoints}
          </th>
        </tr>
      </thead>
      <tbody role="rowgroup">
        {slice.items.map((item) => {
          if (item.kind === "skipped") {
            return <SkippedRow key={`skipped-${item.after}`} colSpan={columns} />;
          }
          const { row } = item;
          const entry = who(row.entrant);
          return (
            <tr role="row" key={row.entrant} className={rowClass(entry)}>
              <td role="cell" className="contest-place">
                {entry.player && <PlayerArrow />}
                {T().place(row.place)}
              </td>
              <th role="rowheader" scope="row" className="contest-name">
                <Who who={entry} />
                {row.place === 1 && <span className="sr-only">{` ${T().leader}`}</span>}
              </th>
              <td role="cell" className="cup-wins">
                {row.wins}
              </td>
              <td role="cell" className="cup-last">
                {T().cupGained(row.lastPoints)}
              </td>
              <td role="cell" className="contest-total">
                {row.totalPoints}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

interface StandingsProps {
  run: CompetitionRun;
  onNext: () => void;
  /** From the final standings after a cup to its podium. */
  onEnd: () => void;
  /** To the menu with the cup kept, or the cup ended. */
  onLeave: () => void;
  onFinish: () => void;
  focusOnEntry: boolean;
}

/**
 * The cup standings between two competitions, and the final standings after the cup: place, competitor or team,
 * the cup points so far, those of the last competition and the competitions won. The way on starts the next
 * competition, or the podium after the cup; the focus waits on it, so Enter goes through a cup.
 */
export function CupStandingsScreen({ run, onNext, onEnd, onLeave, onFinish, focusOnEntry }: StandingsProps) {
  const primaryRef = useRef<HTMLButtonElement>(null);
  useEntryFocus(primaryRef, focusOnEntry);
  const { cup } = run;
  const [whole, setWhole] = useState(false);
  const rows = cupStandings(cup);
  const who = whoOf(cup, run.settings);
  const teams = cup.competition.team !== undefined;
  const total = cup.schedule.length;
  const over = cupPhase(cup) === "over";
  const tableName = over ? T().classification : teams ? T().teamCupTableName : T().cupTableName;
  const canExpand = boardSlice(rows, (row) => who(row.entrant).player, whole).canExpand;
  // The standings between competitions have a next hill; the final ones have none.
  const nextHill = run.hills[cup.index + 1] ?? run.hill;
  const bottom = over
    ? { name: T().boardTitle, value: UI_TEXT.screenBar.event(cup.index + 1, total) }
    : {
        name: UI_TEXT.screenBar.next,
        value: UI_TEXT.screenBar.nextEvent(UI_TEXT.hillLabel(nextHill.name, nextHill.kPointM), cup.index + 2, total),
      };
  return (
    <ScreenFrame
      className={teams ? "contest-team-screen" : ""}
      header={
        <header className="screen-header">
          <h1 className="screen-title" tabIndex={-1}>
            {competitionTitle(teams, true)}
          </h1>
        </header>
      }
      bottom={bottom}
    >
      <section className="contest-section">
        <div className="contest-heading">
          <h2 className="contest-heading-title">{T().classification}</h2>
          <p className="note" id={STANDINGS_CAPTION_ID}>
            {T().cupAfter(cup.points.length, total)}
          </p>
        </div>
        <StandingsTable rows={rows} who={who} whole={whole} tableName={tableName} teams={teams} />
        <TieRule rows={rows} teams={teams} />
      </section>
      <div className="screen-actions">
        {over ? (
          <>
            <button
              type="button"
              className="row pixel-button main-action"
              onClick={onEnd}
              ref={primaryRef}
              aria-describedby={STANDINGS_CAPTION_ID}
            >
              {T().podium}
            </button>
            {canExpand && (
              <button type="button" className="row pixel-button" aria-expanded={whole} onClick={() => setWhole(!whole)}>
                {whole ? T().less : T().wholeTable}
              </button>
            )}
            <ContestFileButton contest={keptOf(run, "end")} />
            <button type="button" className="row pixel-button" onClick={onFinish}>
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
              aria-describedby={STANDINGS_CAPTION_ID}
            >
              {T().cupNext}
            </button>
            {canExpand && (
              <button type="button" className="row pixel-button" aria-expanded={whole} onClick={() => setWhole(!whole)}>
                {whole ? T().less : T().wholeTable}
              </button>
            )}
            <button type="button" className="row pixel-button" onClick={onLeave}>
              {T().leaveJump}
            </button>
            <ContestFileButton contest={keptOf(run, "standings")} />
          </>
        )}
      </div>
    </ScreenFrame>
  );
}

/** The cup of the winner in whole pixels, its three golds given by the stylesheet: the shaded parts, the light, the bowl. */
function Trophy() {
  return (
    <svg className="cup-trophy" viewBox="0 0 16 16" shapeRendering="crispEdges" aria-hidden="true">
      <path d="M0 1h16v4H0zM1 2v2h1V2zM14 2v2h1V2zM12 0h2v5h-1v2h-1zM7 9h2v3h4v4H3v-4h4z" />
      <path d="M2 0h2v7H3V5H2z" />
      <path d="M4 0h8v9H4zM5 13h6v2H5z" />
    </svg>
  );
}

/** The podium of the cup: its three steps in reading order, laid out 2-1-3 where there is room and as a list below. */
function Podium({ rows, who }: { rows: readonly CupStandingRow[]; who: (entrant: number) => CupWho }) {
  return (
    <ol className="cup-podium" aria-label={T().podium}>
      {cupPodium(rows).map((step) => (
        <li key={step.place} className={`cup-step cup-step-${step.place}`}>
          {step.place === 1 && <Trophy />}
          <ul className="cup-step-names">
            {step.rows.map((row) => {
              const entry = who(row.entrant);
              return (
                <li key={row.entrant} className={entry.player ? "cup-step-who contest-player" : "cup-step-who"}>
                  <span className="sr-only">
                    {T().podiumEntry(step.place, spokenName(entry), row.totalPoints, row.wins)}
                  </span>
                  <span aria-hidden="true" className="cup-step-entry">
                    <span className="cup-step-name contest-who">
                      {entry.player && <PlayerArrow className="contest-arrow cup-step-arrow" />}
                      {hyphenateName(entry.name)}
                    </span>
                    <span className="cup-step-points">{T().cupPointsText(row.totalPoints)}</span>
                    <span className="cup-step-wins">{T().podiumWins(row.wins)}</span>
                  </span>
                </li>
              );
            })}
          </ul>
          <span className="cup-step-block" aria-hidden="true">
            {step.place}
          </span>
        </li>
      ))}
    </ol>
  );
}

interface EndProps {
  run: CompetitionRun;
  onAgain: () => void;
  /** To the whole standings after the cup. */
  onStandings: () => void;
  onMenu: () => void;
  focusOnEntry: boolean;
}

/**
 * The end of a cup: the podium, the same cup again with the same settings and a new draw, its whole standings, a
 * file of it and the menu. A player outside the podium sees their place named in the bar below.
 */
export function CupEndScreen({ run, onAgain, onStandings, onMenu, focusOnEntry }: EndProps) {
  // The focus rests on the results: a button that starts the cup again would give them up on one press of Enter.
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEntryFocus(headingRef, focusOnEntry);
  const { cup } = run;
  const rows = cupStandings(cup);
  const who = whoOf(cup, run.settings);
  const teams = cup.competition.team !== undefined;
  const outside = rows.filter((row) => row.place > 3 && who(row.entrant).player);
  const winners = rows
    .filter((row) => row.place === 1)
    .map((row) => who(row.entrant).name)
    .join(UI_TEXT.punctuation.list);
  const bottom =
    outside.length > 0
      ? {
          name: outside.map((row) => T().placeNamed(row.place)).join(UI_TEXT.punctuation.list),
          value: outside.map((row) => who(row.entrant).name).join(UI_TEXT.punctuation.list),
        }
      : { name: UI_TEXT.screenBar.winner, value: winners === "" ? "-" : winners };
  return (
    <ScreenFrame
      className={teams ? "contest-team-screen" : ""}
      header={
        <header className="screen-header">
          <h1
            className="screen-title"
            tabIndex={-1}
            ref={headingRef}
            aria-describedby={`${END_SUBTITLE_ID} ${END_COUNT_ID}`}
          >
            {competitionTitle(teams, true)}
          </h1>
        </header>
      }
      bottom={bottom}
    >
      <section className="contest-section">
        <div className="contest-heading">
          <h2 className="contest-heading-title" id={END_SUBTITLE_ID}>
            {T().toCupEnd}
          </h2>
          <p className="note" id={END_COUNT_ID}>
            {T().eventCount(cup.schedule.length)}
          </p>
        </div>
        <Podium rows={rows} who={who} />
        <TieRule rows={rows} teams={teams} />
      </section>
      <div className="screen-actions">
        <button type="button" className="row pixel-button main-action" onClick={onAgain}>
          {T().repeat}
        </button>
        <button type="button" className="row pixel-button" onClick={onStandings}>
          {T().wholeStandings}
        </button>
        <ContestFileButton contest={keptOf(run, "end")} />
        <button type="button" className="row pixel-button" onClick={onMenu}>
          {UI_TEXT.jumpScreen.exit}
        </button>
      </div>
    </ScreenFrame>
  );
}
