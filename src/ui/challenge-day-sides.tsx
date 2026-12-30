import { useRef, useState, type ReactNode, type RefObject } from "react";
import { CHALLENGE } from "../challenge/challenge-rules";
import { UI_TEXT } from "../text/ui-text";
import { DayNav, dayHeading } from "./challenge-calendar";
import { dayBar } from "./challenge-time";
import { failureText } from "./challenge-text";
import { ScreenFrame } from "./screen-frame";
import { FoldHeading } from "./fold-heading";
import { toggleFold } from "./folds";
import { typeset } from "./typeset";
import type { Challenge, useDayTable } from "./use-challenge";
import { useConfirm } from "./use-confirm";
import { useFocusRescue } from "./use-focus-rescue";

const T = () => UI_TEXT.challenge;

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
        onToggle={() => challenge.setFolded((now) => toggleFold(now, "data"))}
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

/** What the screen says when the game cannot reach the server at all: it says so and offers the rest of the game. */
export function OfflineContent(props: {
  onRetry: () => void;
  onTraining: () => void;
  onBack?: (() => void) | undefined;
  pending: boolean;
}) {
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
        {props.onBack !== undefined && (
          <button type="button" className="row pixel-button" onClick={props.onBack}>
            {UI_TEXT.back}
          </button>
        )}
      </div>
      <div role="status">{props.pending && <p className="note">{T().loading}</p>}</div>
    </div>
  );
}

/** The right column of the day screen: the calendar and what the server keeps of the player. */
function DaySide(p: { challenge: Challenge; firstDay: string; today: string; shownDay: string | undefined }) {
  return (
    <div className="challenge-start-col">
      <DayNav challenge={p.challenge} firstDay={p.firstDay} today={p.today} shownDay={p.shownDay} />
      <KeptData challenge={p.challenge} />
    </div>
  );
}

/** The two columns of a day screen that has no table to show. */
export function DayColumns(p: {
  challenge: Challenge;
  firstDay: string;
  today: string;
  shownDay: string | undefined;
  children: ReactNode;
}) {
  return (
    <div className="challenge-start-columns">
      <div className="challenge-start-col">{p.children}</div>
      <DaySide challenge={p.challenge} firstDay={p.firstDay} today={p.today} shownDay={p.shownDay} />
    </div>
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
    <div className={quiet ? "challenge-status sr-only" : "challenge-status"}>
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

/** The table screen while its table is not here: what became of the request and the way back to the day. */
export function TableOnlyFallback(p: {
  offline: boolean;
  view: ReturnType<typeof useDayTable>;
  challenge: Challenge;
  today: string;
  dayEnded: boolean;
  keepFocus: () => void;
  headingRef: RefObject<HTMLHeadingElement | null>;
  onTraining: () => void;
  onBack: () => void;
  onLeave: () => void;
}) {
  return (
    <ScreenFrame
      title={T().title}
      className="challenge-screen"
      headingRef={p.headingRef}
      bottom={dayBar(p.offline, null)}
    >
      {p.offline ? (
        <OfflineContent
          pending={p.view.pending}
          onRetry={() => {
            p.keepFocus();
            p.view.reload();
          }}
          onTraining={p.onTraining}
        />
      ) : (
        <TableMessages
          view={p.view}
          challenge={p.challenge}
          today={p.today}
          dayEnded={p.dayEnded}
          keepFocus={p.keepFocus}
        />
      )}
      <div className="challenge-actions">
        <button type="button" className="row pixel-button main-action" onClick={p.onLeave}>
          {UI_TEXT.back}
        </button>
      </div>
    </ScreenFrame>
  );
}

/** The table's loading and refusal notes, with the button that asks again. */
export function TableMessages(p: {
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
