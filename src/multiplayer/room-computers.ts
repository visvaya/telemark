import { drawCpuJumpers } from "../game/competition-common";
import { ROOM_RIVALS } from "../game/competition-rivals";
import { BorlandRandom } from "../sim/borland-random";
import { drawCpuForm, type CpuJumperRecord } from "../sim/cpu-pilot";
import type { RoomScoreView } from "./room-protocol";
import { ROOM } from "./room-rules";
import { holdsRound, jumpAt, noJumps } from "./room-round";
import { finishedHills, hillOfRound, roundOnHill } from "./room-schedule";
import { cupStandingsOf, hillTotal } from "./room-standings";
import type { RoomDeps, RoomState } from "./room";

/** A computer jumper of a room. Only the server keeps its record, and no view carries it. */
export interface RoomComputer {
  /** The number of the person in `ROOM_RIVALS`, by which the game names them. */
  person: number;
  record: CpuJumperRecord;
  /** One jump per round of the hill being jumped or just over, as a player's. */
  jumps: readonly (RoomScoreView | null)[];
  /** One entry per finished hill, as a player's. */
  hillPlaces: readonly (number | null)[];
}

/**
 * The field of a hill that opens, once its first round has started: the free places go to computer jumpers who are not
 * in the room yet, and every computer jumper gets a new form. The talents of a jumper stay, as in a cup.
 */
export function fillField(state: RoomState, secretSeed: RoomDeps["secretSeed"]): RoomState {
  const level = state.computerLevel;
  if (level === null || roundOnHill(state.round) !== 1) return state;
  const taken = new Set(state.computers.map((computer) => computer.person));
  const free = Math.max(0, state.places - state.players.length - state.computers.length);
  const added = Array.from(ROOM_RIVALS.keys())
    .filter((person) => !taken.has(person))
    .slice(0, free);
  const rng = new BorlandRandom(secretSeed());
  const kept = state.computers.map((computer) => ({
    ...computer,
    record: { ...computer.record, ...drawCpuForm(rng) },
    jumps: noJumps(),
  }));
  const hillPlaces = Array.from({ length: finishedHills(state) }, () => null);
  const newcomers = drawCpuJumpers(
    added.map((slot) => ({ slot, level })),
    rng,
  ).flatMap((one) =>
    one.kind === "cpu" ? [{ person: one.slot, record: one.record, jumps: noJumps(), hillPlaces }] : [],
  );
  return { ...state, computers: [...kept, ...newcomers] };
}

/**
 * The room after somebody came in during the competition: when the people and computer jumpers are more than its
 * places, the computer jumper who is last in the cup, then on the running hill, then in the field, gives way. Places
 * already given stay. After the end nobody does: the final table keeps everybody who jumped.
 */
export function withoutSurplusComputer(state: RoomState): RoomState {
  if (state.phase !== "round" && state.phase !== "between") return state;
  if (state.players.length + state.computers.length <= state.places) return state;
  const cup = cupStandingsOf([...state.players, ...state.computers]).slice(state.players.length);
  const [last] = state.computers
    .map((computer, at) => ({
      person: computer.person,
      cupPlace: cup[at]?.cupPlace ?? Number.MAX_SAFE_INTEGER,
      total: hillTotal(computer.jumps),
    }))
    .toReversed()
    .toSorted((a, b) => b.cupPlace - a.cupPlace || a.total - b.total);
  return { ...state, computers: state.computers.filter((computer) => computer.person !== last?.person) };
}

/**
 * When the next computer jumper of the running round jumps; null when none has yet to. While a person holds the round
 * up they come one after another from its start; after that the rest are due at once.
 */
export function computerDueAtMs(state: RoomState): number | null {
  const { phase, round, roundStartedAtMs, computers } = state;
  if (phase !== "round" || roundStartedAtMs === null) return null;
  const waiting = computers.filter((computer) => jumpAt(computer, round) === null).length;
  if (waiting === 0) return null;
  if (!state.players.some((player) => holdsRound(player, round))) return roundStartedAtMs;
  return roundStartedAtMs + ROOM.COMPUTER_FIRST_MS + (computers.length - waiting) * ROOM.COMPUTER_GAP_MS;
}

/** Computes the jump of the next computer jumper when it is due: one a call, as a jump costs processor time. */
export function jumpDueComputer(state: RoomState, deps: RoomDeps): RoomState {
  const dueAtMs = computerDueAtMs(state);
  const next = state.computers.find((computer) => jumpAt(computer, state.round) === null);
  if (dueAtMs === null || deps.nowMs < dueAtMs || next === undefined) return state;
  const score = deps.computerJump(hillOfRound(state, state.round), next.record, deps.secretSeed());
  const at = roundOnHill(state.round) - 1;
  const jumps = next.jumps.map((stored, i) => (i === at ? score : stored));
  return { ...state, computers: state.computers.map((one) => (one === next ? { ...next, jumps } : one)) };
}
