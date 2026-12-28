import { useRef } from "react";
import type { CompetitionSettings } from "../game/competition";
import type { CompetitionRun } from "../game/competition-run";
import { keptOf } from "../game/contest-save";
import { cupStandings, cupTeams, tiedOnPoints, type CupStandingRow, type CupState } from "../game/cup";
import { cupPodium, cupRest } from "../game/cup-podium";
import type { CountryCode } from "../render/flags";
import { UI_TEXT } from "../text/ui-text";
import { AbandonChoice } from "./abandon-question";
import {
  chosenOf,
  competitorCountry,
  competitorName,
  rivalsOf,
  teamCountry,
  tableShortNames,
  teamName,
} from "./competition-names";
import { ContestFileButton } from "./contest-file-button";
import { CutName, NameInTable } from "./cut-name";
import { FlagIcon } from "./flag-icon";
import { ScreenFrame } from "./screen-frame";
import { useEntryFocus } from "./use-entry-focus";

const T = () => UI_TEXT.competition;
/** The standings table's caption, which describes the way on. */
const STANDINGS_CAPTION_ID = "cup-caption";
/** The line under the heading of the end screen, which describes the heading when it has the focus. */
const END_SUBTITLE_ID = "cup-end-subtitle";
/** From this many entrants places take two digits, and their column is wider. */
const MANY_ENTRANTS = 10;

const tableClass = (count: number): string => (count >= MANY_ENTRANTS ? "contest-table contest-many" : "contest-table");

/** Who a row of the standings is: a competitor, or in a team cup a team. */
interface CupWho {
  name: string;
  /** The name where room is short. */
  shortName: string;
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
      return { name, shortName: name, country: teamCountry(slot, teamSettings), flagSaid, player };
    };
  }
  const chosen = chosenOf(settings);
  const shortNames = tableShortNames(entrants, rivals, chosen);
  return (entrant) => {
    const c = entrants[entrant];
    return {
      name: competitorName(c, rivals, chosen),
      shortName: shortNames[entrant] ?? "",
      country: competitorCountry(c, rivals, chosen),
      flagSaid: false,
      player: c?.kind === "player",
    };
  };
}

const flagOf = (who: CupWho) => who.country !== null && <FlagIcon country={who.country} />;

/** The name read out where the flag is not: with the country when the name does not say it. */
const spokenName = (who: CupWho): string =>
  who.flagSaid || who.country === null
    ? who.name
    : [who.name, UI_TEXT.flags.countryName[who.country]].join(UI_TEXT.punctuation.list);

/** A name in a table, with its flag. */
function Who({ who }: { who: CupWho }) {
  return (
    <NameInTable full={who.name} short={who.shortName}>
      <span aria-hidden={who.flagSaid ? true : undefined}>{flagOf(who)}</span>
    </NameInTable>
  );
}

const rowClass = (who: CupWho): string => (who.player ? "contest-row contest-player" : "contest-row");

/** The column of competitions won, shown only where the screen is wide enough for it. */
function WinsHeader() {
  return (
    <th scope="col" className="contest-total cup-wins">
      {T().columns.wins}
    </th>
  );
}

/**
 * How entrants on the same points were ordered, under standings that have any. `table`: whether the screen shows a
 * table, whose column of wins a narrow screen hides; without one the note does not point to it.
 */
function TieRule({ rows, table, teams }: { rows: readonly CupStandingRow[]; table: boolean; teams: boolean }) {
  if (!tiedOnPoints(rows)) return null;
  return (
    <p className="note cup-tie-rule">
      {teams ? T().teamCupTieRule : T().cupTieRule}
      {table && <span className="cup-tie-narrow"> {T().cupTieNarrow}</span>}
    </p>
  );
}

interface StandingsProps {
  run: CompetitionRun;
  onNext: () => void;
  /** To the menu with the cup kept, or the cup ended. */
  onLeave: () => void;
  onFinish: () => void;
  focusOnEntry: boolean;
}

/**
 * The cup standings between two competitions: place, competitor or team, the cup points so far, those of the last
 * competition and the competitions won. The way on starts the next competition; the focus waits on it, so Enter goes through a cup.
 */
export function CupStandingsScreen({ run, onNext, onLeave, onFinish, focusOnEntry }: StandingsProps) {
  const primaryRef = useRef<HTMLButtonElement>(null);
  useEntryFocus(primaryRef, focusOnEntry);
  const { cup } = run;
  const rows = cupStandings(cup);
  const who = whoOf(cup, run.settings);
  const teams = cup.competition.team !== undefined;
  const total = cup.schedule.length;
  // The standings show only between competitions, so a next hill is always there.
  const nextHill = run.hills[cup.index + 1] ?? run.hill;
  return (
    <ScreenFrame
      title={teams ? T().teamCupTitle : T().cupTitle}
      bottom={{
        name: UI_TEXT.screenBar.next,
        value: UI_TEXT.screenBar.nextEvent(UI_TEXT.hillLabel(nextHill.name, nextHill.kPointM), cup.index + 2, total),
      }}
    >
      <section className="contest-section">
        <table className={tableClass(rows.length)}>
          <caption id={STANDINGS_CAPTION_ID}>{T().cupAfter(cup.points.length, total)}</caption>
          <thead>
            <tr>
              <th scope="col" className="contest-place">
                <span aria-hidden="true">{T().columns.placeShort}</span>
                <span className="sr-only">{T().columns.place}</span>
              </th>
              <th scope="col">{teams ? T().columns.team : T().columns.name}</th>
              <th scope="col" className="contest-total">
                {T().cupPoints}
              </th>
              <th scope="col" className="contest-total">
                {T().cupLastPoints}
              </th>
              <WinsHeader />
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const entry = who(row.entrant);
              return (
                <tr key={row.entrant} className={rowClass(entry)}>
                  <td className="contest-place">{T().place(row.place)}</td>
                  <th scope="row" className="contest-name">
                    <Who who={entry} />
                    {row.place === 1 && <span className="contest-mark">{T().leader}</span>}
                  </th>
                  <td className="contest-total">{row.totalPoints}</td>
                  <td className="contest-total cup-gained">{T().cupGained(row.lastPoints)}</td>
                  <td className="contest-total cup-wins">{row.wins}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <TieRule rows={rows} table teams={teams} />
      </section>
      <div className="menu">
        <button
          type="button"
          className="row pixel-button main-action"
          onClick={onNext}
          ref={primaryRef}
          aria-describedby={STANDINGS_CAPTION_ID}
        >
          {T().cupNext(UI_TEXT.hillLabel(nextHill.name, nextHill.kPointM), cup.index + 2, total)}
        </button>
        <AbandonChoice label={T().abandon} onLeave={onLeave} onEnd={onFinish} />
        <ContestFileButton contest={keptOf(run, "standings")} />
      </div>
    </ScreenFrame>
  );
}

/** The cup drawn in pixels from the gold tokens: a bowl with stepped edges, handles, a stem, a base with a plate. */
function Trophy() {
  return (
    <div className="cup-trophy" aria-hidden="true">
      <span className="cup-trophy-top">
        <span className="cup-trophy-handle" />
        <span className="cup-trophy-bowl" />
        <span className="cup-trophy-handle" />
      </span>
      <span className="cup-trophy-stem" />
      <span className="cup-trophy-base">
        <span className="cup-trophy-plate" />
      </span>
    </div>
  );
}

interface EndProps {
  run: CompetitionRun;
  onAgain: () => void;
  onMenu: () => void;
  focusOnEntry: boolean;
}

/**
 * The end of a cup: the trophy, the podium (laid out 2-1-3, read 1, 2, 3), the rest of the standings with each
 * entrant's wins, and the same cup again with the same settings and a new draw, or the menu.
 */
export function CupEndScreen({ run, onAgain, onMenu, focusOnEntry }: EndProps) {
  // The focus rests on the results: a button that starts the cup again would give them up on one press of Enter.
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEntryFocus(headingRef, focusOnEntry);
  const { cup } = run;
  const rows = cupStandings(cup);
  const rest = cupRest(rows);
  const who = whoOf(cup, run.settings);
  const teams = cup.competition.team !== undefined;
  const winner = rows
    .filter((row) => row.place === 1)
    .map((row) => who(row.entrant).name)
    .join(UI_TEXT.punctuation.list);
  return (
    <ScreenFrame
      header={
        <header className="contest-header">
          <h1 className="screen-title" tabIndex={-1} ref={headingRef} aria-describedby={END_SUBTITLE_ID}>
            {teams ? T().teamCupTitle : T().cupTitle}
          </h1>
          <p className="note" id={END_SUBTITLE_ID}>
            {T().cupEndSubtitle(cup.schedule.length)}
          </p>
        </header>
      }
      bottom={{ name: UI_TEXT.screenBar.winner, value: winner === "" ? "-" : winner }}
    >
      <Trophy />
      <ol className="cup-podium" aria-label={T().podium}>
        {cupPodium(rows).map((step) => (
          <li key={step.place} className={`cup-step cup-step-${step.place}`}>
            <ul className="cup-step-names">
              {step.rows.map((r) => {
                const entry = who(r.entrant);
                return (
                  <li key={r.entrant} className={entry.player ? "cup-step-who contest-player" : "cup-step-who"}>
                    <span className="sr-only">
                      {T().podiumEntry(step.place, spokenName(entry), r.totalPoints, r.wins)}
                    </span>
                    {/* The flag over the name, so the name has the whole width of its step. */}
                    <span aria-hidden="true">
                      {flagOf(entry)}
                      <CutName name={entry.shortName} className="cup-step-name" />
                      <span className="cup-step-points">{T().cupPointsText(r.totalPoints)}</span>
                      <span className="cup-step-points">{T().podiumWins(r.wins)}</span>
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
      {rest.length > 0 && (
        <table className={tableClass(rows.length)}>
          {/* Visible headers, as on the standings: a phone's fixed table takes its column widths from them. */}
          <thead>
            <tr>
              <th scope="col" className="contest-place">
                <span aria-hidden="true">{T().columns.placeShort}</span>
                <span className="sr-only">{T().columns.place}</span>
              </th>
              <th scope="col">{teams ? T().columns.team : T().columns.name}</th>
              <th scope="col" className="contest-total">
                {T().cupPoints}
              </th>
              <WinsHeader />
            </tr>
          </thead>
          <tbody>
            {rest.map((r) => {
              const entry = who(r.entrant);
              return (
                <tr key={r.entrant} className={rowClass(entry)}>
                  <td className="contest-place">{T().place(r.place)}</td>
                  <th scope="row" className="contest-name">
                    <Who who={entry} />
                  </th>
                  <td className="contest-total">{T().cupPointsText(r.totalPoints)}</td>
                  <td className="contest-total cup-wins">{r.wins}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      <TieRule rows={rows} table={rest.length > 0} teams={teams} />
      <div className="menu">
        <button type="button" className="row pixel-button main-action" onClick={onAgain}>
          {T().repeat}
        </button>
        <button type="button" className="row pixel-button" onClick={onMenu}>
          {T().menu}
        </button>
      </div>
    </ScreenFrame>
  );
}
