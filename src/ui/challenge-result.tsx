import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import type { OpenAttempt } from "../challenge/attempt";
import type { ClientError } from "../challenge/challenge-client";
import { dayStartMs, hillOfDay } from "../challenge/challenge-day";
import { CHALLENGE, attemptNumber } from "../challenge/challenge-rules";
import { isNameAllowed } from "../challenge/name-check";
import type { DayTable, TableRow } from "../challenge/protocol";
import { cleanTeamName } from "../game/team-competition";
import { OWN_HILLS, type HillChoice } from "../game/hill-choice";
import { UI_TEXT } from "../text/ui-text";
import { hillOfTable } from "./challenge-calendar";
import { failureText } from "./challenge-text";
import { resultText } from "./challenge-table";
import type { ChallengeReplay } from "./challenge-replay";
import { formatDistance, formatPoints } from "./number-text";
import { lastOn, type Challenge, type StartFailure } from "./use-challenge";
import { useFocusRescue } from "./use-focus-rescue";
import { useOnScreen } from "./use-on-screen";

const T = () => UI_TEXT.challenge;

interface JumpResultLike {
  distanceM: number;
  points: number;
  fell: boolean;
}

interface AttemptRow {
  number: number;
  result: JumpResultLike;
}

const better = (a: JumpResultLike, b: JumpResultLike): boolean =>
  a.points > b.points || (a.points === b.points && a.distanceM > b.distanceM);

const sameJump = (a: JumpResultLike, b: JumpResultLike): boolean =>
  a.distanceM === b.distanceM && a.points === b.points && a.fell === b.fell;

const dayText = (day: string): string =>
  new Intl.DateTimeFormat(UI_TEXT.format.dateLocale, { day: "numeric", month: "long", timeZone: "UTC" }).format(
    dayStartMs(day) ?? 0,
  );

/** The table when it is the day asked for, else none. */
function tableOn(table: DayTable | null, day: string): DayTable | null {
  if (table === null || table.day !== day) return null;
  return table;
}

/** The hill of a day: from its table when that is loaded, else from the day itself. */
function hillOf(day: string, table: DayTable | null): HillChoice | undefined {
  const onDay = tableOn(table, day);
  if (onDay !== null) return hillOfTable(onDay);
  const startMs = dayStartMs(day);
  if (startMs === null) return undefined;
  const id = hillOfDay(startMs).id;
  return OWN_HILLS.find((candidate) => candidate.id === id);
}

/** The attempts of the day shown, the last of them when none were seen on this screen. */
function attemptRowsOf(
  challenge: Challenge,
  day: string,
  attemptsLeft: number,
  last: Challenge["last"],
  includeLast: boolean,
): AttemptRow[] {
  const recorded = challenge.attempts[day] ?? [];
  if (recorded.length > 0) {
    const lastEntry = recorded.at(-1);
    const kept =
      !includeLast && last !== null && lastEntry !== undefined && sameJump(lastEntry.result, last.result)
        ? recorded.slice(0, -1)
        : recorded;
    return kept.map(({ number, result }) => ({ number, result }));
  }
  return !includeLast || last === null
    ? []
    : [{ number: Math.max(1, CHALLENGE.ATTEMPTS_PER_DAY - attemptsLeft), result: last.result }];
}

/** The best jump of the day among its rows, the table's own row, the last jump and the answer. */
function bestResult(
  rows: readonly AttemptRow[],
  own: TableRow | undefined,
  last: Challenge["last"],
  sent: JumpResultLike | null,
): JumpResultLike | null {
  const candidates: JumpResultLike[] = rows.map((row) => row.result);
  if (own !== undefined) candidates.push(own);
  if (last !== null) candidates.push(last.result);
  if (sent !== null) candidates.push(sent);
  return candidates.reduce<JumpResultLike | null>(
    (found, candidate) => (found === null || better(candidate, found) ? candidate : found),
    null,
  );
}

/** The place of the best jump: the table's own when it loaded after the answer, the answer's before it. */
function placeOf(
  best: JumpResultLike | null,
  own: TableRow | undefined,
  sent: (JumpResultLike & { place: number | null }) | null,
  tableLoaded: boolean,
  tableAtMs: number,
  sentAtMs: number,
): number | null {
  if (best === null) return null;
  if (tableLoaded && tableAtMs > sentAtMs) {
    return own !== undefined && sameJump(own, best) ? own.place : null;
  }
  if (sent !== null && sameJump(sent, best)) return sent.place;
  return own !== undefined && sameJump(own, best) ? own.place : null;
}

/** How many attempts are left after the jump, following the number its attempt had when it started. */
function shownLeftOf(
  attemptsLeft: number,
  rows: readonly AttemptRow[],
  last: Challenge["last"],
  sent: JumpResultLike | null,
): number {
  if (last === null || sent !== null) return Math.max(0, attemptsLeft);
  const lastNumber = rows.at(-1)?.number ?? Math.max(1, CHALLENGE.ATTEMPTS_PER_DAY - attemptsLeft);
  return Math.max(0, Math.min(attemptsLeft, CHALLENGE.ATTEMPTS_PER_DAY - lastNumber));
}

/** What the result screen shows, worked out from the table, the last jump and the server's answer. */
function resultModel(
  challenge: Challenge,
  table: DayTable | null,
  day: string,
  halfMetres: boolean,
  tableAtMs: number,
) {
  const onDay = tableOn(table, day);
  const knownHill = hillOf(day, table);
  const own = onDay?.rows.find((row) => row.own);
  const last = lastOn(challenge, day);
  const news = challenge.sending;
  const sent = news.at === "sent" && news.day === day ? news.result : null;
  const sentAtMs = news.at === "sent" && news.day === day ? (news.atMs ?? 0) : 0;
  // A jump the server refused for good is not a result of the day; one still waiting to be sent stays shown.
  const dropped = news.at === "dropped" && news.day === day;
  const keptLast = dropped ? null : last;
  // A table loaded again may know of attempts used elsewhere since the jump was sent: the lower count wins.
  const counts = [sent?.attemptsLeft, onDay?.attemptsLeft].filter((count): count is number => count !== undefined);
  const attemptsLeft = counts.length === 0 ? CHALLENGE.ATTEMPTS_PER_DAY : Math.min(...counts);
  const rows = attemptRowsOf(challenge, day, attemptsLeft, last, !dropped);
  const best = bestResult(rows, own, keptLast, sent);
  const bestAt = rows.findIndex((row) => best !== null && sameJump(row.result, best));
  const place = placeOf(best, own, sent, onDay !== null, tableAtMs, sentAtMs);
  const shownAttemptsLeft = shownLeftOf(attemptsLeft, rows, keptLast, sent);
  const bestNote = keptLast === null ? "" : T().yourJump(resultText(keptLast.result, halfMetres));
  const pointsText = best === null ? "" : T().points(formatPoints(best.points, "centimetre"));
  const copied = [
    T().title,
    knownHill === undefined ? "" : UI_TEXT.hillLabel(knownHill.name, knownHill.kPointM),
    best === null ? "" : UI_TEXT.replays.distance(formatDistance(best.distanceM, halfMetres), best.fell),
    pointsText,
    place === null ? "" : T().resultPlace(place),
  ]
    .filter((part) => part !== "")
    .join(UI_TEXT.punctuation.list);
  return { knownHill, last, attemptsLeft: shownAttemptsLeft, rows, best, bestAt, place, bestNote, pointsText, copied };
}

interface Props {
  challenge: Challenge;
  table: DayTable | null;
  day: string;
  halfMetres: boolean;
  /** The id of the status line that describes the screen's title after a jump. */
  outcomeId: string;
  /** Why the table of the day could not be loaded, so that the same word is not said twice. */
  tableError?: ClientError | null;
  /** When the table shown was loaded, by the device's clock. */
  tableAtMs?: number;
  /** The watchable rows of the table of the day, shown beside the result on a computer. */
  tableSection: ReactNode;
  /** Takes the status line's element, for the screen to move the focus to it after a send. */
  statusRef?: (node: HTMLDivElement | null) => void;
  /** Opens the jump of a new attempt from the result, under the name in the table. */
  onJump: (hill: HillChoice, attempt: OpenAttempt, name: string) => void;
  /** Whether a new attempt can start from the result: the day shown is today. */
  canStart: boolean;
  /** Asks the day's table again, as the day's own screen does when a start is refused for the table being stale. */
  onReloadTable: () => void;
  /** Leaves the result for the day's screen: the name, the calendar and the player's data. */
  onDismiss: () => void;
  onTable: () => void;
  onWatch: (watched: ChallengeReplay) => void;
  onMenu: () => void;
}

/** The button that sends a finished jump to the server again. */
export function ResendButton(p: {
  busy: boolean;
  buttonRef: RefObject<HTMLButtonElement | null>;
  focus: () => void;
  resend: () => Promise<unknown>;
}) {
  return (
    <button
      type="button"
      className="row pixel-button"
      aria-disabled={p.busy}
      ref={p.buttonRef}
      onClick={() => {
        if (p.busy) return;
        // Also for a browser that gives a pressed button no focus.
        p.focus();
        void p.resend();
      }}
    >
      {T().resend}
    </button>
  );
}

/** The button that starts the next jump of the day, with the attempt it will be. */
export function StartAttemptButton(p: {
  primary: boolean;
  starting: boolean;
  disabled: boolean;
  attemptsLeft: number;
  showValue: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={p.primary ? "row pixel-button main-action" : "row pixel-button"}
      aria-disabled={p.disabled}
      onClick={p.onClick}
    >
      <span className="row-main">
        <span className="row-text">{p.starting ? T().asking : T().jump}</span>
      </span>
      {!p.starting && p.showValue && (
        <span className="row-value">{T().attemptOf(attemptNumber(p.attemptsLeft), CHALLENGE.ATTEMPTS_PER_DAY)}</span>
      )}
    </button>
  );
}

/** Copies the result to the clipboard, or says that it could not; the note clears when the next action starts. */
function CopyResult({ text, note, onNote }: { text: string; note: string; onNote: (note: string) => void }) {
  const copy = async () => {
    // Empty first, so that the same word after a second press is said again.
    onNote("");
    try {
      await navigator.clipboard.writeText(text);
      onNote(T().resultCopied);
    } catch {
      onNote(T().copyFailed);
    }
  };
  return (
    <>
      <button type="button" className="row pixel-button" onClick={() => void copy()}>
        {T().copyResult}
      </button>
      <p className="note" role="status">
        {note}
      </p>
    </>
  );
}

/** The line with the points and the place, with what became of a jump still waiting to be sent. */
function ResultStatus(p: {
  outcomeId: string;
  setOutcome: (node: HTMLDivElement | null) => void;
  pointsText: string;
  place: number | null;
  fell: boolean;
  bestNote: string;
  busy: boolean;
  waiting: boolean;
  waitError: string | null;
  startError: string | null;
}) {
  return (
    <div id={p.outcomeId} role="status" className="challenge-result-status" tabIndex={-1} ref={p.setOutcome}>
      {/* The words the challenge has always used for the result, read by a screen reader with the line below. */}
      <span className="sr-only">
        {p.bestNote}
        {p.place === null ? "" : ` ${T().place(p.place)}`}
      </span>
      <p className="challenge-result-line">
        {[p.fell ? UI_TEXT.competition.fell : "", p.pointsText, p.place === null ? "" : T().resultPlace(p.place)]
          .filter((part) => part !== "")
          .join(", ")}
      </p>
      {p.busy && <p className="note">{T().sending}</p>}
      {p.waiting && <p className="note">{T().waiting.kept(CHALLENGE.ATTEMPT_LIFETIME_MS / 60_000)}</p>}
      {p.waitError !== null && <p className="note">{p.waitError}</p>}
      {p.startError !== null && <p className="note error">{p.startError}</p>}
    </div>
  );
}

/** The attempts of the day in the table of the result. */
function AttemptsTable(p: {
  rows: readonly AttemptRow[];
  bestAt: number;
  attemptsLeft: number;
  best: JumpResultLike | null;
  halfMetres: boolean;
}) {
  return (
    <table className="challenge-attempts" aria-label={T().attemptsTitle}>
      <thead>
        <tr>
          <th scope="col">{T().attemptColumn}</th>
          <th scope="col">{UI_TEXT.competition.columns.distance}</th>
          <th scope="col">{UI_TEXT.competition.cupPoints}</th>
        </tr>
      </thead>
      <tbody>
        {p.rows.length === 0 && p.best !== null && (
          <tr>
            <td>{Math.max(1, CHALLENGE.ATTEMPTS_PER_DAY - p.attemptsLeft)}</td>
            <td>
              {p.best.fell
                ? UI_TEXT.competition.fell
                : UI_TEXT.replays.distance(formatDistance(p.best.distanceM, p.halfMetres), false)}
            </td>
            <td>{formatPoints(p.best.points, "centimetre")}</td>
          </tr>
        )}
        {p.rows.map((row, index) => (
          <tr key={row.number}>
            <td>{index === p.bestAt ? T().attemptBest(row.number) : String(row.number)}</td>
            <td>
              {row.result.fell
                ? UI_TEXT.competition.fell
                : UI_TEXT.replays.distance(formatDistance(row.result.distanceM, p.halfMetres), false)}
            </td>
            <td>{formatPoints(row.result.points, "centimetre")}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** The actions under the result. */
function ResultActions(p: {
  copied: string;
  copyNote: string;
  onCopyNote: (note: string) => void;
  canReplay: boolean;
  attemptsLeft: number;
  canStart: boolean;
  starting: boolean;
  onStart: () => void;
  onDay: () => void;
  onTable: () => void;
  onReplay: () => void;
  onMenu: () => void;
}) {
  const offerStart = p.canStart && p.attemptsLeft > 0;
  const act = (run: () => void) => () => {
    p.onCopyNote("");
    run();
  };
  return (
    <div className="challenge-result-actions">
      {offerStart && (
        <StartAttemptButton
          primary
          starting={p.starting}
          disabled={p.starting}
          attemptsLeft={p.attemptsLeft}
          showValue
          onClick={() => {
            if (p.starting) return;
            p.onCopyNote("");
            p.onStart();
          }}
        />
      )}
      <button
        type="button"
        className={offerStart ? "row pixel-button" : "row pixel-button main-action"}
        onClick={act(p.onTable)}
      >
        {T().tableOfDay}
      </button>
      <button type="button" className="row pixel-button" onClick={act(p.onDay)}>
        {T().backToChallenge}
      </button>
      <CopyResult text={p.copied} note={p.copyNote} onNote={p.onCopyNote} />
      <button type="button" className="row pixel-button" aria-disabled={!p.canReplay} onClick={act(p.onReplay)}>
        {T().replay}
      </button>
      <button type="button" className="row pixel-button" onClick={act(p.onMenu)}>
        {UI_TEXT.jumpScreen.exit}
      </button>
    </div>
  );
}

/** Keeps the focus on the status line while a jump is sent again, and when its button went with the send. */
function useSendFocus(
  busy: boolean,
  resendRef: RefObject<HTMLButtonElement | null>,
  outcomeRef: RefObject<HTMLDivElement | null>,
) {
  const rescueFocus = useFocusRescue();
  useEffect(() => {
    if (busy && document.activeElement === resendRef.current) rescueFocus(() => outcomeRef.current);
  });
  const wasBusy = useRef(busy);
  useEffect(() => {
    const done = wasBusy.current && !busy;
    wasBusy.current = busy;
    if (!done || outcomeRef.current === null) return;
    const active = document.activeElement;
    const lost =
      active === null ||
      active === document.body ||
      (active instanceof HTMLElement && active.matches("h1.screen-title"));
    if (lost) outcomeRef.current.focus({ preventScroll: true });
  });
}

/** Starting the next attempt from the result, under the name in the table. */
function useResultStart(p: {
  challenge: Challenge;
  day: string;
  hill: HillChoice | undefined;
  onJump: Props["onJump"];
  onReload: () => void;
  focusIfControlGone: () => void;
}) {
  const onScreen = useOnScreen();
  const [starting, setStarting] = useState(false);
  const [startProblem, setStartProblem] = useState<StartFailure | "nameMissing" | null>(null);
  const startError =
    startProblem === null ? null : startProblem === "nameMissing" ? T().nameMissing : failureText(startProblem);
  const start = async () => {
    if (starting || p.hill === undefined) return;
    const name = cleanTeamName(p.challenge.name ?? p.challenge.saved?.name ?? "");
    if (name === undefined || !isNameAllowed(name)) {
      setStartProblem("nameMissing");
      return;
    }
    setStarting(true);
    setStartProblem(null);
    const answer = await p.challenge.start(p.day, name);
    if (!onScreen.current) return;
    if (answer?.ok === true) {
      p.onJump(p.hill, answer.value, name);
      return;
    }
    if (answer !== null) {
      // The table as it is now says what happened, as on the day's own screen: it is asked for again, and its
      // count of attempts may take the start button away with the focus on it.
      if (answer.error === "dayOver" || answer.error === "notFound" || answer.error === "noAttempts") {
        p.focusIfControlGone();
        p.onReload();
      } else setStartProblem(answer.error);
    }
    setStarting(false);
  };
  return { starting, startError, start };
}

/** The result of the last jump of the day: the best jump large, the attempts and the actions after it. */
export function ChallengeResult({
  challenge,
  table,
  day,
  halfMetres,
  outcomeId,
  tableError = null,
  tableAtMs = 0,
  tableSection,
  statusRef,
  onJump,
  canStart,
  onReloadTable,
  onDismiss,
  onTable,
  onWatch,
  onMenu,
}: Props) {
  const model = resultModel(challenge, table, day, halfMetres, tableAtMs);
  const resendRef = useRef<HTMLButtonElement>(null);
  const ownOutcomeRef = useRef<HTMLDivElement>(null);
  const rescueFocus = useFocusRescue();
  const [copyNote, setCopyNote] = useState("");
  const { starting, startError, start } = useResultStart({
    challenge,
    day,
    hill: model.knownHill,
    onJump,
    onReload: onReloadTable,
    focusIfControlGone: () => rescueFocus(() => ownOutcomeRef.current),
  });
  const busy = challenge.sending.at === "sending";
  const pending = challenge.saved?.pending ?? null;
  const waiting = challenge.sending.at === "waiting" || (pending !== null && challenge.sending.at === "idle");
  const waitError =
    challenge.sending.at === "waiting" && challenge.sending.error !== tableError
      ? T().errors[challenge.sending.error]
      : null;
  const setOutcome = (node: HTMLDivElement | null) => {
    ownOutcomeRef.current = node;
    statusRef?.(node);
  };
  useSendFocus(busy, resendRef, ownOutcomeRef);
  const replay = () => {
    if (model.last === null || model.knownHill === undefined) return;
    const source = challenge.replaySource(model.last);
    if (source !== null) onWatch({ hill: model.knownHill, replay: source });
  };
  return (
    <div className="challenge-result">
      <div className="challenge-result-main">
        <h2 className="screen-subtitle">
          {model.knownHill === undefined ? "" : UI_TEXT.hillLabel(model.knownHill.name, model.knownHill.kPointM)}
        </h2>
        <p className="note">{T().resultNote(dayText(day), model.attemptsLeft)}</p>
        <p className="challenge-best-label">{T().bestJump}</p>
        <p className="challenge-best-distance">
          {model.best === null ? "" : UI_TEXT.replays.distance(formatDistance(model.best.distanceM, halfMetres), false)}
        </p>
        <ResultStatus
          outcomeId={outcomeId}
          setOutcome={setOutcome}
          pointsText={model.pointsText}
          place={model.place}
          fell={model.best?.fell === true}
          bestNote={model.bestNote}
          busy={busy}
          waiting={waiting}
          waitError={waitError}
          startError={startError}
        />
        {(waiting || busy) && (
          <ResendButton
            busy={busy}
            buttonRef={resendRef}
            focus={() => rescueFocus(() => ownOutcomeRef.current)}
            resend={() => {
              setCopyNote("");
              return challenge.resend();
            }}
          />
        )}
        <AttemptsTable
          rows={model.rows}
          bestAt={model.bestAt}
          attemptsLeft={model.attemptsLeft}
          best={model.best}
          halfMetres={halfMetres}
        />
      </div>
      <div className="challenge-result-side">{tableSection}</div>
      <ResultActions
        copied={model.copied}
        copyNote={copyNote}
        onCopyNote={setCopyNote}
        canReplay={model.last !== null && model.knownHill !== undefined}
        attemptsLeft={model.attemptsLeft}
        canStart={canStart}
        starting={starting}
        onStart={() => void start()}
        onDay={onDismiss}
        onTable={onTable}
        onReplay={replay}
        onMenu={onMenu}
      />
    </div>
  );
}
