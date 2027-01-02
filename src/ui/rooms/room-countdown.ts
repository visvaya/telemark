import type { RoomView } from "../../multiplayer/room-protocol";
import { ROOMS_TEXT, UI_TEXT } from "../../text/ui-text";

/** The whole seconds from `nowMs` to `endAtMs`: zero once the end has passed, never below it. */
function secondsLeft(endAtMs: number, nowMs: number): number {
  const left = endAtMs - nowMs;
  if (!Number.isFinite(left) || left <= 0) return 0;
  return Math.ceil(left / 1000);
}

/** The countdown of a screen: the words shown for its seconds, "in a moment" at zero. */
function roomCountdown(endAtMs: number, nowMs: number): string {
  const seconds = secondsLeft(endAtMs, nowMs);
  return seconds === 0 ? ROOMS_TEXT.countdown.inMoment : ROOMS_TEXT.countdown.seconds(seconds);
}

/** The countdown of the stage screen, or null when the view has no deadline to count to. */
export function countdownFor(view: RoomView, nowMs: number): string | null {
  if (view.phase === "round") {
    return view.roundEndsAtMs === null ? null : roomCountdown(view.roundEndsAtMs, nowMs);
  }
  if (view.phase === "between") {
    return view.nextRoundAtMs === null ? null : roomCountdown(view.nextRoundAtMs, nowMs);
  }
  return null;
}

/** What the bar says while the round runs: those still jumping and the time left, never "0 players". */
export function waitingBar(jumping: readonly { readonly computer: boolean }[], countdown: string | null): string {
  if (jumping.length === 0) return countdown ?? "";
  // Computer jumpers are no players: with one among them the count is of jumpers.
  const words = jumping.some((one) => one.computer) ? ROOMS_TEXT.wait.jumpers : ROOMS_TEXT.wait.players;
  const players = words(jumping.length);
  return [players, ...(countdown === null ? [] : [countdown])].join(UI_TEXT.punctuation.list);
}
