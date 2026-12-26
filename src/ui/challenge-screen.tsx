import { useEffect, useEffectEvent, useId, useRef, useState, type Ref } from "react";
import type { OpenAttempt } from "../challenge/attempt";
import type { ClientError } from "../challenge/challenge-client";
import { DAY_MS, dayAt, dayStartMs, keptDayStartMs } from "../challenge/challenge-day";
import { CHALLENGE } from "../challenge/challenge-rules";
import { isNameAllowed } from "../challenge/name-check";
import type { DayTable } from "../challenge/protocol";
import type { Sending } from "../challenge/sending";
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
function GameTooOld({ offline, ref }: { offline: OfflineSupportView; ref?: Ref<HTMLParagraphElement> }) {
  const look = useEffectEvent(() => void offline.updates?.checkNow());
  useEffect(() => {
    look();
  }, []);
  return (
    <>
      <p className="note error" tabIndex={-1} ref={ref}>
        {T().errors.otherRevision}
      </p>
      <UpdateNotice state={offline.state} updates={offline.updates} />
    </>
  );
}

/** The heading of a day's panel: the day, today by its name, and the hill. */
function dayHeading({ day, hillId }: DayTable, today: string): string {
  const hill = OWN_HILLS.find((known) => known.id === hillId);
  const name =
    day === today
      ? T().today
      : new Date(dayStartMs(day) ?? 0).toLocaleDateString(UI_TEXT.format.dateLocale, {
          day: "numeric",
          month: "long",
          timeZone: "UTC",
        });
  return hill === undefined ? name : T().dayHeading(name, UI_TEXT.hillLabel(hill.name, hill.kPointM));
}

interface TableStatusProps {
  view: ReturnType<typeof useDayTable>;
  /** The past day looked at; null for today. */
  selected: string | null;
  today: string;
  dayEnded: boolean;
  onRetry: () => void;
}

/**
 * What is said of the table: that it is on its way, why it did not come, with a button that asks again, and which
 * day's has arrived after a change of day. Its status region is there from the start, so that all of it is heard.
 */
function TableStatus({ view, selected, today, dayEnded, onRetry }: TableStatusProps) {
  const { table, chosen, pending, error } = view;
  /** The day chosen, and whether its heading is to be said: not for the day the screen opens on. */
  const [choice, setChoice] = useState({ day: selected, say: false });
  if (choice.day !== selected) setChoice({ day: selected, say: true });
  // Its table is asked for anew, after it has been said.
  else if (choice.say && chosen && pending) setChoice({ day: selected, say: false });
  const missing = table === null || error !== null;
  return (
    <div className={missing ? "menu" : undefined}>
      <div role="status">
        {dayEnded && <p className="note">{T().errors.dayOver}</p>}
        {!pending && error !== null && <p className="note error">{failureText(error)}</p>}
        {pending && (missing || !chosen) && <p className={missing ? "note" : "sr-only"}>{T().loading}</p>}
        {!pending && choice.say && table !== null && <p className="sr-only">{dayHeading(table, today)}</p>}
      </div>
      {error !== null && (
        <button type="button" className="pixel-button" aria-disabled={pending} onClick={() => !pending && onRetry()}>
          {T().retry}
        </button>
      )}
    </div>
  );
}

/** The name in the table with its change, and the button that starts an attempt. */
function StartForm(props: DayProps) {
  const { challenge, table } = props;
  const { asking } = challenge;
  const [problem, setProblem] = useState<StartFailure | "nameMissing" | null>(null);
  const [renamed, setRenamed] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const renamedRef = useRef<HTMLParagraphElement>(null);
  const tooOldRef = useRef<HTMLParagraphElement>(null);
  const noneLeftRef = useRef<HTMLParagraphElement>(null);
  const problemRef = useRef<HTMLParagraphElement>(null);
  const rescueFocus = useFocusRescue();
  const onScreen = useOnScreen();
  const typed = challenge.name ?? challenge.saved?.name ?? "";
  const hill = OWN_HILLS.find((known) => known.id === table.hillId);
  if (hill === undefined || problem === "otherRevision") {
    return <GameTooOld offline={props.offline} ref={tooOldRef} />;
  }
  const nameProblem = problem === "nameMissing" || problem === "badName";
  // Nothing starts while results are being deleted: the server could delete the new attempt with them.
  const waits = asking !== null || challenge.forgetState === "busy";
  const own = table.rows.find((row) => row.own);
  const written = cleanTeamName(typed);
  const isNew = own !== undefined && written !== undefined && written !== own.name;

  const refused = (error: StartFailure) => {
    // The answer can take the button away, and so can the table: the focus goes to what is said instead.
    if (error === "dayOver") props.keepFocus();
    else if (error === "noAttempts") rescueFocus(() => noneLeftRef.current);
    else rescueFocus(() => tooOldRef.current ?? problemRef.current);
    // The table as it is now says both of these.
    if (error === "dayOver" || error === "noAttempts") props.reload();
    else setProblem(error);
  };
  /** The name for the table; without a good one the screen says so and hands over the field. */
  const checkedName = (): string | null => {
    setRenamed(false);
    if (written !== undefined && isNameAllowed(written)) {
      setProblem(null);
      return written;
    }
    setProblem(written === undefined ? "nameMissing" : "badName");
    nameRef.current?.focus();
    return null;
  };
  const rename = async () => {
    const name = waits ? null : checkedName();
    if (name === null) return;
    const error = await challenge.rename(table.day, name);
    if (!onScreen.current) return;
    if (error !== null) {
      refused(error);
      return;
    }
    setRenamed(true);
    // The button goes once the table with the new name is here.
    rescueFocus(() => renamedRef.current);
  };
  const press = async () => {
    const name = waits ? null : checkedName();
    if (name === null) return;
    const answer = await challenge.start(table.day, name);
    // Left while the server was asked: the attempt stays open for the next press.
    if (!onScreen.current) return;
    if (answer?.ok === true) props.onJump(hill, answer.value, name);
    else if (answer !== null) refused(answer.error);
  };
  return (
    <div className="menu">
      {/* Nothing to use them for once the day is full. */}
      {problem !== "dayFull" && <p className="note">{T().attemptsLeft(table.attemptsLeft)}</p>}
      {/* A name is for the next jump or for the one in the table. */}
      {(table.attemptsLeft > 0 || own !== undefined) && (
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
            aria-invalid={nameProblem}
            aria-describedby={nameProblem ? "challenge-problem" : undefined}
            onChange={(e) => {
              if (nameProblem) setProblem(null);
              setRenamed(false);
              challenge.setName(filterTeamName(e.currentTarget.value));
            }}
          />
        </label>
      )}
      {/* It stays while it asks: a kept jump that goes first can bring the same name. */}
      {(isNew || asking === "name") && (
        <button type="button" className="pixel-button" aria-disabled={waits} onClick={() => void rename()}>
          {asking === "name" ? T().asking : T().changeName}
        </button>
      )}
      {table.attemptsLeft > 0 ? (
        <button type="button" className="pixel-button" aria-disabled={waits} onClick={() => void press()}>
          {asking === "start" ? T().asking : T().jump}
        </button>
      ) : (
        <p className="note" tabIndex={-1} ref={noneLeftRef}>
          {T().noAttempts}
        </p>
      )}
      <div role="status">
        {renamed && (
          <p className="note" tabIndex={-1} ref={renamedRef}>
            {T().nameChanged}
          </p>
        )}
        {problem !== null && (
          <p className="note error" id="challenge-problem" tabIndex={-1} ref={problemRef}>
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
function DayPanel(props: DayProps & { today: string }) {
  const { table, today } = props;
  const nextAt = new Date(table.endsAtMs).toLocaleTimeString(UI_TEXT.format.dateLocale, {
    hour: "numeric",
    minute: "2-digit",
  });
  return (
    <section className="hill-section">
      <h2>{dayHeading(table, today)}</h2>
      {table.day === today && (
        <>
          <p className="note">{T().nextHill(nextAt)}</p>
          <StartForm {...props} />
        </>
      )}
    </section>
  );
}

/** Why the server did not take a jump. */
function droppedText(sending: Sending): string {
  if (sending.at !== "dropped") return "";
  const { expired, alreadySent, otherRevision, badName, other } = T().dropped;
  if (sending.error === "badName") return badName;
  if (sending.error === "expired") return expired(CHALLENGE.ATTEMPT_LIFETIME_MS / 60_000);
  if (sending.error === "alreadySent") return alreadySent;
  return sending.error === "otherRevision" ? otherRevision : other;
}

type OutcomeProps = Pick<Props, "challenge" | "halfMetres"> & {
  /** The id of the text, which describes the screen's title after a jump. */
  id: string;
  /** The day shown: a result of another day is not told on it. */
  day: string;
  /** Why the table did not come, said above: the same reason is not said twice. */
  tableError: ClientError | null;
};

/**
 * What became of the last jump: the server's verdict, or why it still waits or was not taken; or that its jumper
 * stayed on the gate too long.
 */
function JumpOutcome({ id, day, tableError, challenge, halfMetres }: OutcomeProps) {
  const { last, saved } = challenge;
  const news = challenge.sending;
  /** The day the jump has been shown waiting on: what becomes of it is then told there too. */
  const [followedOn, setFollowedOn] = useState<string | null>(null);
  const followed = followedOn === day;
  // A result belongs to the day of its jump; a refusal is told with today, whichever that is by now.
  const elsewhere = news.at === "sent" ? news.day !== day : news.at === "dropped" && challenge.day !== null;
  const otherDay = elsewhere && !followed;
  const sending: Sending = otherDay ? { at: "idle" } : news;
  const pending = saved?.pending ?? null;
  const waiting = sending.at === "waiting" || (sending.at === "idle" && pending !== null);
  if (waiting && !followed) setFollowedOn(day);
  const computed = last?.day === day && news.at !== "dropped" ? last.result : null;
  const own = sending.at === "sent" ? sending.result : computed;
  const outcomeRef = useRef<HTMLDivElement>(null);
  const resendRef = useRef<HTMLButtonElement>(null);
  const rescueFocus = useFocusRescue();
  const busy = sending.at === "sending";
  // The button goes once the server has the jump, whether it was pressed or the network came back.
  useEffect(() => {
    if (busy && document.activeElement === resendRef.current) rescueFocus(() => outcomeRef.current);
  });
  return (
    <div className="menu">
      <div id={id} role="status" className="challenge-outcome" tabIndex={-1} ref={outcomeRef}>
        {own !== null && <p className="note">{T().yourJump(resultText(own, halfMetres))}</p>}
        {sending.at === "sent" && sending.result.place !== null && (
          <p className="note">{T().place(sending.result.place)}</p>
        )}
        {busy && <p className="note">{T().sending}</p>}
        {waiting && <p className="note">{T().waiting.kept(CHALLENGE.ATTEMPT_LIFETIME_MS / 60_000)}</p>}
        {sending.at === "waiting" && sending.error !== tableError && (
          <p className="note">{T().errors[sending.error]}</p>
        )}
        {sending.at === "dropped" && <p className="note error">{droppedText(sending)}</p>}
        {/* Told with today, whichever that is by now: the day of the attempt may be over. */}
        {challenge.lapsed && challenge.day === null && <p className="note">{T().lapsed}</p>}
      </div>
      {/* It stays while it sends, so that the focus stays with it. */}
      {(waiting || (followed && busy)) && (
        <button
          type="button"
          className="pixel-button"
          aria-disabled={busy}
          ref={resendRef}
          onClick={() => {
            if (busy) return;
            // Also for a browser that gives a pressed button no focus.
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
function DayNav({ challenge, today, shownDay }: { challenge: Challenge; today: string; shownDay: string | undefined }) {
  const nav = useRef<HTMLElement>(null);
  /** The day shown when a button was pressed; null once the screen has followed the press. */
  const pressedOn = useRef<{ day: string | undefined } | null>(null);
  // The panel above changes its height with the day: the button pressed stays on the screen.
  useEffect(() => {
    if (pressedOn.current === null || pressedOn.current.day === shownDay) return;
    pressedOn.current = null;
    nav.current?.scrollIntoView({ block: "nearest" });
  }, [shownDay]);
  const turn = (day: string | null) => {
    pressedOn.current = { day: shownDay };
    challenge.setDay(day);
  };
  const shownStartMs = dayStartMs(challenge.day ?? today) ?? 0;
  const todayStartMs = dayStartMs(today) ?? 0;
  const previous = dayAt(shownStartMs - DAY_MS);
  const hasPrevious = keptDayStartMs(previous, todayStartMs) !== null;
  const hasNext = challenge.day !== null;
  const next = dayAt(shownStartMs + DAY_MS);
  return (
    <section className="challenge-days" ref={nav}>
      <button
        type="button"
        className="pixel-button small-button"
        aria-disabled={!hasPrevious}
        onClick={() => hasPrevious && turn(previous)}
      >
        {T().previousDay}
      </button>
      <button
        type="button"
        className="pixel-button small-button"
        aria-disabled={!hasNext}
        onClick={() => hasNext && turn(next < today ? next : null)}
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
  // A jump on its way would be stored after its day had been cleared, and so would one of an attempt still asked for.
  const busy = forgetState === "busy" || sending.at === "sending" || challenge.asking !== null;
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
function useCalendar(selected: string | null, loadedDay: string | null) {
  const [today, setToday] = useState(() => dayAt(Date.now()));
  const [opened, setOpened] = useState<string | null>(null);
  const current = selected === null ? loadedDay : null;
  if (current !== null && current !== today) setToday(current);
  if (current !== null && opened === null) setOpened(current);
  // A look at a past day comes after the end of a day has been read: it is not said again on the way back.
  if (selected !== null && opened !== null && opened !== today) setOpened(today);
  return { today, dayEnded: current !== null && opened !== null && current !== opened };
}

/** The daily challenge: the hill of the day, the jump, the table, the past days and what the server keeps. */
export function ChallengeScreen(props: Props) {
  const { challenge } = props;
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEntryFocus(headingRef, props.focusOnEntry);
  const outcomeId = useId();
  const rescueFocus = useFocusRescue();
  const keepFocus = () => rescueFocus(() => headingRef.current);
  const view = useDayTable(challenge.day, challenge.saved?.key ?? null, challenge.revision);
  const { table } = view;
  const { today, dayEnded } = useCalendar(challenge.day, view.chosen ? (table?.day ?? null) : null);
  // A jump still kept on the device goes out as the screen opens.
  const sendKept = useEffectEvent(() => void challenge.resend());
  useEffect(() => {
    sendKept();
  }, []);
  return (
    <main className="screen">
      <h1 className="screen-title" tabIndex={-1} ref={headingRef} aria-describedby={outcomeId}>
        {T().title}
      </h1>
      <hr className="rule" />
      <p className="note">{typeset(T().intro(CHALLENGE.ATTEMPTS_PER_DAY))}</p>
      <TableStatus
        view={view}
        selected={challenge.day}
        today={today}
        dayEnded={dayEnded}
        onRetry={() => {
          // The button goes once the table is here.
          keepFocus();
          view.reload();
        }}
      />
      {table !== null && <DayPanel {...props} table={table} today={today} reload={view.reload} keepFocus={keepFocus} />}
      <JumpOutcome
        id={outcomeId}
        day={table?.day ?? challenge.day ?? today}
        tableError={view.error}
        challenge={challenge}
        halfMetres={props.halfMetres}
      />
      {table !== null && (
        <ChallengeTable
          table={table}
          watchable={view.atMs >= table.replaysFromMs}
          folded={challenge.folded}
          onFold={challenge.setFolded}
          halfMetres={props.halfMetres}
          onWatch={props.onWatch}
        />
      )}
      <DayNav challenge={challenge} today={today} shownDay={table?.day} />
      <KeptData challenge={challenge} />
      <div>
        <button type="button" className="pixel-button" onClick={props.onBack}>
          {UI_TEXT.back}
        </button>
      </div>
    </main>
  );
}
