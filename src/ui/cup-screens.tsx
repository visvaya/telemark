import { useRef } from "react";
import type { Competitor } from "../game/competition";
import type { Rival } from "../game/competition-rivals";
import type { CompetitionRun } from "../game/competition-run";
import { keptOf } from "../game/contest-save";
import { cupStandings, tiedOnPoints, type CupStandingRow } from "../game/cup";
import { cupPodium, cupRest } from "../game/cup-podium";
import { UI_TEXT } from "../text/ui-text";
import { AbandonChoice } from "./abandon-question";
import { competitorCountry, competitorName, competitorShortName, rivalsOf } from "./competition-names";
import { ContestFileButton } from "./contest-file-button";
import { FlagIcon } from "./flag-icon";
import { useEntryFocus } from "./use-entry-focus";

const T = UI_TEXT.competition;
/** The standings table's caption, which describes the way on. */
const STANDINGS_CAPTION_ID = "cup-caption";
/** The line under the heading of the end screen, which describes the heading when it has the focus. */
const END_SUBTITLE_ID = "cup-end-subtitle";
/** From this many entrants places take two digits, and their column is wider. */
const MANY_ENTRANTS = 10;

const tableClass = (count: number): string => (count >= MANY_ENTRANTS ? "contest-table contest-many" : "contest-table");

/** A competitor's name with the flag of a computer jumper. */
function Who({ competitor, rivals }: { competitor: Competitor | undefined; rivals: readonly Rival[] }) {
  return (
    <span className="contest-who" data-ellipsis="">
      {competitor?.kind === "cpu" && <FlagIcon country={competitorCountry(competitor, rivals)} />}
      <span>{competitorName(competitor, rivals)}</span>
    </span>
  );
}

const rowClass = (competitor: Competitor | undefined): string =>
  competitor?.kind === "player" ? "contest-row contest-player" : "contest-row";

/** The column of competitions won, shown only where the screen is wide enough for it. */
function WinsHeader() {
  return (
    <th scope="col" className="contest-total cup-wins">
      {T.columns.wins}
    </th>
  );
}

/**
 * How entrants on the same points were ordered, under standings that have any. `table`: whether the screen shows a
 * table, whose column of wins a narrow screen hides; without one the note does not point to it.
 */
function TieRule({ rows, table }: { rows: readonly CupStandingRow[]; table: boolean }) {
  if (!tiedOnPoints(rows)) return null;
  return (
    <p className="note cup-tie-rule">
      {T.cupTieRule}
      {table && <span className="cup-tie-narrow"> {T.cupTieNarrow}</span>}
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
 * The cup standings between two competitions: place, competitor, the cup points so far, those of the last
 * competition and the competitions won. The way on starts the next competition; the focus waits on it, so Enter goes through a cup.
 */
export function CupStandingsScreen({ run, onNext, onLeave, onFinish, focusOnEntry }: StandingsProps) {
  const primaryRef = useRef<HTMLButtonElement>(null);
  useEntryFocus(primaryRef, focusOnEntry);
  const { cup } = run;
  const rows = cupStandings(cup);
  const rivals = rivalsOf(cup.competition);
  const total = cup.schedule.length;
  // The standings show only between competitions, so a next hill is always there.
  const nextHill = run.hills[cup.index + 1] ?? run.hill;
  return (
    <main className="screen">
      <h1 className="screen-title">{T.cupTitle}</h1>
      <hr className="rule" />
      <section className="contest-section">
        <table className={tableClass(rows.length)}>
          <caption id={STANDINGS_CAPTION_ID}>{T.cupAfter(cup.points.length, total)}</caption>
          <thead>
            <tr>
              <th scope="col" className="contest-place">
                <span aria-hidden="true">{T.columns.placeShort}</span>
                <span className="sr-only">{T.columns.place}</span>
              </th>
              <th scope="col">{T.columns.name}</th>
              <th scope="col" className="contest-total">
                {T.cupPoints}
              </th>
              <th scope="col" className="contest-total">
                {T.cupLastPoints}
              </th>
              <WinsHeader />
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const c = cup.entrants[row.entrant];
              return (
                <tr key={row.entrant} className={rowClass(c)}>
                  <td className="contest-place">{T.place(row.place)}</td>
                  <th scope="row" className="contest-name">
                    <Who competitor={c} rivals={rivals} />
                    {row.place === 1 && <span className="contest-mark">{T.leader}</span>}
                  </th>
                  <td className="contest-total">{row.totalPoints}</td>
                  <td className="contest-total cup-gained">{T.cupGained(row.lastPoints)}</td>
                  <td className="contest-total cup-wins">{row.wins}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <TieRule rows={rows} table />
      </section>
      <div className="menu">
        <button
          type="button"
          className="pixel-button"
          onClick={onNext}
          ref={primaryRef}
          aria-describedby={STANDINGS_CAPTION_ID}
        >
          {T.cupNext(UI_TEXT.hillLabel(nextHill.name, nextHill.kPointM), cup.index + 2, total)}
        </button>
        <AbandonChoice label={T.abandon} onLeave={onLeave} onEnd={onFinish} />
        <ContestFileButton contest={keptOf(run, "standings")} />
      </div>
    </main>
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
  const rivals = rivalsOf(cup.competition);
  return (
    <main className="screen">
      <header className="contest-header">
        <h1 className="screen-title" tabIndex={-1} ref={headingRef} aria-describedby={END_SUBTITLE_ID}>
          {T.cupTitle}
        </h1>
        <p className="note" id={END_SUBTITLE_ID}>
          {T.cupEndSubtitle(cup.schedule.length)}
        </p>
      </header>
      <hr className="rule" />
      <Trophy />
      <ol className="cup-podium" aria-label={T.podium}>
        {cupPodium(rows).map((step) => (
          <li key={step.place} className={`cup-step cup-step-${step.place}`}>
            <ul className="cup-step-names">
              {step.rows.map((r) => {
                const c = cup.entrants[r.entrant];
                return (
                  <li key={r.entrant} className={c?.kind === "player" ? "cup-step-who contest-player" : "cup-step-who"}>
                    <span className="sr-only">
                      {T.podiumEntry(step.place, competitorShortName(c, rivals), r.totalPoints, r.wins)}
                    </span>
                    {/* The flag over the name, so the name has the whole width of its step. */}
                    <span aria-hidden="true">
                      {c?.kind === "cpu" && <FlagIcon country={competitorCountry(c, rivals)} />}
                      <span className="cup-step-name">{competitorShortName(c, rivals)}</span>
                      <span className="cup-step-points">{T.cupPointsText(r.totalPoints)}</span>
                      <span className="cup-step-points">{T.podiumWins(r.wins)}</span>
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
                <span aria-hidden="true">{T.columns.placeShort}</span>
                <span className="sr-only">{T.columns.place}</span>
              </th>
              <th scope="col">{T.columns.name}</th>
              <th scope="col" className="contest-total">
                {T.cupPoints}
              </th>
              <WinsHeader />
            </tr>
          </thead>
          <tbody>
            {rest.map((r) => {
              const c = cup.entrants[r.entrant];
              return (
                <tr key={r.entrant} className={rowClass(c)}>
                  <td className="contest-place">{T.place(r.place)}</td>
                  <th scope="row" className="contest-name">
                    <Who competitor={c} rivals={rivals} />
                  </th>
                  <td className="contest-total">{T.cupPointsText(r.totalPoints)}</td>
                  <td className="contest-total cup-wins">{r.wins}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      <TieRule rows={rows} table={rest.length > 0} />
      <div className="menu">
        <button type="button" className="pixel-button" onClick={onAgain}>
          {T.repeat}
        </button>
        <button type="button" className="pixel-button" onClick={onMenu}>
          {T.menu}
        </button>
      </div>
    </main>
  );
}
