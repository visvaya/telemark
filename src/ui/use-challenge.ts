import { useEffect, useRef, useState, type RefObject } from "react";
import { NO_ATTEMPT, startAttempt, type AttemptMemory, type OpenAttempt } from "../challenge/attempt";
import {
  fetchDay,
  forgetDay,
  playerKeyFrom,
  reportUse,
  requestAttempt,
  sendJump,
  type Answer,
  type AttemptRef,
  type ClientError,
  type Send,
} from "../challenge/challenge-client";
import { CHALLENGE_REVISION } from "../challenge/challenge-rules";
import type { DayTable } from "../challenge/protocol";
import { reportRetryDelayMs, sendingAfter, type Sending } from "../challenge/sending";
import {
  withAttemptDay,
  withChallengeForgotten,
  withKey,
  withoutChallengeDay,
  withoutPendingJump,
  withPendingJump,
  type ChallengeSave,
  type PendingJump,
} from "../storage/challenge-save";
import { encodeInputs } from "../storage/input-codec";
import { withChallenge, type SaveData } from "../storage/save-data";
import type { ChallengeHooks } from "./challenge-run";
import type { JumpResult } from "./jump-round";
import { useLatest } from "./use-latest";

export const send: Send = async (url, init) => fetch(url, init);

/** Why a jump of the challenge did not start: the server or the network, or the jump before it still waits. */
export type StartFailure = ClientError | "pendingFirst";
type Start = { ok: true; value: OpenAttempt } | { ok: false; error: StartFailure };
type ForgetState = "idle" | "busy" | "done" | "failed";

/** A started jump, as its screen needs it. */
export interface ChallengeJumpRef extends AttemptRef {
  seed: number;
  name: string;
}

type Update = (next: (current: SaveData) => SaveData) => void;
type Keep = (change: (challenge: ChallengeSave) => ChallengeSave) => void;

/** The shortest wait before asking for the day that should have begun, so that a fast clock asks no faster. */
const ROLLOVER_MIN_WAIT_MS = 60_000;

/** What the last request for a table brought, and when. */
interface LoadedTable {
  day: string | null;
  version: number;
  answer: Answer<DayTable>;
  atMs: number;
}

/**
 * The table of a day, `null` for today, as last loaded; null while another day's is on its way. Today's is asked
 * for again when its day ends.
 */
export function useDayTable(day: string | null, key: string | null, revision: number) {
  const [tries, setTries] = useState(0);
  const [loaded, setLoaded] = useState<LoadedTable | null>(null);
  const reload = () => setTries((count) => count + 1);
  // Both only grow, so their sum names what the table has to be asked for again.
  const version = revision + tries;
  useEffect(() => {
    let current = true;
    void fetchDay(send, day ?? "today", key).then((answer) => {
      if (current) setLoaded({ day, version, answer, atMs: Date.now() });
    });
    return () => {
      current = false;
    };
  }, [day, key, version]);
  const shown = loaded?.day === day ? loaded : null;
  useEffect(() => {
    if (day !== null || shown?.answer.ok !== true) return undefined;
    const untilEndMs = shown.answer.value.endsAtMs - shown.atMs;
    const timer = setTimeout(() => setTries((count) => count + 1), Math.max(untilEndMs, ROLLOVER_MIN_WAIT_MS));
    return () => clearTimeout(timer);
  }, [day, shown]);
  return { answer: shown?.answer ?? null, atMs: shown?.atMs ?? 0, reload };
}

/** Sends the finished jump the device keeps: once when asked for, and again when the network is back. */
function useSending(saved: RefObject<ChallengeSave | null>, keep: Keep, changed: () => void) {
  const [sending, setSending] = useState<Sending>({ at: "idle" });
  const inFlight = useRef<Promise<Sending> | null>(null);
  const deliver = async (key: string, jump: PendingJump): Promise<Sending> => {
    setSending({ at: "sending" });
    const next = sendingAfter(await sendJump(send, key, jump));
    if (next.at !== "waiting") keep((challenge) => withoutPendingJump(challenge, jump.attempt));
    setSending(next);
    if (next.at === "sent") changed();
    return next;
  };
  const resend = async (jump = saved.current?.pending): Promise<Sending> => {
    const key = saved.current?.key;
    if (inFlight.current === null) {
      if (!jump || key === undefined) return { at: "idle" };
      inFlight.current = deliver(key, jump).finally(() => {
        inFlight.current = null;
      });
    }
    return inFlight.current;
  };
  const latest = useLatest(resend);
  useEffect(() => {
    const onOnline = () => void latest.current();
    globalThis.addEventListener("online", onOnline);
    return () => globalThis.removeEventListener("online", onOnline);
  }, [latest]);
  return { sending, resend, reset: () => setSending({ at: "idle" }) };
}

/** Tells the server that an attempt is used, again after a failure that can pass. */
async function report(key: string, ref: AttemptRef, told: () => void, failures = 0): Promise<void> {
  const answer = await reportUse(send, key, ref);
  const delay = reportRetryDelayMs(answer, failures);
  if (answer.ok) told();
  else if (delay !== null) setTimeout(() => void report(key, ref, told, failures + 1), delay);
}

/** Clears the days one after another, as the server takes one in a request; false at the first it does not confirm. */
async function forgetDays(key: string, days: readonly string[], cleared: (day: string) => void): Promise<boolean> {
  const [day, ...rest] = days;
  if (day === undefined) return true;
  const answer = await forgetDay(send, key, day);
  if (!answer.ok && answer.error !== "notFound") return false;
  cleared(day);
  return forgetDays(key, rest, cleared);
}

/** Removes the player's results; the days the server has not confirmed stay for another try. */
function useForget(saved: RefObject<ChallengeSave | null>, keep: Keep, changed: () => void) {
  const [state, setState] = useState<ForgetState>("idle");
  const forget = async () => {
    const kept = saved.current;
    if (kept === null || state === "busy") return;
    setState("busy");
    keep(withChallengeForgotten);
    const all = await forgetDays(kept.key, kept.days, (day) =>
      keep((challenge) => withoutChallengeDay(challenge, day)),
    );
    setState(all ? "done" : "failed");
    changed();
  };
  return { forgetState: state, forget, resetForget: () => setState("idle") };
}

/**
 * The daily challenge for as long as the game is open: what its screen shows, the attempt left open, the jump on
 * its way to the server and the removal of the player's results. What outlives the page is in the save.
 */
export function useChallenge(save: SaveData, update: Update, screenKind: string) {
  const saved = useLatest(save.challenge);
  const keep: Keep = (change) => update((prev) => withChallenge(prev, (challenge) => challenge && change(challenge)));
  /** Moves on with everything that changes a table. */
  const [revision, setRevision] = useState(0);
  const changed = () => setRevision((count) => count + 1);
  /** The past day looked at; null for today. */
  const [day, setDay] = useState<string | null>(null);
  // From the menu the challenge opens on today; a day looked at is kept only for the way back from a replay.
  if (screenKind === "menu" && day !== null) setDay(null);
  const [folded, setFolded] = useState(false);
  /** The name as typed; null until it is, and the stored one shows. */
  const [name, setName] = useState<string | null>(null);
  /** The jump made last, as this device computed it. */
  const [last, setLast] = useState<JumpResult | null>(null);
  const memory = useRef<AttemptMemory>(NO_ATTEMPT);
  const { sending, resend, reset } = useSending(saved, keep, changed);
  const { forgetState, forget, resetForget } = useForget(saved, keep, changed);

  const start = async (today: string, jumper: string): Promise<Start> => {
    if (saved.current?.pending && (await resend()).at === "waiting") return { ok: false, error: "pendingFirst" };
    const key = saved.current?.key ?? playerKeyFrom(crypto.getRandomValues(new Uint8Array(32)));
    update((prev) => withChallenge(prev, (challenge) => ({ ...withKey(challenge, key), name: jumper })));
    const answer = await startAttempt(today, {
      nowMs: Date.now,
      newId: () => crypto.randomUUID(),
      memory: () => memory.current,
      remember: (next) => {
        memory.current = next;
      },
      request: (ref) => requestAttempt(send, key, ref),
    });
    if (answer.ok) {
      keep((challenge) => withAttemptDay(challenge, today));
      setLast(null);
      reset();
      resetForget();
    }
    return answer;
  };
  const jumpHooks = ({ seed, attempt, name: jumper, day: jumpDay }: ChallengeJumpRef): ChallengeHooks => ({
    seed,
    onUsed: () => {
      memory.current = NO_ATTEMPT;
      const key = saved.current?.key;
      if (key !== undefined) void report(key, { day: jumpDay, attempt }, changed);
    },
    onScored: (result, inputs) => {
      const jump = {
        day: jumpDay,
        attempt,
        name: jumper,
        inputs: encodeInputs(inputs),
        revision: CHALLENGE_REVISION,
      };
      setLast(result);
      keep((challenge) => withPendingJump(challenge, jump));
      void resend(jump);
    },
  });
  return {
    saved: save.challenge,
    revision,
    day,
    setDay,
    folded,
    setFolded,
    name,
    setName,
    last,
    sending,
    resend,
    start,
    jumpHooks,
    forgetState,
    forget: async () => {
      // The field shows the stored name again, which goes with the results.
      setName(null);
      setLast(null);
      reset();
      await forget();
    },
  };
}

export type Challenge = ReturnType<typeof useChallenge>;
