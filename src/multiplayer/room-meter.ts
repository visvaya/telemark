import type { RoomState } from "./room";
import { deleteRetryMs, ROOM, utcDayOf } from "./room-rules";

const body = (state: RoomState): string => JSON.stringify({ ...state, meter: null, alarmAtMs: null });
const visible = (state: RoomState): string =>
  JSON.stringify({ ...state, meter: null, alarmAtMs: null, lossCheckAtMs: null, deleteFailures: null });

/** What a write does to the room: nothing, a new stored state with its alarm, or the hard stop. */
export type WritePlan =
  | { kind: "none"; state: RoomState; changed: false }
  | { kind: "hardStop" }
  | { kind: "write"; state: RoomState; changed: boolean; alarmAtMs: number | null };

/** How long after its time an alarm counts as lost, so that the next event sets it again. */
const LOST_ALARM_MS = 60_000;

/** Plans one write of the room's row and maybe its alarm, counting both in the meter kept in the row. */
export function planWrite(
  previous: RoomState,
  next: RoomState,
  alarmAtMs: number | null,
  forceAlarm: boolean,
  nowMs: number,
): WritePlan {
  const changed = body(next) !== body(previous);
  const meterChanged = JSON.stringify(next.meter) !== JSON.stringify(previous.meter);
  const alarmLost = previous.alarmAtMs !== null && previous.alarmAtMs + LOST_ALARM_MS < nowMs;
  const currentAlarm = alarmLost ? null : previous.alarmAtMs;
  const setAlarm = alarmAtMs !== null && (forceAlarm || currentAlarm === null || alarmAtMs < currentAlarm);
  const writeRow = changed || meterChanged || setAlarm;
  const cost = (writeRow ? 1 : 0) + (setAlarm ? 1 : 0);
  if (cost === 0) return { kind: "none", state: next, changed: false };
  if (next.meter.spent + cost + ROOM.DELETE_ROWS > next.meter.granted) return { kind: "hardStop" };
  const state: RoomState = {
    ...next,
    meter: { ...next.meter, spent: next.meter.spent + cost },
    alarmAtMs: setAlarm ? alarmAtMs : next.alarmAtMs,
  };
  return {
    kind: "write",
    state,
    changed: visible(state) !== visible(previous),
    alarmAtMs: setAlarm ? alarmAtMs : null,
  };
}

/** The state kept after a deletion failed: its meter and failed attempt written, the next alarm time set. */
export function planDeleteFailure(previous: RoomState, nowMs: number): RoomState | null {
  const failures = previous.deleteFailures + 1;
  const cost = 2;
  if (previous.meter.spent + cost + ROOM.DELETE_ROWS > previous.meter.granted) return null;
  return {
    ...previous,
    ended: true,
    deleteFailures: failures,
    meter: { ...previous.meter, spent: previous.meter.spent + cost },
    alarmAtMs: nowMs + deleteRetryMs(failures),
  };
}

/** The room after a join's top-up: a new day withdraws the old day's unspent rows; an earlier clock keeps the stored day. */
export function withTopUp(state: RoomState, rows: number, nowMs: number): RoomState {
  if (rows === 0) return state;
  const today = utcDayOf(nowMs);
  const meter =
    state.meter.day < today
      ? { granted: state.meter.spent + rows, spent: state.meter.spent, day: today }
      : { granted: state.meter.granted + rows, spent: state.meter.spent, day: state.meter.day };
  return { ...state, meter };
}

/** Whether what is left covers a whole round at its worst and the deletion. */
export const coversRound = (state: RoomState): boolean =>
  state.meter.granted - state.meter.spent >= ROOM.ROUND_WORST_ROWS + ROOM.DELETE_ROWS;

/** Whether the grant is low or of an earlier day, so outside a round the connection renews. */
export const isLow = (state: RoomState, today: number): boolean =>
  state.meter.granted - state.meter.spent < ROOM.LOW_ROWS || state.meter.day < today;
