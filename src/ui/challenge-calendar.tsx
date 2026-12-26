import { useEffect, useId, useRef } from "react";
import { daysBetween, dayStartMs, hillOfDay } from "../challenge/challenge-day";
import type { DayTable } from "../challenge/protocol";
import { OWN_HILLS } from "../game/hill-choice";
import { UI_TEXT } from "../text/ui-text";
import type { Challenge } from "./use-challenge";

const T = () => UI_TEXT.challenge;

/** The heading of a day's panel: the day, today by its name, and the hill. */
export function dayHeading({ day, hillId }: Pick<DayTable, "day" | "hillId">, today: string): string {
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

/** The column of a day, 1 for Monday. */
const weekdayOf = (day: string): number => ((new Date(dayStartMs(day) ?? 0).getUTCDay() + 6) % 7) + 1;
/** Any week from a Monday on, to name its days. */
const WEEK = daysBetween("2027-01-04", "2027-01-10");

const dateText = (day: string, options: Intl.DateTimeFormatOptions): string =>
  new Date(dayStartMs(day) ?? 0).toLocaleDateString(UI_TEXT.format.dateLocale, { ...options, timeZone: "UTC" });

interface CalendarProps {
  days: readonly string[];
  today: string;
  chosen: string;
  onChoose: (day: string) => void;
}

/** The days to look at, month by month. One stop of the Tab key: the arrows go from day to day. */
function DayCalendar({ days, today, chosen, onChoose }: CalendarProps) {
  const group = useId();
  const months = [...new Set(days.map((day) => day.slice(0, 7)))];
  return (
    <fieldset className="challenge-calendar">
      <legend className="sr-only">{T().calendar}</legend>
      {months.map((month) => {
        const ofMonth = days.filter((day) => day.startsWith(month));
        return (
          <div key={month}>
            <p className="note" aria-hidden="true">
              {dateText(`${month}-01`, { month: "long", year: "numeric" })}
            </p>
            <div className="calendar-days">
              {WEEK.map((day) => (
                <span key={day} className="calendar-weekday" aria-hidden="true">
                  {dateText(day, { weekday: "narrow" })}
                </span>
              ))}
              {ofMonth.map((day, i) => (
                <label
                  key={day}
                  className={day === chosen ? "calendar-day calendar-day-chosen" : "calendar-day"}
                  style={i === 0 ? { gridColumnStart: weekdayOf(day) } : undefined}
                >
                  <input
                    type="radio"
                    className="sr-only"
                    name={group}
                    checked={day === chosen}
                    onChange={() => onChoose(day)}
                  />
                  <span aria-hidden="true">{Number(day.slice(-2))}</span>
                  <span className="sr-only">
                    {dayHeading({ day, hillId: hillOfDay(dayStartMs(day) ?? 0).id }, today)}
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

/** The ways to the other days: a step back or on, the first and today at once, and the calendar. */
export function DayNav({ challenge, firstDay, today, shownDay }: NavProps) {
  const nav = useRef<HTMLElement>(null);
  /** The day shown when another was chosen; null once the screen has followed the choice. */
  const chosenOn = useRef<{ day: string | undefined } | null>(null);
  // The panel above changes its height with the day: the control used stays on the screen.
  useEffect(() => {
    if (chosenOn.current === null || chosenOn.current.day === shownDay) return;
    chosenOn.current = null;
    nav.current?.scrollIntoView({ block: "nearest" });
  }, [shownDay]);
  const turn = (day: string) => {
    chosenOn.current = { day: shownDay };
    challenge.setDay(day === today ? null : day);
  };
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
    <section className="challenge-days" ref={nav}>
      <div className="challenge-steps">
        {steps.map(({ label, day }) => {
          const off = day === undefined || day === chosen;
          return (
            <button
              key={label}
              type="button"
              className="pixel-button small-button"
              aria-disabled={off}
              onClick={() => !off && turn(day)}
            >
              {label}
            </button>
          );
        })}
      </div>
      <DayCalendar days={days} today={today} chosen={chosen} onChoose={turn} />
    </section>
  );
}
