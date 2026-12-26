import type { Page } from "@playwright/test";
import { STARTED } from "./jump-texts";

/** What the test waits for: the edge `target` metres ahead or less, frame `target` of the simulation, the flight. */
export type Aim = "edge" | "frame" | "flight";

interface FrameGate {
  /** Whether the page stops at the moment aimed at, until the next aim or `letGo`. */
  stops: boolean;
  held: boolean;
  aim: { kind: Aim; target: number } | null;
  /** The aim that counts once the page has announced the start. */
  aimFromStart: FrameGate["aim"];
  /** The moment reached: its frame, or null when the jump ended first; undefined while it is awaited. */
  reached: number | null | undefined;
  look: () => void;
}

declare global {
  var telemarkFrameGate: FrameGate | undefined;
}

const PROBE_POLL_MS = 10;
const PROBE_TIMEOUT_MS = 40_000;

/**
 * Puts a gate on the animation frames of the page. The simulation runs in them, so a page whose frames wait stands
 * still at the moment of the jump the test aimed at, and a press reaches the jump there however long the test runner
 * and the browser take to deliver it. One animation frame runs up to 8 steps of the simulation, so the jump stops up
 * to 7 of them past the aim. Without it a loaded machine made the presses late and the jump
 * a fall. `stops` false only watches, for a measurement of the frames themselves.
 */
export async function gateFrames(page: Page, stops = true): Promise<void> {
  await page.evaluate(
    ([started, stopsAtAim]) => {
      if (globalThis.telemarkFrameGate) return;
      const nativeRequest = globalThis.requestAnimationFrame.bind(globalThis);
      const nativeCancel = globalThis.cancelAnimationFrame.bind(globalThis);
      const waiting = new Map<number, FrameRequestCallback>();
      let lastId = 0;
      const gate: FrameGate = {
        stops: stopsAtAim,
        held: false,
        aim: null,
        aimFromStart: null,
        reached: undefined,
        look() {
          const said = document.querySelector("p[aria-live]")?.textContent ?? null;
          if (gate.aimFromStart !== null && said === started) {
            gate.aim = gate.aimFromStart;
            gate.aimFromStart = null;
          }
          if (gate.aim === null) return;
          const ended = said === null || (said !== "" && said !== started);
          const { kind, target } = gate.aim;
          const probe = globalThis.telemarkJumpProbe;
          const there =
            probe !== undefined &&
            ((kind === "edge" && probe.toEdgeM <= target) ||
              (kind === "frame" && probe.frame >= target) ||
              (kind === "flight" && probe.inFlight));
          if (!ended && !there) return;
          gate.reached = ended ? null : (probe?.frame ?? null);
          gate.held = gate.stops && !ended;
          gate.aim = null;
        },
      };
      const run = (id: number, now: number) => {
        const callback = waiting.get(id);
        if (callback === undefined) return;
        if (gate.held) {
          nativeRequest((later) => run(id, later));
          return;
        }
        waiting.delete(id);
        callback(now);
        gate.look();
      };
      // Ids below zero, so a frame asked for before the gate stood is still cancelled by its own id.
      globalThis.requestAnimationFrame = (callback) => {
        lastId -= 1;
        const id = lastId;
        waiting.set(id, callback);
        nativeRequest((now) => run(id, now));
        return id;
      };
      globalThis.cancelAnimationFrame = (id) => {
        if (!waiting.delete(id)) nativeCancel(id);
      };
      globalThis.telemarkFrameGate = gate;
    },
    [STARTED, stops] as const,
  );
}

/**
 * Set before the start: the coming jump stops at the moment aimed at, also when the test runner stalls between the
 * start and its `runTo`. The jump then stands there until that `runTo` for the same moment, or another, or `letGo`. A
 * start button that a stall holds down until then still spoils the takeoff.
 */
export async function aimBeforeStart(page: Page, kind: Aim, target = 0): Promise<void> {
  await gateFrames(page);
  await page.evaluate(
    ([aimKind, aimTarget]) => {
      if (globalThis.telemarkFrameGate)
        globalThis.telemarkFrameGate.aimFromStart = { kind: aimKind, target: aimTarget };
    },
    [kind, target] as const,
  );
}

/**
 * Lets the jump run to the moment aimed at and stops it there. Returns the frame it stands in, or null once the
 * page says the jump has ended: a press after that goes on to what comes next, so a jump that ended early gets no
 * more.
 */
export async function runTo(page: Page, kind: Aim, target = 0): Promise<number | null> {
  await gateFrames(page);
  await page.evaluate(
    ([aimKind, aimTarget]) => {
      const gate = globalThis.telemarkFrameGate;
      if (!gate) return;
      gate.aim = { kind: aimKind, target: aimTarget };
      gate.aimFromStart = null;
      gate.reached = undefined;
      gate.held = false;
      // Looked at before another frame runs: the jump may stand at this moment already.
      gate.look();
    },
    [kind, target] as const,
  );
  const handle = await page.waitForFunction(
    () => {
      // Also looked at here: a screen that was left draws no more frames.
      globalThis.telemarkFrameGate?.look();
      const reached = globalThis.telemarkFrameGate?.reached;
      return reached === undefined ? false : { frame: reached };
    },
    undefined,
    // On a timer, not on animation frames, which wait at the gate.
    { polling: PROBE_POLL_MS, timeout: PROBE_TIMEOUT_MS },
  );
  const moment = await handle.jsonValue();
  return moment === false ? null : moment.frame;
}

/** Lets the jump run on by itself, once nothing more has to come in a given frame. */
export async function letGo(page: Page): Promise<void> {
  await page.evaluate(() => {
    if (globalThis.telemarkFrameGate) globalThis.telemarkFrameGate.held = false;
  });
}
