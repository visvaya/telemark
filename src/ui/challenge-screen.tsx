import { useEffect, useEffectEvent, useId, useRef, useState, type Ref, type RefObject } from "react";
import type { OpenAttempt } from "../challenge/attempt";
import type { ClientError } from "../challenge/challenge-client";
import { dayAt } from "../challenge/challenge-day";
import { CHALLENGE } from "../challenge/challenge-rules";
import { isNameAllowed } from "../challenge/name-check";
import type { DayTable } from "../challenge/protocol";
import type { Sending } from "../challenge/sending";
import { OWN_HILLS, type HillChoice } from "../game/hill-choice";
import { cleanTeamName } from "../game/team-competition";
import { UI_TEXT } from "../text/ui-text";
import { DayNav, dayHeading } from "./challenge-calendar";
import type { ChallengeReplay } from "./challenge-replay";
import { ChallengeTable, resultText } from "./challenge-table";
import { NameEntry } from "./name-entry";
import { UpdateNotice } from "./offline-notice";
import { typeset } from "./typeset";
import { useDayTable, type Challenge, type StartFailure } from "./use-challenge";
import { useConfirm } from "./use-confirm";
import { ScreenFrame } from "./screen-frame";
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
  const quiet = !missing && !dayEnded;
  return (
    <div className={quiet ? "challenge-quiet" : "menu"}>
      <div role="status">
        {dayEnded && <p className="note">{T().errors.dayOver}</p>}
        {!pending && error !== null && <p className="note error">{failureText(error)}</p>}
        {pending && (missing || !chosen) && <p className={missing ? "note" : "sr-only"}>{T().loading}</p>}
        {!pending && choice.say && table !== null && <p className="sr-only">{dayHeading(table, today)}</p>}
      </div>
      {error !== null && (
        <button
          type="button"
          className="row pixel-button"
          aria-disabled={pending}
          onClick={() => !pending && onRetry()}
        >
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
  const renameRef = useRef<HTMLButtonElement>(null);
  const rescueFocus = useFocusRescue();
  const onScreen = useOnScreen();
  const typed = challenge.name ?? challenge.saved?.name ?? "";
  // A kept jump that brings the typed name takes the button away, pressed or not.
  useEffect(() => {
    if (document.activeElement === renameRef.current) {
      rescueFocus(() => renamedRef.current ?? problemRef.current ?? nameRef.current);
    }
  });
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
    if (error === "dayOver" || error === "notFound") props.keepFocus();
    else if (error === "noAttempts") rescueFocus(() => noneLeftRef.current);
    else rescueFocus(() => tooOldRef.current ?? problemRef.current);
    // The table as it is now says each of these.
    if (error === "dayOver" || error === "notFound" || error === "noAttempts") props.reload();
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
        <NameEntry
          ref={nameRef}
          label={T().name}
          value={typed}
          aria-invalid={nameProblem}
          aria-describedby={nameProblem ? "challenge-problem" : undefined}
          onType={(text) => {
            if (nameProblem) setProblem(null);
            setRenamed(false);
            challenge.setName(text);
          }}
        />
      )}
      {/* It stays while it asks: a kept jump that goes first can bring the same name. */}
      {(isNew || asking === "name") && (
        <button
          type="button"
          className="row pixel-button"
          aria-disabled={waits}
          ref={renameRef}
          onClick={() => void rename()}
        >
          {asking === "name" ? T().asking : T().changeName}
        </button>
      )}
      {table.attemptsLeft > 0 ? (
        <button
          type="button"
          className={props.primary ? "row pixel-button main-action" : "row pixel-button"}
          aria-disabled={waits}
          onClick={() => void press()}
        >
          {asking === "start" ? T().asking : T().jump}
        </button>
      ) : (
        <p className="note" tabIndex={-1} ref={noneLeftRef}>
          {T().noAttempts}
        </p>
      )}
      <StartStatus
        renamed={renamed && own !== undefined}
        problem={problem}
        renamedRef={renamedRef}
        problemRef={problemRef}
      />
    </div>
  );
}

/** What became of the name changed in the table, or of the start refused. */
function StartStatus({
  renamed,
  problem,
  renamedRef,
  problemRef,
}: {
  renamed: boolean;
  problem: StartFailure | "nameMissing" | null;
  renamedRef: RefObject<HTMLParagraphElement | null>;
  problemRef: RefObject<HTMLParagraphElement | null>;
}) {
  return (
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
  );
}

type DayProps = Pick<Props, "challenge" | "offline" | "onJump"> & {
  table: DayTable;
  reload: () => void;
  /** Keeps the focus on the screen when the control that has it is about to go. */
  keepFocus: () => void;
  /** Whether the jump is the screen's main action. */
  primary: boolean;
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
      {table.day === today ? (
        <>
          <p className="note">{T().nextHill(nextAt)}</p>
          <StartForm {...props} />
        </>
      ) : (
        <p className="note">{T().dayPast}</p>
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

type ShownResult = Parameters<typeof resultText>[0];

/** The jump as the server computed it, or as this device did until then. */
function ownResult({ last, sending: news }: Challenge, sending: Sending, day: string): ShownResult | null {
  if (sending.at === "sent") return sending.result;
  return last?.day === day && news.at !== "dropped" ? last.result : null;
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
  const { saved } = challenge;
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
  const own = ownResult(challenge, sending, day);
  const lapsed = challenge.lapsed && challenge.day === null;
  const outcomeRef = useRef<HTMLDivElement>(null);
  const resendRef = useRef<HTMLButtonElement>(null);
  const rescueFocus = useFocusRescue();
  const busy = sending.at === "sending";
  const quiet = own === null && !lapsed && !waiting && sending.at === "idle";
  // The button goes once the server has the jump, whether it was pressed or the network came back.
  useEffect(() => {
    if (busy && document.activeElement === resendRef.current) rescueFocus(() => outcomeRef.current);
  });
  return (
    <div className={quiet ? "challenge-quiet" : "menu"}>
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
        {lapsed && <p className="note">{T().lapsed}</p>}
      </div>
      {/* It stays while it sends, so that the focus stays with it. */}
      {(waiting || (followed && busy)) && (
        <button
          type="button"
          className="row pixel-button"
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
          className="row pixel-button"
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

/** Today and the first day to look at, as the server last named them, and whether the day ended meanwhile. */
function useCalendar({ day: selected, serverToday, setServerToday }: Challenge, loaded: DayTable | null) {
  const [today, setToday] = useState(() => serverToday ?? dayAt(Date.now()));
  // Until the server has named it there is no way back to offer.
  const [firstDay, setFirstDay] = useState(selected ?? today);
  if (loaded !== null && loaded.firstDay !== firstDay) setFirstDay(loaded.firstDay);
  const [opened, setOpened] = useState<string | null>(null);
  const current = selected === null ? (loaded?.day ?? null) : null;
  if (current !== null && current !== today) setToday(current);
  useEffect(() => {
    if (current !== null) setServerToday(current);
  }, [current, setServerToday]);
  if (current !== null && opened === null) setOpened(current);
  // A look at a past day comes after the end of a day has been read: it is not said again on the way back.
  if (selected !== null && opened !== null && opened !== today) setOpened(today);
  return { today, firstDay, dayEnded: current !== null && opened !== null && current !== opened };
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
  const { today, firstDay, dayEnded } = useCalendar(challenge, view.chosen ? table : null);
  // A jump still kept on the device goes out as the screen opens.
  const sendKept = useEffectEvent(() => void challenge.resend());
  useEffect(() => {
    sendKept();
  }, []);
  const primary = table?.day === today && table.attemptsLeft > 0 && challenge.asking === null;
  return (
    <ScreenFrame
      title={T().title}
      className="challenge-screen"
      headingRef={headingRef}
      headingDescribedBy={outcomeId}
      bottom={{ name: UI_TEXT.screenBar.newHill, value: UI_TEXT.screenBar.atMidnight }}
    >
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
      {table !== null && (
        <DayPanel {...props} table={table} today={today} reload={view.reload} keepFocus={keepFocus} primary={primary} />
      )}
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
          folded={challenge.folded.table}
          onFold={(folded) => challenge.setFolded((now) => ({ ...now, table: folded }))}
          halfMetres={props.halfMetres}
          onWatch={props.onWatch}
        />
      )}
      <DayNav challenge={challenge} firstDay={firstDay} today={today} shownDay={table?.day} />
      <KeptData challenge={challenge} />
      <div>
        <button
          type="button"
          className={primary ? "row pixel-button" : "row pixel-button main-action"}
          onClick={props.onBack}
        >
          {UI_TEXT.back}
        </button>
      </div>
    </ScreenFrame>
  );
}
