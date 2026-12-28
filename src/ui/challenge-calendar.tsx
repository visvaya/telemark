import { useEffect, useId, useRef } from "react";
import { daysBetween, dayStartMs, hillOfDay } from "../challenge/challenge-day";
import type { DayTable } from "../challenge/protocol";
import { OWN_HILLS } from "../game/hill-choice";
import { UI_TEXT } from "../text/ui-text";
import { FoldHeading } from "./fold-heading";
import type { Challenge } from "./use-challenge";

const T = () => UI_TEXT.challenge;

/** Names days in one way. Made once for many days, as making it costs far more than its use. */
const dateNamer = (options: Intl.DateTimeFormatOptions): ((day: string) => string) => {
  const format = new Intl.DateTimeFormat(UI_TEXT.format.dateLocale, { ...options, timeZone: "UTC" });
  return (day) => format.format(dayStartMs(day) ?? 0);
};
const dayNamer = () => dateNamer({ day: "numeric", month: "long" });

/** The heading of a day's panel: the day, today by its name, and the hill. */
export function dayHeading(
  { day, hillId }: Pick<DayTable, "day" | "hillId">,
  today: string,
  nameOf = dayNamer(),
): string {
  const hill = OWN_HILLS.find((known) => known.id === hillId);
  const name = day === today ? T().today : nameOf(day);
  return hill === undefined ? name : T().dayHeading(name, UI_TEXT.hillLabel(hill.name, hill.kPointM));
}

/** The column of a day, 1 for Monday. */
const weekdayOf = (day: string): number => ((new Date(dayStartMs(day) ?? 0).getUTCDay() + 6) % 7) + 1;
/** Where the first day of a month stands; the others follow it. */
const columnOf = (day: string) => (day.endsWith("-01") ? { gridColumnStart: weekdayOf(day) } : undefined);
/** Any week from a Monday on, to name its days. */
const WEEK = daysBetween("2027-01-04", "2027-01-10");

interface CalendarProps {
  days: readonly string[];
  today: string;
  chosen: string;
  onChoose: (day: string, control: Element | null) => void;
}

/** The days to look at, month by month. One stop of the Tab key: the arrows go from day to day. */
function DayCalendar({ days, today, chosen, onChoose }: CalendarProps) {
  const group = useId();
  const nameOf = dayNamer();
  const monthOf = dateNamer({ month: "long", year: "numeric" });
  const weekdayName = dateNamer({ weekday: "narrow" });
  const months = [...new Set(days.map((day) => day.slice(0, 7)))];
  return (
    <fieldset className="challenge-calendar">
      <legend className="sr-only">{T().calendar}</legend>
      {months.map((month) => {
        const ofMonth = days.filter((day) => day.startsWith(month));
        // The days of the month before the first one to look at are shown, but cannot be chosen.
        const inMonth = daysBetween(`${month}-01`, ofMonth.at(-1) ?? month);
        return (
          <div key={month}>
            <p className="note" aria-hidden="true">
              {monthOf(`${month}-01`)}
            </p>
            <div className="calendar-days">
              {WEEK.map((day) => (
                <span key={day} className="calendar-weekday" aria-hidden="true">
                  {weekdayName(day)}
                </span>
              ))}
              {inMonth.slice(0, -ofMonth.length).map((day) => (
                <span key={day} className="calendar-day calendar-day-off" style={columnOf(day)} aria-hidden="true">
                  {Number(day.slice(-2))}
                </span>
              ))}
              {ofMonth.map((day) => (
                <label
                  key={day}
                  className={day === chosen ? "calendar-day calendar-day-chosen" : "calendar-day"}
                  style={columnOf(day)}
                >
                  <input
                    type="radio"
                    className="sr-only"
                    name={group}
                    checked={day === chosen}
                    onChange={(e) => onChoose(day, e.currentTarget.parentElement)}
                  />
                  <span aria-hidden="true">{Number(day.slice(-2))}</span>
                  <span className="sr-only">
                    {dayHeading({ day, hillId: hillOfDay(dayStartMs(day) ?? 0).id }, today, nameOf)}
                  </span>
                </label>
              ))}
            </div>
          </div>
        );
      })}
    </fieldset>
  );
}

interface NavProps {
  challenge: Challenge;
  firstDay: string;
  today: string;
  shownDay: string | undefined;
}

/**
 * The ways to the other days: a step back or on, the first and today at once, and the calendar. A long section, so
 * it folds from its heading.
 */
export function DayNav({ challenge, firstDay, today, shownDay }: NavProps) {
  /** The control used and the day shown at that moment; null once the screen has followed the choice. */
  const chosenOn = useRef<{ day: string | undefined; control: Element | null } | null>(null);
  // The panel and the table above change their height with the day: the control used stays on the screen.
  useEffect(() => {
    if (chosenOn.current === null || chosenOn.current.day === shownDay) return;
    chosenOn.current.control?.scrollIntoView({ block: "nearest" });
    chosenOn.current = null;
  }, [shownDay]);
  const turn = (day: string, control: Element | null) => {
    chosenOn.current = day === shownDay ? null : { day: shownDay, control };
    challenge.setDay(day === today ? null : day);
  };
  const folded = challenge.folded.calendar;
  const chosen = challenge.day ?? today;
  const days = daysBetween(firstDay, today);
  const at = days.indexOf(chosen);
  const steps = [
    { label: T().firstDay, day: days[0] },
    { label: T().previousDay, day: days[at - 1] },
    { label: T().nextDay, day: days[at + 1] },
    { label: T().today, day: today },
  ];
  return (
    <section className="replay-group">
      <FoldHeading open={!folded} onToggle={() => challenge.setFolded((now) => ({ ...now, calendar: !folded }))}>
        {T().calendar}
      </FoldHeading>
      {!folded && (
        <>
          <div className="challenge-steps">
            {steps.map(({ label, day }) => {
              const off = day === undefined || day === chosen;
              return (
                <button
                  key={label}
                  type="button"
                  className="row pixel-button small-button"
                  aria-disabled={off}
                  onClick={(e) => !off && turn(day, e.currentTarget)}
                >
                  {label}
                </button>
              );
            })}
          </div>
          <DayCalendar days={days} today={today} chosen={chosen} onChoose={turn} />
        </>
      )}
    </section>
  );
}
