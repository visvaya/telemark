import { useEffect, useEffectEvent, useId, useRef, useState, type Ref, type RefObject } from "react";
import type { OpenAttempt } from "../challenge/attempt";
import type { ClientError } from "../challenge/challenge-client";
import { dayAt } from "../challenge/challenge-day";
import { CHALLENGE } from "../challenge/challenge-rules";
import { isNameAllowed } from "../challenge/name-check";
import type { DayTable } from "../challenge/protocol";
import type { Sending } from "../challenge/sending";
import type { HillChoice } from "../game/hill-choice";
import { cleanTeamName } from "../game/team-competition";
import { UI_TEXT } from "../text/ui-text";
import { dayHeading, hillOfTable, shownTableDay } from "./challenge-calendar";
import { DayColumns, OfflineContent, TableMessages, TableOnlyFallback } from "./challenge-day-sides";
import { failureText } from "./challenge-text";
import { dayBar } from "./challenge-time";
import { boardSlice } from "./board-rows";
import { ChallengeResult, ResendButton, StartAttemptButton } from "./challenge-result";
import { toggleFold } from "./folds";
import type { ChallengeReplay } from "./challenge-replay";
import { ChallengeTable, ChallengeTableRows, resultText } from "./challenge-table";
import { NameEntry } from "./name-entry";
import { UpdateNotice } from "./offline-notice";
import { typeset } from "./typeset";
import { lastOn, useDayTable, type Challenge, type StartFailure } from "./use-challenge";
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
  const hill = hillOfTable(table);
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
        <StartAttemptButton
          primary={props.primary}
          starting={f.asking === "start"}
          disabled={f.waits}
          attemptsLeft={table.attemptsLeft}
          showValue={f.problem !== "dayFull"}
          onClick={() => void f.press()}
        />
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
  /** Takes the status line's element, for the screen to move the focus to it when the result goes. */
  statusRef?: (node: HTMLDivElement | null) => void;
}

/**
 * What became of a jump still on its way or refused, on the screen that starts another: its wait, the way to send
 * it again and why it was not taken. A jump the server has kept is told on the result screen.
 */
function JumpOutcome({ id, challenge, day, tableError, halfMetres, statusRef }: OutcomeProps) {
  const { saved } = challenge;
  const news = challenge.sending;
  const [followedOn, setFollowedOn] = useState<string | null>(null);
  const followed = followedOn === day;
  const elsewhere = news.at === "dropped" && challenge.day !== null;
  const sending: Sending = elsewhere ? { at: "idle" } : news;
  const sent = news.at === "sent" && (news.day === day || followed) ? news.result : null;
  const pending = saved?.pending ?? null;
  const waiting = sending.at === "waiting" || (sending.at === "idle" && pending !== null);
  if (waiting && !followed) setFollowedOn(day);
  const lapsed = challenge.lapsed && challenge.day === null;
  const outcomeRef = useRef<HTMLDivElement>(null);
  const setOutcome = (node: HTMLDivElement | null) => {
    outcomeRef.current = node;
    statusRef?.(node);
  };
  const resendRef = useRef<HTMLButtonElement>(null);
  const rescueFocus = useFocusRescue();
  const busy = sending.at === "sending";
  const quiet = !lapsed && !waiting && sending.at === "idle" && sent === null;
  // The button goes once the server has the jump, whether it was pressed or the network came back.
  useEffect(() => {
    if (busy && document.activeElement === resendRef.current) rescueFocus(() => outcomeRef.current);
  });
  return (
    <div className={quiet ? "challenge-status sr-only" : "challenge-status"}>
      <div id={id} role="status" className="challenge-outcome" tabIndex={-1} ref={setOutcome}>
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
        <ResendButton
          busy={busy}
          buttonRef={resendRef}
          focus={() => rescueFocus(() => outcomeRef.current)}
          resend={challenge.resend}
        />
      )}
    </div>
  );
}

/** Today and the first day to look at, as the server last named them, and whether the day ended meanwhile. */
function useCalendar({ day: selected, serverToday, setServerToday }: Challenge, loaded: DayTable | null) {
  const [today, setToday] = useState(() => serverToday ?? dayAt(Date.now()));
  // Until the server has named it there is no way back to offer.
  const [firstDay, setFirstDay] = useState(selected ?? today);
  if (loaded !== null && loaded.firstDay !== firstDay) setFirstDay(loaded.firstDay);
  // The day already named is the one opened: the first table of a way back may be of the next one.
  const [opened, setOpened] = useState(serverToday);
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
  const hill = hillOfTable(table);
  const watchable = props.watchable;
  // A long table leaves rows out until the whole one is asked for; a short table changes nothing by these.
  const canExpand = boardSlice(table.rows, (row) => row.own, false).canExpand;
  const hasOwn = table.rows.some((row) => row.own);
  const primary = hasOwn && canExpand ? "place" : canExpand ? "top" : "back";
  return (
    <ScreenFrame title={T().title} headingRef={props.headingRef} bottom={dayBar(false, table.endsAtMs)}>
      <div className="challenge-table-screen">
        <h2 className="screen-subtitle">{hill === undefined ? "" : UI_TEXT.hillLabel(hill.name, hill.kPointM)}</h2>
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
          {hasOwn && canExpand && (
            <button
              type="button"
              className={primary === "place" ? "row pixel-button main-action" : "row pixel-button"}
              onClick={() => {
                const row = ownRef.current;
                if (row === null) return;
                row.focus({ preventScroll: true });
                row.scrollIntoView({ block: "center" });
              }}
            >
              {T().myPlace}
            </button>
          )}
          {canExpand && (
            <button
              type="button"
              className={primary === "top" ? "row pixel-button main-action" : "row pixel-button"}
              onClick={() => {
                const heading = props.headingRef.current;
                if (heading === null) return;
                heading.focus({ preventScroll: true });
                heading.scrollIntoView({ block: "start" });
              }}
            >
              {T().fromTop}
            </button>
          )}
          {canExpand && (
            <button type="button" className="row pixel-button" aria-expanded={whole} onClick={() => setWhole(!whole)}>
              {whole ? UI_TEXT.competition.less : UI_TEXT.competition.wholeTable}
            </button>
          )}
          <button
            type="button"
            className={primary === "back" ? "row pixel-button main-action" : "row pixel-button"}
            onClick={props.onBack}
          >
            {UI_TEXT.back}
          </button>
        </div>
      </div>
    </ScreenFrame>
  );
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

/** The table that arrives while its screen is open brings a new heading: moves the focus over to it. */
function useTableFocus(tableOnly: boolean, tableHere: boolean, headingRef: RefObject<HTMLHeadingElement | null>) {
  const wasHere = useRef(tableHere);
  useEffect(() => {
    if (
      tableOnly &&
      tableHere !== wasHere.current &&
      (document.activeElement === null || document.activeElement === document.body)
    ) {
      headingRef.current?.focus({ preventScroll: true });
    }
    wasHere.current = tableHere;
  }, [tableOnly, tableHere, headingRef]);
}

/** What the day screen shows, computed from the table and the jump state. */
function dayModel(challenge: Challenge, view: ReturnType<typeof useDayTable>, today: string) {
  const table = view.table;
  const day = table?.day ?? challenge.day ?? today;
  const last = lastOn(challenge, day);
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
      onFold={() => p.challenge.setFolded((now) => toggleFold(now, "table"))}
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
  statusRef: (node: HTMLDivElement | null) => void;
  onBack: () => void;
}

/** The day of the challenge in the left column of its own screen: the day, the jump and the table. */
function StartContent(props: StartColumnsProps) {
  const { challenge, table } = props;
  return (
    <>
      <div>
        <h2 className="screen-subtitle">{dayHeading(table, props.today)}</h2>
        <p className="note">{typeset(T().intro)}</p>
        {table.day !== props.today && <p className="note">{T().dayPast}</p>}
      </div>
      {table.day === props.today && (
        <StartForm {...props} table={table} reload={props.reload} keepFocus={props.keepFocus} primary={props.primary} />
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
        statusRef={props.statusRef}
      />
      <DayTableFold
        table={table}
        watchable={props.watchable}
        challenge={challenge}
        halfMetres={props.halfMetres}
        onWatch={props.onWatch}
      />
    </>
  );
}

/** The heading, its focus and the id of the status line of the challenge screen. */
function useChallengeChrome(props: Props) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEntryFocus(headingRef, props.focusOnEntry);
  const outcomeId = useId();
  const rescueFocus = useFocusRescue();
  return { headingRef, outcomeId, rescueFocus, keepFocus: () => rescueFocus(() => headingRef.current) };
}

/** The result shown in place of the day's start form, with its table and its actions. */
function ResultContent(p: {
  props: Props;
  view: ReturnType<typeof useDayTable>;
  challenge: Challenge;
  table: DayTable | null;
  day: string;
  today: string;
  outcomeId: string;
  offline: boolean;
  dayEnded: boolean;
  keepFocus: () => void;
  statusRef: (node: HTMLDivElement | null) => void;
  onLeave: () => void;
  onTable: () => void;
  onWatch: (watched: ChallengeReplay) => void;
  onMenu: () => void;
}) {
  const table = p.table;
  return (
    <>
      {!p.offline && (
        <TableMessages
          view={p.view}
          challenge={p.challenge}
          today={p.today}
          dayEnded={p.dayEnded}
          keepFocus={p.keepFocus}
        />
      )}
      <ChallengeResult
        challenge={p.challenge}
        table={table}
        day={p.day}
        halfMetres={p.props.halfMetres}
        outcomeId={p.outcomeId}
        tableError={p.view.error}
        tableAtMs={p.view.atMs}
        onReloadTable={p.view.reload}
        tableSection={
          table === null ? null : (
            <DayTableFold
              table={table}
              watchable={p.view.atMs >= table.replaysFromMs}
              challenge={p.challenge}
              halfMetres={p.props.halfMetres}
              onWatch={p.onWatch}
            />
          )
        }
        statusRef={p.statusRef}
        onJump={p.props.onJump}
        canStart={p.day === p.today}
        onDismiss={p.onLeave}
        onTable={p.onTable}
        onWatch={p.onWatch}
        onMenu={p.onMenu}
      />
    </>
  );
}

/** The day's screen below the title: the start form and table, or the offline and missing-table states. */
function DayContent(p: {
  props: Props;
  view: ReturnType<typeof useDayTable>;
  challenge: Challenge;
  table: DayTable | null;
  day: string;
  today: string;
  firstDay: string;
  dayEnded: boolean;
  offline: boolean;
  primary: boolean;
  outcomeId: string;
  statusRef: (node: HTMLDivElement | null) => void;
  keepFocus: () => void;
}) {
  const { props, view, challenge, table, day, today, firstDay, offline, outcomeId } = p;
  const shownDay = shownTableDay(table, today);
  const outcome = (
    <JumpOutcome
      id={outcomeId}
      challenge={challenge}
      day={day}
      tableError={view.error}
      halfMetres={props.halfMetres}
      statusRef={p.statusRef}
    />
  );
  const messages = (
    <TableMessages view={view} challenge={challenge} today={today} dayEnded={p.dayEnded} keepFocus={p.keepFocus} />
  );
  // The same side column stays mounted through every state, so a step of the calendar keeps the focus.
  return (
    <>
      {!offline && messages}
      <DayColumns challenge={challenge} firstDay={firstDay} today={today} shownDay={shownDay}>
        {offline ? (
          <>
            <OfflineContent
              pending={view.pending}
              onRetry={() => {
                p.keepFocus();
                view.reload();
              }}
              onTraining={props.onTraining}
              onBack={props.onBack}
            />
            {outcome}
          </>
        ) : table === null ? (
          <>
            <div className="challenge-actions">
              <button type="button" className="row pixel-button main-action" onClick={props.onBack}>
                {UI_TEXT.back}
              </button>
            </div>
            {outcome}
          </>
        ) : (
          <StartContent
            {...props}
            table={table}
            reload={view.reload}
            keepFocus={p.keepFocus}
            primary={p.primary}
            today={today}
            firstDay={firstDay}
            outcomeId={outcomeId}
            day={day}
            watchable={view.atMs >= table.replaysFromMs}
            tableError={view.error}
            statusRef={p.statusRef}
          />
        )}
      </DayColumns>
    </>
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
  const dismissed = challenge.resultLeft;
  const dismiss = challenge.dismissResult;
  // A jump still kept on the device goes out as the screen opens.
  const sendKept = useEffectEvent(() => void challenge.resend());
  useEffect(() => {
    sendKept();
  }, []);
  const { day, hasResult, primary, offline } = dayModel(challenge, view, today);
  const resultView = hasResult && !dismissed && !tableOnly;
  /** The status line of whichever of the result and the day's screen stands: a jump refused keeps it in focus. */
  const statusLineRef = useRef<HTMLDivElement | null>(null);
  const setStatusLine = (node: HTMLDivElement | null) => {
    statusLineRef.current = node;
  };
  const leaveResult = () => {
    rescueFocus(() => headingRef.current);
    setTableOnly(false);
    dismiss();
  };
  /** Back from the table returns to the result it was opened from; the result was never left. */
  const backFromTable = () => {
    rescueFocus(() => headingRef.current);
    setTableOnly(false);
  };
  useResultFocus(resultView, statusLineRef, headingRef);
  // The result, with the button the player was holding, went away under a refused jump: the status line of the
  // day's screen, already in place, takes the focus and is read with what happened.
  const wasResult = useRef(resultView);
  useEffect(() => {
    const active = document.activeElement;
    if (wasResult.current && !resultView && (active === null || active === document.body)) {
      statusLineRef.current?.focus({ preventScroll: true });
    }
    wasResult.current = resultView;
  }, [resultView]);
  useTableFocus(tableOnly, table !== null, headingRef);
  if (tableOnly) {
    if (table === null) {
      return (
        <TableOnlyFallback
          offline={offline}
          view={view}
          challenge={challenge}
          today={today}
          dayEnded={dayEnded}
          keepFocus={keepFocus}
          headingRef={headingRef}
          onTraining={props.onTraining}
          onBack={props.onBack}
          onLeave={leaveResult}
        />
      );
    }
    return (
      <ChallengeTableScreen
        challenge={challenge}
        table={table}
        watchable={view.atMs >= table.replaysFromMs}
        halfMetres={props.halfMetres}
        onWatch={props.onWatch}
        onBack={backFromTable}
        headingRef={headingRef}
      />
    );
  }
  return (
    <ScreenFrame
      title={T().title}
      className="challenge-screen"
      headingRef={headingRef}
      headingDescribedBy={outcomeId}
      bottom={dayBar(offline, table?.endsAtMs ?? null)}
    >
      {resultView ? (
        <ResultContent
          props={props}
          view={view}
          challenge={challenge}
          table={table}
          day={day}
          today={today}
          outcomeId={outcomeId}
          offline={offline}
          dayEnded={dayEnded}
          keepFocus={keepFocus}
          statusRef={setStatusLine}
          onLeave={leaveResult}
          onTable={() => {
            rescueFocus(() => headingRef.current);
            setTableOnly(true);
            if (table === null) view.reload();
          }}
          onWatch={props.onWatch}
          onMenu={() => {
            dismiss();
            props.onBack();
          }}
        />
      ) : (
        <DayContent
          props={props}
          view={view}
          challenge={challenge}
          table={table}
          day={day}
          today={today}
          firstDay={firstDay}
          dayEnded={dayEnded}
          offline={offline}
          primary={primary}
          outcomeId={outcomeId}
          statusRef={setStatusLine}
          keepFocus={keepFocus}
        />
      )}
    </ScreenFrame>
  );
}
