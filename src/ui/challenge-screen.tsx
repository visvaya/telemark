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
import { ChallengeResult } from "./challenge-result";
import type { ChallengeReplay } from "./challenge-replay";
import { ChallengeTable, ChallengeTableRows, resultText } from "./challenge-table";
import { FoldHeading } from "./fold-heading";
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
  onTraining: () => void;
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
    <div className={quiet ? "challenge-quiet" : "challenge-status"}>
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

/** The state and actions of the name in the table and the button that starts an attempt. */
function useStartForm(props: DayProps) {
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
    if (hill === undefined) return;
    if (answer?.ok === true) props.onJump(hill, answer.value, name);
    else if (answer !== null) refused(answer.error);
  };
  return {
    problem,
    setProblem,
    renamed,
    setRenamed,
    nameRef,
    renamedRef,
    tooOldRef,
    noneLeftRef,
    problemRef,
    renameRef,
    asking,
    typed,
    hill,
    nameProblem,
    waits,
    own,
    isNew,
    rename,
    press,
  };
}

/** The name in the table with its change, and the button that starts an attempt. */
function StartForm(props: DayProps) {
  const f = useStartForm(props);
  const { challenge, table } = props;
  if (f.hill === undefined || f.problem === "otherRevision") {
    return <GameTooOld offline={props.offline} ref={f.tooOldRef} />;
  }
  return (
    <div className="challenge-start-actions">
      {/* A name is for the next jump or for the one in the table. */}
      {(table.attemptsLeft > 0 || f.own !== undefined) && (
        <NameEntry
          ref={f.nameRef}
          label={T().name}
          value={f.typed}
          aria-invalid={f.nameProblem}
          aria-describedby={f.nameProblem ? "challenge-problem" : undefined}
          onType={(text) => {
            if (f.nameProblem) f.setProblem(null);
            f.setRenamed(false);
            challenge.setName(text);
          }}
        />
      )}
      {/* It stays while it asks: a kept jump that goes first can bring the same name. */}
      {(f.isNew || f.asking === "name") && (
        <button
          type="button"
          className="row pixel-button"
          aria-disabled={f.waits}
          ref={f.renameRef}
          onClick={() => void f.rename()}
        >
          {f.asking === "name" ? T().asking : T().changeName}
        </button>
      )}
      {table.attemptsLeft > 0 ? (
        <button
          type="button"
          className={props.primary ? "row pixel-button main-action" : "row pixel-button"}
          aria-disabled={f.waits}
          onClick={() => void f.press()}
        >
          <span className="row-main">
            <span className="row-text">{f.asking === "start" ? T().asking : T().jump}</span>
          </span>
          {f.asking !== "start" && f.problem !== "dayFull" && (
            <span className="row-value">{T().attemptOf(table.attemptsLeft, CHALLENGE.ATTEMPTS_PER_DAY)}</span>
          )}
        </button>
      ) : (
        <p className="note" tabIndex={-1} ref={f.noneLeftRef}>
          {T().noAttempts}
        </p>
      )}
      <StartStatus
        renamed={f.renamed && f.own !== undefined}
        problem={f.problem}
        renamedRef={f.renamedRef}
        problemRef={f.problemRef}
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

type DayProps = Pick<Props, "challenge" | "offline" | "onJump" | "halfMetres" | "onWatch"> & {
  table: DayTable;
  reload: () => void;
  /** Keeps the focus on the screen when the control that has it is about to go. */
  keepFocus: () => void;
  /** Whether the jump is the screen's main action. */
  primary: boolean;
};

/** Why the server did not take a jump. */
function droppedText(sending: Sending): string {
  if (sending.at !== "dropped") return "";
  const { expired, alreadySent, otherRevision, badName, other } = T().dropped;
  if (sending.error === "badName") return badName;
  if (sending.error === "expired") return expired(CHALLENGE.ATTEMPT_LIFETIME_MS / 60_000);
  if (sending.error === "alreadySent") return alreadySent;
  return sending.error === "otherRevision" ? otherRevision : other;
}

interface OutcomeProps {
  id: string;
  challenge: Challenge;
  day: string;
  tableError: ClientError | null;
  halfMetres: boolean;
}

/**
 * What became of a jump still on its way or refused, on the screen that starts another: its wait, the way to send
 * it again and why it was not taken. A jump the server has kept is told on the result screen.
 */
function JumpOutcome({ id, challenge, day, tableError, halfMetres }: OutcomeProps) {
  const { saved } = challenge;
  const news = challenge.sending;
  const [followedOn, setFollowedOn] = useState<string | null>(null);
  const followed = followedOn === day;
  const elsewhere = news.at === "dropped" && challenge.day !== null;
  const sending: Sending = elsewhere ? { at: "idle" } : news;
  const sent =
    news.at === "sent" && (challenge.last === null ? news.day === day : news.day !== day && followed)
      ? news.result
      : null;
  const pending = saved?.pending ?? null;
  const waiting = sending.at === "waiting" || (sending.at === "idle" && pending !== null);
  if (waiting && !followed) setFollowedOn(day);
  const lapsed = challenge.lapsed && challenge.day === null;
  const outcomeRef = useRef<HTMLDivElement>(null);
  const resendRef = useRef<HTMLButtonElement>(null);
  const rescueFocus = useFocusRescue();
  const busy = sending.at === "sending";
  const quiet = !lapsed && !waiting && sending.at === "idle" && sent === null;
  // The button goes once the server has the jump, whether it was pressed or the network came back.
  useEffect(() => {
    if (busy && document.activeElement === resendRef.current) rescueFocus(() => outcomeRef.current);
  });
  return (
    <div className={quiet ? "challenge-quiet" : "challenge-status"}>
      <div id={id} role="status" className="challenge-outcome" tabIndex={-1} ref={outcomeRef}>
        {sent !== null && <p className="note">{T().yourJump(resultText(sent, halfMetres))}</p>}
        {sent !== null && sent.place !== null && <p className="note">{T().place(sent.place)}</p>}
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
  const folded = challenge.folded.data;
  return (
    <section className="challenge-section">
      <FoldHeading
        open={!folded}
        onToggle={() => challenge.setFolded((now) => ({ ...now, data: !folded }))}
        count={undefined}
      >
        {T().keptData}
      </FoldHeading>
      {!folded && (
        <div className="challenge-data-body">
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
      )}
    </section>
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

/** What the screen says when the game cannot reach the server at all: it says so and offers the rest of the game. */
function OfflineContent(props: { onRetry: () => void; onTraining: () => void; onBack: () => void; pending: boolean }) {
  return (
    <div className="challenge-offline">
      <h2 className="screen-subtitle">{T().offlineTitle}</h2>
      <p className="note">{T().offlineNote}</p>
      <div className="challenge-actions">
        <button
          type="button"
          className="row pixel-button main-action"
          aria-disabled={props.pending}
          onClick={() => !props.pending && props.onRetry()}
        >
          {T().retry}
        </button>
        <button type="button" className="row pixel-button" onClick={props.onTraining}>
          {UI_TEXT.menu.training}
        </button>
        <button type="button" className="row pixel-button" onClick={props.onBack}>
          {UI_TEXT.back}
        </button>
      </div>
      <div role="status">{props.pending && <p className="note">{T().loading}</p>}</div>
    </div>
  );
}

/** The whole table of the day, with the player's own place and the whole list on request. */
function ChallengeTableScreen(props: {
  challenge: Challenge;
  table: DayTable;
  watchable: boolean;
  halfMetres: boolean;
  onWatch: (watched: ChallengeReplay) => void;
  onBack: () => void;
  headingRef: RefObject<HTMLHeadingElement | null>;
}) {
  const { table } = props;
  const [whole, setWhole] = useState(false);
  const ownRef = useRef<HTMLTableRowElement | null>(null);
  const hill = OWN_HILLS.find((known) => known.id === table.hillId);
  const watchable = props.watchable;
  return (
    <ScreenFrame
      title={T().title}
      headingRef={props.headingRef}
      bottom={{ name: UI_TEXT.screenBar.newHill, value: UI_TEXT.screenBar.atMidnight }}
    >
      <div className="challenge-table-screen">
        <h2 className="screen-subtitle challenge-result-hill">
          {hill === undefined ? "" : UI_TEXT.hillLabel(hill.name, hill.kPointM)}
        </h2>
        <p className="note">{T().tableCount(table.playerCount)}</p>
        <div className="challenge-table-wrap">
          <ChallengeTableRows
            table={table}
            watchable={watchable}
            halfMetres={props.halfMetres}
            onWatch={props.onWatch}
            whole={whole}
            ownRowRef={ownRef}
          />
        </div>
        <div className="challenge-actions">
          <button
            type="button"
            className="row pixel-button main-action"
            onClick={() => ownRef.current?.scrollIntoView({ block: "center" })}
          >
            {T().myPlace}
          </button>
          <button
            type="button"
            className="row pixel-button"
            onClick={() => props.headingRef.current?.scrollIntoView({ block: "start" })}
          >
            {T().fromTop}
          </button>
          <button type="button" className="row pixel-button" aria-expanded={whole} onClick={() => setWhole(!whole)}>
            {whole ? UI_TEXT.competition.less : UI_TEXT.competition.wholeTable}
          </button>
          <button type="button" className="row pixel-button" onClick={props.onBack}>
            {UI_TEXT.back}
          </button>
        </div>
      </div>
    </ScreenFrame>
  );
}

/** The day whose result the player has left for the table, cleared again when another day is chosen. */
function useDismissedResult(selectionKey: string) {
  const [dismissedOn, setDismissedOn] = useState<string | null>(null);
  const [seenSelection, setSeenSelection] = useState(selectionKey);
  if (seenSelection !== selectionKey) {
    setSeenSelection(selectionKey);
    setDismissedOn(null);
  }
  return { dismissed: dismissedOn === selectionKey, dismiss: () => setDismissedOn(selectionKey) };
}

/** Moves the focus to the result status when it appears without a control under the player's hands. */
function useResultFocus(
  resultView: boolean,
  statusRef: RefObject<HTMLDivElement | null>,
  headingRef: RefObject<HTMLHeadingElement | null>,
) {
  const wasResult = useRef(resultView);
  useEffect(() => {
    if (
      resultView &&
      !wasResult.current &&
      (document.activeElement === null || document.activeElement === document.body)
    ) {
      (statusRef.current ?? headingRef.current)?.focus({ preventScroll: true });
    }
    wasResult.current = resultView;
  }, [resultView, statusRef, headingRef]);
}

/** The last jump when it is of the day shown. */
function lastOfDay(challenge: Challenge, day: string): Challenge["last"] {
  const last = challenge.last;
  return last?.day === day ? last : null;
}

/** What the day screen shows, computed from the table and the jump state. */
function dayModel(challenge: Challenge, view: ReturnType<typeof useDayTable>, today: string) {
  const table = view.table;
  const day = table?.day ?? challenge.day ?? today;
  const last = lastOfDay(challenge, day);
  const hasResult = last !== null && challenge.sending.at !== "dropped";
  const primary = table?.day === today && table.attemptsLeft > 0 && challenge.asking === null;
  const pending = challenge.saved?.pending;
  const hasOwnJump =
    (pending !== undefined && pending !== null) ||
    challenge.sending.at === "waiting" ||
    challenge.sending.at === "sending";
  const offline = table === null && view.error === "offline" && !hasOwnJump;
  return { table, day, last, hasResult, primary, offline };
}

/** The table of the day, folding from its heading, with the rows it can show. */
function DayTableFold(p: {
  table: DayTable;
  watchable: boolean;
  challenge: Challenge;
  halfMetres: boolean;
  onWatch: (watched: ChallengeReplay) => void;
}) {
  return (
    <ChallengeTable
      table={p.table}
      watchable={p.watchable}
      folded={p.challenge.folded.table}
      onFold={(folded) => p.challenge.setFolded((now) => ({ ...now, table: folded }))}
      halfMetres={p.halfMetres}
      onWatch={p.onWatch}
    />
  );
}

interface StartColumnsProps extends DayProps {
  today: string;
  firstDay: string;
  outcomeId: string;
  day: string;
  watchable: boolean;
  tableError: ClientError | null;
  onBack: () => void;
}

/** The day of the challenge on its own screen: the day, the jump, the table, the calendar and the kept data. */
function StartColumns(props: StartColumnsProps) {
  const { challenge, table } = props;
  return (
    <div className="challenge-start-columns">
      <div className="challenge-start-col">
        <div>
          <h2 className="screen-subtitle">{dayHeading(table, props.today)}</h2>
          <p className="note">{typeset(T().intro)}</p>
          {table.day !== props.today && <p className="note">{T().dayPast}</p>}
        </div>
        {table.day === props.today && (
          <StartForm
            {...props}
            table={table}
            reload={props.reload}
            keepFocus={props.keepFocus}
            primary={props.primary}
          />
        )}
        <div className="challenge-actions">
          <button
            type="button"
            className={props.primary ? "row pixel-button" : "row pixel-button main-action"}
            onClick={props.onBack}
          >
            {UI_TEXT.back}
          </button>
        </div>
        <JumpOutcome
          id={props.outcomeId}
          challenge={challenge}
          day={props.day}
          tableError={props.tableError}
          halfMetres={props.halfMetres}
        />
        <DayTableFold
          table={table}
          watchable={props.watchable}
          challenge={challenge}
          halfMetres={props.halfMetres}
          onWatch={props.onWatch}
        />
      </div>
      <div className="challenge-start-col">
        <DayNav challenge={challenge} firstDay={props.firstDay} today={props.today} shownDay={table.day} />
        <KeptData challenge={challenge} />
      </div>
    </div>
  );
}

/** The bottom bar of the result and the day screens, unless the server cannot be reached. */
function dayBar(offline: boolean): { name: string; value: string } {
  return offline
    ? { name: UI_TEXT.screenBar.state, value: UI_TEXT.screenBar.offline }
    : { name: UI_TEXT.screenBar.newHill, value: UI_TEXT.screenBar.atMidnight };
}

/** The heading, its focus and the id of the status line of the challenge screen. */
function useChallengeChrome(props: Props) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEntryFocus(headingRef, props.focusOnEntry);
  const outcomeId = useId();
  const rescueFocus = useFocusRescue();
  return { headingRef, outcomeId, rescueFocus, keepFocus: () => rescueFocus(() => headingRef.current) };
}

/** The table's loading and refusal notes, with the button that asks again. */
function TableMessages(p: {
  view: ReturnType<typeof useDayTable>;
  challenge: Challenge;
  today: string;
  dayEnded: boolean;
  keepFocus: () => void;
}) {
  return (
    <TableStatus
      view={p.view}
      selected={p.challenge.day}
      today={p.today}
      dayEnded={p.dayEnded}
      onRetry={() => {
        // The button goes once the table is here.
        p.keepFocus();
        p.view.reload();
      }}
    />
  );
}

/** The daily challenge: the hill of the day, the jump, the table, the past days and what the server keeps. */
export function ChallengeScreen(props: Props) {
  const { challenge } = props;
  const { headingRef, outcomeId, rescueFocus, keepFocus } = useChallengeChrome(props);
  const view = useDayTable(challenge.day, challenge.saved?.key ?? null, challenge.revision);
  const { table } = view;
  const { today, firstDay, dayEnded } = useCalendar(challenge, view.chosen ? table : null);
  const [tableOnly, setTableOnly] = useState(false);
  const selectionKey = challenge.day ?? today;
  const { dismissed, dismiss } = useDismissedResult(selectionKey);
  // A jump still kept on the device goes out as the screen opens.
  const sendKept = useEffectEvent(() => void challenge.resend());
  useEffect(() => {
    sendKept();
  }, []);
  const { day, hasResult, primary, offline } = dayModel(challenge, view, today);
  const resultView = hasResult && table !== null && !dismissed && !offline && !tableOnly;
  const resultStatusRef = useRef<HTMLDivElement | null>(null);
  const setResultStatus = (node: HTMLDivElement | null) => {
    resultStatusRef.current = node;
  };
  useResultFocus(resultView, resultStatusRef, headingRef);
  if (tableOnly && table !== null) {
    return (
      <ChallengeTableScreen
        challenge={challenge}
        table={table}
        watchable={view.atMs >= table.replaysFromMs}
        halfMetres={props.halfMetres}
        onWatch={props.onWatch}
        onBack={() => {
          rescueFocus(() => headingRef.current);
          setTableOnly(false);
          dismiss();
        }}
        headingRef={headingRef}
      />
    );
  }
  return (
    <ScreenFrame
      title={T().title}
      className="challenge-screen"
      headingRef={headingRef}
      {...(offline ? {} : { headingDescribedBy: outcomeId })}
      bottom={dayBar(offline)}
    >
      {offline ? (
        <OfflineContent
          pending={view.pending}
          onRetry={() => {
            keepFocus();
            view.reload();
          }}
          onTraining={props.onTraining}
          onBack={props.onBack}
        />
      ) : (
        <>
          <TableMessages view={view} challenge={challenge} today={today} dayEnded={dayEnded} keepFocus={keepFocus} />
          {table !== null && resultView ? (
            <ChallengeResult
              challenge={challenge}
              table={table}
              day={day}
              halfMetres={props.halfMetres}
              outcomeId={outcomeId}
              tableSection={
                <DayTableFold
                  table={table}
                  watchable={view.atMs >= table.replaysFromMs}
                  challenge={challenge}
                  halfMetres={props.halfMetres}
                  onWatch={props.onWatch}
                />
              }
              statusRef={setResultStatus}
              onTable={() => {
                rescueFocus(() => headingRef.current);
                setTableOnly(true);
              }}
              onWatch={props.onWatch}
              onMenu={props.onBack}
            />
          ) : table !== null ? (
            <StartColumns
              {...props}
              table={table}
              reload={view.reload}
              keepFocus={keepFocus}
              primary={primary}
              today={today}
              firstDay={firstDay}
              outcomeId={outcomeId}
              day={day}
              watchable={view.atMs >= table.replaysFromMs}
              tableError={view.error}
            />
          ) : (
            <>
              <div className="challenge-actions">
                <button type="button" className="row pixel-button main-action" onClick={props.onBack}>
                  {UI_TEXT.back}
                </button>
              </div>
              <JumpOutcome
                id={outcomeId}
                challenge={challenge}
                day={day}
                tableError={view.error}
                halfMetres={props.halfMetres}
              />
            </>
          )}
        </>
      )}
    </ScreenFrame>
  );
}
