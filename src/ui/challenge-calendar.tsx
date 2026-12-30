import { useEffect, useId, useRef } from "react";
import { daysBetween, dayStartMs, hillOfDay } from "../challenge/challenge-day";
import type { DayTable } from "../challenge/protocol";
import { OWN_HILLS, type HillChoice } from "../game/hill-choice";
import { UI_TEXT } from "../text/ui-text";
import { FoldHeading } from "./fold-heading";
import { toggleFold } from "./folds";
import type { Challenge } from "./use-challenge";

const T = () => UI_TEXT.challenge;

/** Names days in one way. Made once for many days, as making it costs far more than its use. */
const dateNamer = (options: Intl.DateTimeFormatOptions): ((day: string) => string) => {
  const format = new Intl.DateTimeFormat(UI_TEXT.format.dateLocale, { ...options, timeZone: "UTC" });
  return (day) => format.format(dayStartMs(day) ?? 0);
};
const dayNamer = () => dateNamer({ day: "numeric", month: "long" });
const monthNamer = () => dateNamer({ month: "long" });

/** The day of the table shown, as the calendar names days: undefined for today and no table. */
export function shownTableDay(table: Pick<DayTable, "day"> | null, today: string): string | undefined {
  return table === null || table.day === today ? undefined : table.day;
}

/** The hill of a table's day, when the game has it. */
export function hillOfTable(table: Pick<DayTable, "hillId">): HillChoice | undefined {
  return OWN_HILLS.find((known) => known.id === table.hillId);
}

/** The heading of a day's panel: the day, today by its name, and the hill. */
export function dayHeading(
  { day, hillId }: Pick<DayTable, "day" | "hillId">,
  today: string,
  nameOf = dayNamer(),
): string {
  const hill = hillOfTable({ hillId });
  const name = day === today ? T().today : nameOf(day);
  return hill === undefined ? name : T().dayHeading(name, UI_TEXT.hillLabel(hill.name, hill.kPointM));
}

/** The month of a day, as the fold heading of the calendar shows it. */
function monthOfDay(day: string, nameOf = monthNamer()): string {
  return nameOf(day);
}

interface CalendarRow {
  key: string;
  leading: number;
  days: string[];
  trailing: number;
}

/** The weeks of a month, from its first day to its last, with the blanks before the first and after the last. */
function monthWeeks(month: string): CalendarRow[] {
  const startMs = dayStartMs(`${month}-01`) ?? 0;
  const date = new Date(startMs);
  const year = date.getUTCFullYear();
  const monthIndex = date.getUTCMonth();
  const lastDay = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const days = Array.from({ length: lastDay }, (_, at) => `${month}-${String(at + 1).padStart(2, "0")}`);
  const leading = (date.getUTCDay() + 6) % 7;
  const rows: CalendarRow[] = [];
  let at = 0;
  let first = leading;
  while (at < days.length) {
    const weekDays = days.slice(at, at + 7 - first);
    rows.push({
      key: weekDays[0] ?? month,
      leading: first,
      days: weekDays,
      trailing: first + weekDays.length === 7 ? 0 : 7 - first - weekDays.length,
    });
    at += weekDays.length;
    first = 0;
  }
  return rows;
}

/** Any week from a Monday on, to name its days. */
const WEEK = daysBetween("2027-01-04", "2027-01-10");

interface CalendarProps {
  days: readonly string[];
  firstDay: string;
  today: string;
  chosen: string;
  onChoose: (day: string, control: Element | null) => void;
}

/** The days to look at, month by month. One stop of the Tab key: the arrows go from day to day. */
function DayCalendar({ days, firstDay, today, chosen, onChoose }: CalendarProps) {
  const group = useId();
  const weekdayName = dateNamer({ weekday: "narrow" });
  const weekdayLongName = dateNamer({ weekday: "long" });
  const monthTitle = dateNamer({ month: "long", year: "numeric" });
  const months = [...new Set(days.map((day) => day.slice(0, 7)))];
  const canChoose = (day: string): boolean => day >= firstDay && day <= today;
  return (
    <fieldset className="challenge-calendar">
      <legend className="sr-only">{T().calendar}</legend>
      {months.map((month) => (
        <table key={month} className="challenge-calendar-table" aria-label={monthTitle(`${month}-01`)}>
          <thead>
            <tr>
              {WEEK.map((day) => (
                <th key={day} scope="col" className="calendar-weekday">
                  <span aria-hidden="true">{weekdayName(day)}</span>
                  <span className="sr-only">{weekdayLongName(day)}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {monthWeeks(month).map((week) => (
              <tr key={week.key}>
                {week.leading > 0 && <td colSpan={week.leading} className="calendar-cell" aria-hidden="true" />}
                {week.days.map((day) => {
                  const name = dayHeading({ day, hillId: hillOfDay(dayStartMs(day) ?? 0).id }, today);
                  return (
                    <td key={day} className="calendar-cell">
                      {canChoose(day) ? (
                        <label
                          className={[
                            "calendar-day",
                            day === today && "calendar-day-today",
                            day === chosen && "calendar-day-chosen",
                          ]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          <input
                            type="radio"
                            className="sr-only"
                            name={group}
                            aria-label={name}
                            checked={day === chosen}
                            aria-current={day === today ? "date" : undefined}
                            onChange={(e) => onChoose(day, e.currentTarget.parentElement)}
                          />
                          <span aria-hidden="true">{Number(day.slice(-2))}</span>
                        </label>
                      ) : (
                        <span className="calendar-day calendar-day-off" aria-hidden="true">
                          {Number(day.slice(-2))}
                        </span>
                      )}
                    </td>
                  );
                })}
                {week.trailing > 0 && <td colSpan={week.trailing} className="calendar-cell" aria-hidden="true" />}
              </tr>
            ))}
          </tbody>
        </table>
      ))}
    </fieldset>
  );
}

interface NavProps {
  challenge: Challenge;
  firstDay: string;
  today: string;
  shownDay: string | undefined;
}

/** The ways between the days: the calendar and a step to the first, the day before, the day after or today. */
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
    { label: T().todayButton, day: today },
  ];
  const began = dayStartMs(firstDay) === null ? null : dayNamer()(firstDay);
  return (
    <section className="challenge-section">
      <FoldHeading
        open={!folded}
        count={monthOfDay(chosen)}
        onToggle={() => challenge.setFolded((now) => toggleFold(now, "calendar"))}
      >
        {T().calendar}
      </FoldHeading>
      {!folded && (
        <>
          <DayCalendar days={days} firstDay={firstDay} today={today} chosen={chosen} onChoose={turn} />
          {began !== null && <p className="note">{T().beganOn(began)}</p>}
          <div className="challenge-steps">
            {steps.map(({ label, day }) => {
              const off = day === undefined || day === chosen;
              return (
                <button
                  key={label}
                  type="button"
                  className="row pixel-button"
                  aria-disabled={off}
                  onClick={(e) => !off && turn(day, e.currentTarget)}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}
