import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { OpenAttempt } from "../challenge/attempt";
import type { ClientError } from "../challenge/challenge-client";
import { DAY_MS, dayAt, dayStartMs, keptDayStartMs } from "../challenge/challenge-day";
import { CHALLENGE } from "../challenge/challenge-rules";
import { isNameAllowed } from "../challenge/name-check";
import type { DayTable } from "../challenge/protocol";
import { OWN_HILLS, type HillChoice } from "../game/hill-choice";
import { cleanTeamName, filterTeamName } from "../game/team-competition";
import { UI_TEXT } from "../text/ui-text";
import type { ChallengeReplay } from "./challenge-replay";
import { ChallengeTable, resultText } from "./challenge-table";
import { UpdateNotice } from "./offline-notice";
import { typeset } from "./typeset";
import { useDayTable, type Challenge, type StartFailure } from "./use-challenge";
import { useConfirm } from "./use-confirm";
import { useEntryFocus } from "./use-entry-focus";
import { useFocusRescue } from "./use-focus-rescue";
import type { OfflineSupportView } from "./use-offline-state";
import { useOnScreen } from "./use-on-screen";

const T = () => UI_TEXT.challenge;

interface Props {
  challenge: Challenge;
  halfMetres: boolean;
  offline: OfflineSupportView;
  /** Opens the jump of a started attempt, under the name it goes into the table with. */
  onJump: (hill: HillChoice, attempt: OpenAttempt, name: string) => void;
  onWatch: (watched: ChallengeReplay) => void;
  onBack: () => void;
  focusOnEntry: boolean;
}

/** What is said of a request that failed. */
function failureText(error: StartFailure): string {
  if (error === "pendingFirst") return T().pendingFirst;
  if (error === "badName") return T().badName;
  const { errors } = T();
  if (error === "offline" || error === "tooMany" || error === "otherRevision") return errors[error];
  return error === "dayFull" || error === "dayOver" ? errors[error] : errors.failed;
}

/** The game is older than the challenge: said, with the newer release looked for and offered as the menu does. */
function GameTooOld({ offline }: { offline: OfflineSupportView }) {
  const look = useEffectEvent(() => void offline.updates?.checkNow());
  useEffect(() => {
    look();
  }, []);
  return (
    <>
      <p className="note error">{T().errors.otherRevision}</p>
      <UpdateNotice state={offline.state} updates={offline.updates} />
    </>
  );
}

/** While the table is on its way, or why it did not come, with a button that asks again. */
function TableMissing({ error, onRetry }: { error: ClientError | null; onRetry: () => void }) {
  return (
    <div className="menu">
      <p className={error === null ? "note" : "note error"} role="status">
        {error === null ? T().loading : failureText(error)}
      </p>
      {error !== null && (
        <button type="button" className="pixel-button" onClick={onRetry}>
          {T().retry}
        </button>
      )}
    </div>
  );
}

/** The name in the table and the button that starts an attempt. */
function StartForm(props: DayProps) {
  const { challenge, table } = props;
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState<StartFailure | "nameMissing" | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const onScreen = useOnScreen();
  const typed = challenge.name ?? challenge.saved?.name ?? "";
  const hill = OWN_HILLS.find((known) => known.id === table.hillId);
  if (hill === undefined || problem === "otherRevision") return <GameTooOld offline={props.offline} />;

  const press = async () => {
    if (asking) return;
    const name = cleanTeamName(typed);
    if (name === undefined || !isNameAllowed(name)) {
      setProblem(name === undefined ? "nameMissing" : "badName");
      nameRef.current?.focus();
      return;
    }
    setAsking(true);
    setProblem(null);
    const answer = await challenge.start(table.day, name);
    // Left while the server was asked: the attempt stays open for the next press.
    if (!onScreen.current) return;
    setAsking(false);
    if (answer.ok) {
      props.onJump(hill, answer.value, name);
    } else {
      // The answer may take the button away.
      props.keepFocus();
      // The table as it is now says both of these.
      if (answer.error === "dayOver" || answer.error === "noAttempts") props.reload();
      else setProblem(answer.error);
    }
  };
  return (
    <div className="menu">
      <label className="challenge-name">
        {T().name}
        <input
          type="text"
          className="contest-name-input"
          // A proper name: the browser neither marks it as misspelt nor changes it.
          spellCheck={false}
          autoCorrect="off"
          autoComplete="off"
          autoCapitalize="words"
          ref={nameRef}
          value={typed}
          aria-describedby={problem === "nameMissing" || problem === "badName" ? "challenge-problem" : undefined}
          onChange={(e) => challenge.setName(filterTeamName(e.currentTarget.value))}
        />
      </label>
      {table.attemptsLeft > 0 ? (
        <button type="button" className="pixel-button" aria-disabled={asking} onClick={() => void press()}>
          {asking ? T().asking : T().jump}
        </button>
      ) : (
        <p className="note">{T().noAttempts}</p>
      )}
      <div role="status">
        {problem !== null && (
          <p className="note error" id="challenge-problem">
            {problem === "nameMissing" ? T().nameMissing : failureText(problem)}
          </p>
        )}
      </div>
    </div>
  );
}

type DayProps = Pick<Props, "challenge" | "offline" | "onJump"> & {
  table: DayTable;
  reload: () => void;
  /** Keeps the focus on the screen when the control that has it is about to go. */
  keepFocus: () => void;
};

/** The hill of the day shown and, today, when the next one comes and what starts an attempt. */
function DayPanel(props: DayProps) {
  const { challenge, table } = props;
  const { dateLocale } = UI_TEXT.format;
  const hill = OWN_HILLS.find((known) => known.id === table.hillId);
  const today = challenge.day === null;
  const date = new Date(dayStartMs(table.day) ?? 0);
  const day = today
    ? T().today
    : date.toLocaleDateString(dateLocale, { day: "numeric", month: "long", timeZone: "UTC" });
  const nextAt = new Date(table.endsAtMs).toLocaleTimeString(dateLocale, { hour: "numeric", minute: "2-digit" });
  return (
    <section className="hill-section">
      <h2>{hill === undefined ? day : T().dayHeading(day, UI_TEXT.hillLabel(hill.name, hill.kPointM))}</h2>
      {today && (
        <>
          <p className="note">{T().nextHill(nextAt)}</p>
          <p className="note">{T().attemptsLeft(table.attemptsLeft)}</p>
          <StartForm {...props} />
        </>
      )}
    </section>
  );
}

/** What became of the last jump: the server's verdict, or why it still waits or was not taken. */
function JumpOutcome({ challenge, halfMetres }: Pick<Props, "challenge" | "halfMetres">) {
  const { sending, last, saved } = challenge;
  const pending = saved?.pending ?? null;
  const waiting = sending.at === "waiting" || (sending.at === "idle" && pending !== null);
  const own = sending.at === "sent" ? sending.result : last;
  const outcomeRef = useRef<HTMLDivElement>(null);
  const rescueFocus = useFocusRescue();
  const dropped = () => {
    if (sending.at !== "dropped") return "";
    const { expired, alreadySent, otherRevision, badName, other } = T().dropped;
    if (sending.error === "badName") return badName;
    if (sending.error === "expired") return expired(CHALLENGE.ATTEMPT_LIFETIME_MS / 60_000);
    if (sending.error === "alreadySent") return alreadySent;
    return sending.error === "otherRevision" ? otherRevision : other;
  };
  return (
    <div className="menu">
      <div role="status" className="challenge-outcome" tabIndex={-1} ref={outcomeRef}>
        {own !== null && sending.at !== "dropped" && <p className="note">{resultText(own, halfMetres)}</p>}
        {sending.at === "sent" && sending.result.place !== null && (
          <p className="note">{T().place(sending.result.place)}</p>
        )}
        {sending.at === "sent" && <p className="note">{T().attemptsLeft(sending.result.attemptsLeft)}</p>}
        {sending.at === "sending" && <p className="note">{T().sending}</p>}
        {waiting && <p className="note">{T().waiting[sending.at === "waiting" ? sending.error : "kept"]}</p>}
        {sending.at === "dropped" && <p className="note error">{dropped()}</p>}
      </div>
      {waiting && (
        <button
          type="button"
          className="pixel-button"
          onClick={() => {
            // The button goes once the server has the jump.
            rescueFocus(() => outcomeRef.current);
            void challenge.resend();
          }}
        >
          {T().resend}
        </button>
      )}
    </div>
  );
}

/** The day before and the day after, as far back as the server keeps them. */
function DayNav({ challenge, today }: { challenge: Challenge; today: string }) {
  const shownStartMs = dayStartMs(challenge.day ?? today) ?? 0;
  const todayStartMs = dayStartMs(today) ?? 0;
  const previous = dayAt(shownStartMs - DAY_MS);
  const hasPrevious = keptDayStartMs(previous, todayStartMs) !== null;
  const hasNext = challenge.day !== null;
  const next = dayAt(shownStartMs + DAY_MS);
  return (
    <section className="challenge-days">
      <button
        type="button"
        className="pixel-button small-button"
        aria-disabled={!hasPrevious}
        onClick={() => hasPrevious && challenge.setDay(previous)}
      >
        {T().previousDay}
      </button>
      <button
        type="button"
        className="pixel-button small-button"
        aria-disabled={!hasNext}
        onClick={() => hasNext && challenge.setDay(next < today ? next : null)}
      >
        {T().nextDay}
      </button>
    </section>
  );
}

/** What the server keeps of a player, and the removal of it. */
function KeptData({ challenge }: { challenge: Challenge }) {
  const { saved, forgetState, sending } = challenge;
  const { confirming, confirmed } = useConfirm();
  const noteRef = useRef<HTMLParagraphElement>(null);
  const rescueFocus = useFocusRescue();
  const kept = saved !== null && (saved.days.length > 0 || saved.pending !== null || saved.name !== "");
  // A jump on its way would be stored after its day had been cleared.
  const busy = forgetState === "busy" || sending.at === "sending";
  const asked = confirming !== null;
  const told = { idle: "", busy: T().forgetting, done: T().forgotten, failed: T().forgetFailed }[forgetState];
  return (
    <div className="menu">
      <p className="note">{typeset(T().keeps(CHALLENGE.RETENTION_DAYS))}</p>
      {kept && (
        <button
          type="button"
          className="pixel-button"
          aria-disabled={busy}
          onClick={() => {
            if (busy || !confirmed("forget")) return;
            // The button goes once nothing is left: the focus goes to the note that says so.
            rescueFocus(() => noteRef.current);
            void challenge.forget();
          }}
        >
          {asked ? T().confirmForget : T().forget}
        </button>
      )}
      <p className="note" role="status" tabIndex={-1} ref={noteRef}>
        {asked ? T().confirmForgetNote : told}
      </p>
    </div>
  );
}

/** Today as the server last named it, and whether the day ended while the screen was open. */
function useCalendar(selected: string | null, table: DayTable | null) {
  const [today, setToday] = useState(() => dayAt(Date.now()));
  const [opened, setOpened] = useState<string | null>(null);
  const current = selected === null ? (table?.day ?? null) : null;
  if (current !== null && current !== today) setToday(current);
  if (current !== null && opened === null) setOpened(current);
  return { today, dayEnded: current !== null && opened !== null && current !== opened };
}

/** The daily challenge: the hill of the day, the jump, the table, the past days and what the server keeps. */
export function ChallengeScreen(props: Props) {
  const { challenge } = props;
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEntryFocus(headingRef, props.focusOnEntry);
  const rescueFocus = useFocusRescue();
  const keepFocus = () => rescueFocus(() => headingRef.current);
  const { answer, atMs, reload } = useDayTable(challenge.day, challenge.saved?.key ?? null, challenge.revision);
  const table = answer?.ok === true ? answer.value : null;
  const { today, dayEnded } = useCalendar(challenge.day, table);
  // A jump still kept on the device goes out as the screen opens.
  const sendKept = useEffectEvent(() => void challenge.resend());
  useEffect(() => {
    sendKept();
  }, []);
  return (
    <main className="screen">
      <h1 className="screen-title" tabIndex={-1} ref={headingRef}>
        {T().title}
      </h1>
      <hr className="rule" />
      <p className="note">{typeset(T().intro(CHALLENGE.ATTEMPTS_PER_DAY))}</p>
      <div role="status">{dayEnded && <p className="note">{T().errors.dayOver}</p>}</div>
      {table === null ? (
        <TableMissing
          error={answer?.ok === false ? answer.error : null}
          onRetry={() => {
            keepFocus();
            reload();
          }}
        />
      ) : (
        <DayPanel {...props} table={table} reload={reload} keepFocus={keepFocus} />
      )}
      <JumpOutcome challenge={challenge} halfMetres={props.halfMetres} />
      {table !== null && (
        <ChallengeTable
          table={table}
          watchable={atMs >= table.replaysFromMs}
          folded={challenge.folded}
          onFold={challenge.setFolded}
          halfMetres={props.halfMetres}
          onWatch={props.onWatch}
        />
      )}
      <DayNav challenge={challenge} today={today} />
      <KeptData challenge={challenge} />
      <div>
        <button type="button" className="pixel-button" onClick={props.onBack}>
          {UI_TEXT.back}
        </button>
      </div>
    </main>
  );
}
