import type { ReactElement } from "react";
import { challengeHill } from "../../challenge/jump-check";
import type { HillChoice } from "../../game/hill-choice";
import type { ConnectionPhase } from "../../multiplayer/room-connection";
import type { RoomPlayerView, RoomRefusal, RoomScoreView, RoomView } from "../../multiplayer/room-protocol";
import { lastJumpStartMs } from "../../multiplayer/room-rules";
import { roundOnHill, roundsInAll } from "../../multiplayer/room-schedule";
import { ROOMS_TEXT, UI_TEXT } from "../../text/ui-text";
import type { BackAction } from "../back-action";
import type { JumpHooks } from "../challenge-run";
import type { JumpView } from "../challenge-exit";

/** What a room knows of the jump on this device: its seed and round, leaving the gate and going on. */
export interface OwnJump {
  readonly seed: number;
  readonly round: number;
  readonly endsAtMs: number;
  /** The jumper left the gate. */
  readonly leftGate: boolean;
  /** The player went on from the jump or the time on the gate was over. */
  readonly done: boolean;
  /** A text field had the focus when the jump opened. */
  readonly typed?: boolean;
}

/** The whole seconds left to start the jump, or null once the time is over, as the jump lapses. */
export const gateSecondsLeft = (lastStartMs: number, nowMs: number): number | null =>
  nowMs > lastStartMs ? null : Math.ceil((lastStartMs - nowMs) / 1000);

/** The seconds a screen reader is told: those at the gate's entry, then those at 15 s, and nothing between. */
export const gateSaid = (said: number | null, left: number): number =>
  said === null || (said > 15 && left <= 15) ? left : said;

/**
 * A key at `atMs` while the typing before the jump goes on: when it now ends, at `latestMs` at the latest, or null for
 * a key of the game.
 */
export const typingGoesOnUntil = (until: number, atMs: number, latestMs: number): number | null =>
  atMs < until ? Math.min(atMs + 1000, latestMs) : null;

/** A line the room screen shows about the last jump. */
export type RoomJumpNotice =
  | { readonly kind: "timeOver" }
  | { readonly kind: "roundEnded" }
  | { readonly kind: "notCounted" }
  | { readonly kind: "fromRound"; readonly round: number }
  | { readonly kind: "fromNextHill" }
  | { readonly kind: "fromRematch" }
  | { readonly kind: "reload" };

/** A jump the room shows: its hill, seed and round, and the last moment it may start. */
export interface JumpPlan {
  readonly screen: "jump";
  readonly key: string;
  readonly hill: HillChoice;
  readonly seed: number;
  readonly round: number;
  readonly lastStartMs: number;
  /** The jump already on this device goes on; false for a jump that starts now. */
  readonly continued: boolean;
}

/** The screen the room shows: ended, waiting, the jump, or the room. */
export type RoomJumpPlan =
  | { readonly screen: "ended" }
  | { readonly screen: "waiting" }
  | { readonly screen: "room"; readonly notices: readonly RoomJumpNotice[] }
  | JumpPlan;

/** What the room screen shows of its connection: the phase and the latest view. */
export interface RoomScene {
  readonly phase: ConnectionPhase;
  readonly view: RoomView | null;
}

const room = (...notices: RoomJumpNotice[]): RoomJumpPlan => ({ screen: "room", notices });

/** The score of a round of the hill the view shows. */
const ownScoreOf = (own: RoomPlayerView | null, round: number): RoomScoreView | null =>
  own === null ? null : (own.scores[roundOnHill(round) - 1] ?? null);

const jumpPlan = (
  hill: HillChoice,
  seed: number,
  round: number,
  lastStartMs: number,
  continued: boolean,
): RoomJumpPlan => ({
  screen: "jump",
  key: `${round}:${seed}`,
  hill,
  seed,
  round,
  lastStartMs,
  continued,
});

/**
 * The screen the room shows for the latest connection state and the jump on this device, with the lines the room
 * screen says about it. Reconnecting keeps the screen it gave before, since the view stays as it was.
 */
export function roomJumpPlan(scene: RoomScene, ownJump: OwnJump | null): RoomJumpPlan {
  if (scene.phase === "ended") return { screen: "ended" };
  const view = scene.view;
  if (view === null) return { screen: "waiting" };
  const own = view.players.find((player) => player.own) ?? null;
  return view.phase === "round" ? planInRound(view, ownJump, own) : planOutsideRound(view, ownJump, own);
}

/** The line about a jump the server refused to count, said again with the reason while it is of the round shown. */
export function jumpRefusalLine(
  refusal: { readonly reason: RoomRefusal } | null,
  ownJump: OwnJump | null,
  view: RoomView | null,
): string | null {
  if (ownJump?.leftGate !== true || view === null) return null;
  if (ownJump.round !== view.round) return null;
  if (refusal?.reason !== "tooFast" && refusal?.reason !== "badInputs") return null;
  return `${ROOMS_TEXT.jump.notCounted}${UI_TEXT.punctuation.sentenceGap}${ROOMS_TEXT.endReasons[refusal.reason]}`;
}

function noticeText(notice: RoomJumpNotice): string {
  if (notice.kind === "timeOver") return ROOMS_TEXT.jump.timeOver;
  if (notice.kind === "roundEnded") return ROOMS_TEXT.jump.roundEnded;
  if (notice.kind === "notCounted") return ROOMS_TEXT.jump.notCounted;
  if (notice.kind === "reload") return ROOMS_TEXT.jump.reload;
  if (notice.kind === "fromRematch") return ROOMS_TEXT.jump.fromRematch;
  if (notice.kind === "fromNextHill") return ROOMS_TEXT.series.fromNextHill;
  return ROOMS_TEXT.jump.fromRound(notice.round);
}

/**
 * The full list of lines about the last jump. When the server refused the jump and its reason is known, the
 * general line that it did not count gives way to the line with the reason, said once.
 */
export function jumpNoticeLines(
  notices: readonly RoomJumpNotice[],
  refusal: { readonly reason: RoomRefusal } | null,
  ownJump: OwnJump | null,
  view: RoomView | null,
): string[] {
  const reason = jumpRefusalLine(refusal, ownJump, view);
  const lines = notices.filter((notice) => reason === null || notice.kind !== "notCounted").map(noticeText);
  return reason === null ? lines : [...lines, reason];
}

/** The plan between rounds or after the room finished: a jump in the air goes on, one still on the gate does not. */
function planOutsideRound(view: RoomView, ownJump: OwnJump | null, own: RoomPlayerView | null): RoomJumpPlan {
  if (ownJump === null || ownJump.round !== view.round) return room();
  if (!ownJump.done) {
    if (!ownJump.leftGate) return room({ kind: "timeOver" });
    const hill = challengeHill(view.hillId);
    if (hill === null) return room({ kind: "reload" });
    return jumpPlan(hill, ownJump.seed, ownJump.round, lastJumpStartMs(ownJump.endsAtMs), true);
  }
  if (view.phase !== "between" && view.phase !== "finished") return room();
  if (ownScoreOf(own, ownJump.round) !== null) return room();
  // A jump that lapsed on the gate was never sent, so only its time is over.
  return ownJump.leftGate ? room({ kind: "roundEnded" }, { kind: "notCounted" }) : room({ kind: "timeOver" });
}

/** The plan while a round runs: who takes part, the hill, the score, the time left and the jump of this seed. */
function planInRound(view: RoomView, ownJump: OwnJump | null, own: RoomPlayerView | null): RoomJumpPlan {
  const round = view.round;
  if (own === null) return room();
  if (own.joinsFromRound > round) {
    if (own.joinsFromRound > roundsInAll(view)) return room({ kind: "fromRematch" });
    // A player who comes later jumps from the next round, whose number counts on its hill.
    const onHill = roundOnHill(own.joinsFromRound);
    return room(onHill === 1 ? { kind: "fromNextHill" } : { kind: "fromRound", round: onHill });
  }
  const seed = view.seed;
  if (seed === null) return room();
  const hill = challengeHill(view.hillId);
  if (hill === null) return room({ kind: "reload" });
  const same = ownJump?.round === round && ownJump.seed === seed ? ownJump : null;
  if (same !== null && !same.done) {
    if (same.leftGate) return jumpPlan(hill, seed, round, lastJumpStartMs(same.endsAtMs), true);
    const endsAtMs = view.roundEndsAtMs ?? same.endsAtMs;
    if (view.roundEndsAtMs !== null && view.nowMs >= lastJumpStartMs(view.roundEndsAtMs)) {
      return room({ kind: "timeOver" });
    }
    return jumpPlan(hill, seed, round, lastJumpStartMs(endsAtMs), true);
  }
  if (same !== null) return same.leftGate ? room() : room({ kind: "timeOver" });
  if (ownScoreOf(own, round) !== null) return room();
  if (view.roundEndsAtMs === null) return room();
  if (view.nowMs >= lastJumpStartMs(view.roundEndsAtMs)) return room({ kind: "timeOver" });
  return jumpPlan(hill, seed, round, lastJumpStartMs(view.roundEndsAtMs), false);
}

/** How another player stands in a live row of the jump. */
type LivePlateState = "gate" | "flying" | "distance" | "offline";

/** One row of the plate over the picture of a jump of a room. */
export interface LivePlateRow {
  readonly id: string;
  readonly name: string;
  readonly number: number;
  readonly state: LivePlateState;
  readonly distanceM: number | null;
  readonly fell: boolean;
}

const signatureOf = (row: Omit<LivePlateRow, "id" | "name">): string =>
  `${row.state}:${row.distanceM ?? ""}:${row.fell ? "1" : "0"}`;

/** A player's state in the plate: their distance once scored, then their connection and what they do. */
function liveRowOf(player: RoomPlayerView, view: RoomView): LivePlateRow {
  const score = player.scores[roundOnHill(view.round) - 1] ?? null;
  const base = { id: player.id, name: player.name, number: player.number };
  if (score !== null) {
    return { ...base, state: "distance", distanceM: score.distanceM, fell: score.fell };
  }
  if (!player.connected) return { ...base, state: "offline", distanceM: null, fell: false };
  if (player.phase === "flying") return { ...base, state: "flying", distanceM: null, fell: false };
  return { ...base, state: "gate", distanceM: null, fell: false };
}

/**
 * The rows of the plate, most recent change first: players whose state changed in this view come before the
 * others, which keep the order they had; with no rows before, the order of the view is kept.
 */
export function livePlateRows(previous: readonly LivePlateRow[], view: RoomView): LivePlateRow[] {
  const current = view.players
    .filter((player) => !player.own && player.joinsFromRound <= view.round)
    .map((player) => liveRowOf(player, view));
  const before = new Map(previous.map((row, index) => [row.id, { row, index }]));
  const changed: LivePlateRow[] = [];
  const unchanged: { row: LivePlateRow; index: number }[] = [];
  for (const row of current) {
    const old = before.get(row.id);
    if (old === undefined || signatureOf(old.row) !== signatureOf(row)) changed.push(row);
    else unchanged.push({ row, index: old.index });
  }
  unchanged.sort((a, b) => a.index - b.index);
  return [...changed, ...unchanged.map((entry) => entry.row)];
}

/** What a jump screen drawn by the application gets from a room. */
export interface RoomJumpInput {
  readonly key: string;
  readonly hill: HillChoice;
  readonly hooks: JumpHooks;
  readonly view: JumpView;
  readonly covered: boolean;
  readonly setEscapeAction: (action: BackAction | null) => void;
}

/** Draws a jump screen from what a room knows, with the records, settings and sounds the application holds. */
export type DrawRoomJump = (input: RoomJumpInput) => ReactElement;
