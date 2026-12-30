import { useEffect, useRef, useState, type RefObject } from "react";
import { lastStartMs, NO_ATTEMPT, startAttempt, type AttemptMemory, type OpenAttempt } from "../challenge/attempt";
import {
  changeName,
  fetchDay,
  forgetDay,
  playerKeyFrom,
  reportUse,
  requestAttempt,
  sendJump,
  type AttemptRef,
  type ClientError,
  type Send,
} from "../challenge/challenge-client";
import { tableWaitMs } from "../challenge/challenge-day";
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
import { asServerKeeps, withAttempt, withoutAttempt, type DayAttempts } from "./challenge-attempts";
import type { ChallengeHooks } from "./challenge-run";
import type { FrameInput } from "../sim/jump-logic";
import { recordingSource, type ReplaySource } from "./jump-replay";
import type { JumpResult } from "./jump-round";
import { useLatest } from "./use-latest";

export const send: Send = async (url, init) => fetch(url, init);

/**
 * Why a jump of the challenge did not start or a name did not change: the server or the network, or the jump before it
 * still waits.
 */
export type StartFailure = ClientError | "pendingFirst";
type Start = { ok: true; value: OpenAttempt } | { ok: false; error: StartFailure };
type ForgetState = "idle" | "busy" | "done" | "failed";

/** A started jump, as its screen needs it. */
export interface ChallengeJumpRef extends AttemptRef {
  seed: number;
  name: string;
  /** When the attempt was asked for, by this device's clock. */
  askedAtMs: number;
  /** How many attempts the server said were left when it started this one. */
  attemptsLeft: number;
}

/** How long another day has to stay chosen before it is asked for: an arrow key held in the calendar passes many. */
const DAY_CHOICE_MS = 200;

type Update = (next: (current: SaveData) => SaveData) => void;
type Keep = (change: (challenge: ChallengeSave) => ChallengeSave) => void;

/** What the last request for a table brought, and the last table any request brought. */
interface Loaded {
  day: string | null;
  version: number;
  error: ClientError | null;
  good: { day: string | null; table: DayTable; atMs: number } | null;
}

/**
 * The table of a day, `null` for today, as last loaded. While another day's is on its way the one before it stays,
 * so that the page keeps its height; `chosen` says the table is of the day asked for. Today's is asked for again
 * when its day ends, and a past day's when its jumps can be watched.
 */
export function useDayTable(day: string | null, key: string | null, revision: number) {
  const [tries, setTries] = useState(0);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const reload = () => setTries((count) => count + 1);
  // Both only grow, so their sum names what the table has to be asked for again.
  const version = revision + tries;
  /** The day chosen last, and whether it has stayed chosen long enough to be asked for. */
  const last = useRef({ day, asked: true });
  useEffect(() => {
    let current = true;
    const asked = last.current.day === day && last.current.asked;
    last.current = { day, asked };
    const timer = setTimeout(
      () => {
        last.current = { day, asked: true };
        void fetchDay(send, day ?? "today", key).then((answer) => {
          if (!current) return;
          const got = answer.ok ? { day, table: answer.value, atMs: Date.now() } : null;
          const error = answer.ok ? null : answer.error;
          setLoaded((before) => ({ day, version, error, good: got ?? before?.good ?? null }));
        });
      },
      asked ? 0 : DAY_CHOICE_MS,
    );
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [day, key, version]);
  const good = loaded?.good ?? null;
  useEffect(() => {
    if (good?.day !== day) return undefined;
    const waitMs = tableWaitMs(good.table, day === null, good.atMs);
    if (waitMs === null) return undefined;
    const timer = setTimeout(() => setTries((count) => count + 1), waitMs);
    return () => clearTimeout(timer);
  }, [day, good]);
  const pending = loaded?.day !== day || loaded.version !== version;
  const error = loaded?.day === day ? loaded.error : null;
  const chosen = good?.day === day;
  const shown = chosen || (pending && error === null) ? good : null;
  return { table: shown?.table ?? null, atMs: shown?.atMs ?? 0, chosen, pending, error, reload };
}

/** Where the sending is, the day of the jump that a result belongs to and when an answer arrived. */
type News = Sending & { day?: string; atMs?: number };

/**
 * Sends the finished jump the device keeps: once the save has been read, when asked for, and again when the network
 * is back.
 */
function useSending(
  saved: RefObject<ChallengeSave | null>,
  known: boolean,
  keep: Keep,
  changed: () => void,
  refused: (jump: AttemptRef) => void,
) {
  const [sending, setSending] = useState<News>({ at: "idle" });
  const inFlight = useRef<Promise<Sending> | null>(null);
  const deliver = async (key: string, jump: PendingJump): Promise<Sending> => {
    setSending({ at: "sending" });
    const next = sendingAfter(await sendJump(send, key, jump));
    if (next.at !== "waiting") keep((challenge) => withoutPendingJump(challenge, jump.attempt));
    setSending({ ...next, day: jump.day, atMs: Date.now() });
    if (next.at === "sent") changed();
    if (next.at === "dropped") refused(jump);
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
  useEffect(() => {
    if (known) void latest.current();
  }, [known, latest]);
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

/** The day looked at and today, kept only for the way back from a replay: from the menu the challenge opens on today. */
function useDayChoice(screenKind: string) {
  /** The past day looked at; null for today. */
  const [day, setDay] = useState<string | null>(null);
  /** Today as the server last named it: the clock of the device can be wrong. */
  const [serverToday, setServerToday] = useState<string | null>(null);
  if (screenKind === "menu" && day !== null) setDay(null);
  if (screenKind === "menu" && serverToday !== null) setServerToday(null);
  return { day, setDay, serverToday, setServerToday };
}

/** How a finished jump of the challenge plays again, from its seed and the input of its frames. */
function replaySourceOf(scored: { seed: number; inputs: readonly FrameInput[]; name: string }): ReplaySource | null {
  try {
    const source = recordingSource({
      seed: scored.seed,
      inputs: scored.inputs,
      pointsRule: "centimetre",
      newRecord: false,
    });
    return { ...source, origin: "original", jumperName: scored.name };
  } catch {
    return null;
  }
}

interface RequestPorts {
  saved: RefObject<ChallengeSave | null>;
  resend: () => Promise<Sending>;
  update: Update;
  keep: Keep;
  changed: () => void;
  memory: RefObject<AttemptMemory>;
  reset: () => void;
  resetForget: () => void;
  setLast: (last: null) => void;
  resetResult: () => void;
  setLapsed: (lapsed: boolean) => void;
}

/** Asking the server for an attempt and for a name, with what is on its way. */
function useChallengeRequests(p: RequestPorts) {
  const { saved, resend, update, keep, changed, reset, resetForget, setLast, resetResult, setLapsed } = p;
  const memory = p.memory;
  const [asking, setAsking] = useState<"start" | "name" | null>(null);
  /** Null when the jump kept from before was refused, which the screen says: the next press starts. */
  const ask = async (today: string, jumper: string): Promise<Start | null> => {
    if (saved.current?.pending) {
      const { at } = await resend();
      if (at === "waiting") return { ok: false, error: "pendingFirst" };
      if (at === "dropped") return null;
    }
    const key = saved.current?.key ?? playerKeyFrom(crypto.getRandomValues(new Uint8Array(32)));
    // The day is kept before the server is asked: an answer that gets lost still leaves a day to delete.
    update((prev) =>
      withChallenge(prev, (challenge) => ({ ...withAttemptDay(withKey(challenge, key), today), name: jumper })),
    );
    setLapsed(false);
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
      setLast(null);
      resetResult();
      reset();
      resetForget();
    }
    return answer;
  };
  const start = async (today: string, jumper: string) => {
    setAsking("start");
    return ask(today, jumper).finally(() => setAsking(null));
  };
  /** Changes the name in today's table; null once it is done. A jump still kept goes first: it brings its own name. */
  const rename = async (today: string, jumper: string): Promise<StartFailure | null> => {
    const key = saved.current?.key;
    if (key === undefined) return "noKey";
    setAsking("name");
    try {
      if (saved.current?.pending && (await resend()).at === "waiting") return "pendingFirst";
      const answer = await changeName(send, key, today, jumper);
      if (!answer.ok) return answer.error;
      keep((challenge) => ({ ...challenge, name: jumper }));
      changed();
      return null;
    } finally {
      setAsking(null);
    }
  };
  return { asking, start, rename };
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
  const dayChoice = useDayChoice(screenKind);
  const [folded, setFolded] = useState({ calendar: false, table: false, data: true });
  /** The name as typed; null until it is, and the stored one shows. */
  const [name, setName] = useState<string | null>(null);
  /** The jump made last, as this device computed it, and what makes it play again. */
  const [last, setLast] = useState<{
    day: string;
    result: JumpResult;
    seed: number;
    inputs: readonly FrameInput[];
    name: string;
  } | null>(null);
  /** Whether the result shown last was left for the day's screen; a new jump brings a new result. */
  const [resultLeft, setResultLeft] = useState(false);
  /** The jumps of each day made on this screen, without those the server refused. */
  const [attempts, setAttempts] = useState<DayAttempts>({});
  /** The jumper of the last attempt stayed on the gate too long. */
  const [lapsed, setLapsed] = useState(false);
  const memory = useRef<AttemptMemory>(NO_ATTEMPT);
  const { sending, resend, reset } = useSending(saved, save.challenge !== null, keep, changed, (jump) =>
    setAttempts((now) => withoutAttempt(now, jump)),
  );
  const { forgetState, forget, resetForget } = useForget(saved, keep, changed);
  const { asking, start, rename } = useChallengeRequests({
    saved,
    resend,
    update,
    keep,
    changed,
    memory,
    reset,
    resetForget,
    setLast,
    resetResult: () => setResultLeft(false),
    setLapsed,
  });
  /** `leave` goes back from the jump to the challenge. */
  const jumpHooks = (
    { seed, attempt, name: jumper, day: jumpDay, askedAtMs, attemptsLeft }: ChallengeJumpRef,
    leave: () => void,
  ): ChallengeHooks => ({
    seed,
    nowMs: Date.now,
    lastStartMs: lastStartMs(askedAtMs),
    onLapsed: () => {
      setLapsed(true);
      leave();
    },
    onUsed: () => {
      memory.current = NO_ATTEMPT;
      const key = saved.current?.key;
      if (key !== undefined) void report(key, { day: jumpDay, attempt }, changed);
    },
    onScored: (scored, inputs) => {
      const result = asServerKeeps(scored);
      const jump = {
        day: jumpDay,
        attempt,
        name: jumper,
        inputs: encodeInputs(inputs),
        revision: CHALLENGE_REVISION,
      };
      setLast({ day: jumpDay, result, seed, inputs, name: jumper });
      setResultLeft(false);
      setAttempts((now) => withAttempt(now, { day: jumpDay, attempt }, attemptsLeft, result));
      keep((challenge) => withPendingJump(challenge, jump));
      void resend(jump);
    },
  });
  return {
    saved: save.challenge,
    revision,
    ...dayChoice,
    folded,
    setFolded,
    name,
    setName,
    last,
    resultLeft,
    dismissResult: () => setResultLeft(true),
    attempts,
    lapsed,
    sending,
    resend,
    asking,
    start,
    rename,
    jumpHooks,
    replaySource: replaySourceOf,
    forgetState,
    forget: async () => {
      // The open attempt goes with the results, as the server would refuse its jump.
      memory.current = NO_ATTEMPT;
      // The field shows the stored name again, which goes with the results.
      setName(null);
      setLast(null);
      setResultLeft(false);
      setAttempts({});
      setLapsed(false);
      reset();
      await forget();
    },
  };
}

export type Challenge = ReturnType<typeof useChallenge>;

/** The last jump when it is of the day asked for, else none. */
export function lastOn(challenge: Challenge, day: string): Challenge["last"] {
  const last = challenge.last;
  return last?.day === day ? last : null;
}
