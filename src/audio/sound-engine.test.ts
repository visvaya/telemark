import { describe, expect, it } from "vitest";
import {
  createSoundEngine,
  type BufferLike,
  type ContextLike,
  type FilterLike,
  type GainLike,
  type NodeLike,
  type OscillatorLike,
  type ParamLike,
  type SourceLike,
} from "./sound-engine";
import { soundMix } from "./sound-mix";

/** Records what the engine asks of Web Audio. */
interface FakeParam extends ParamLike {
  readonly target: number;
  /** Whether the last change was set at once rather than followed or ramped to. */
  readonly set: boolean;
}

function fakeParam(): FakeParam {
  let target = 0;
  let set = false;
  const follow = (v: number): void => {
    target = v;
    set = false;
  };
  return {
    get target() {
      return target;
    },
    get set() {
      return set;
    },
    setValueAtTime: (v: number) => {
      target = v;
      set = true;
    },
    linearRampToValueAtTime: follow,
    exponentialRampToValueAtTime: follow,
    setTargetAtTime: follow,
  };
}

interface FakeGain extends GainLike {
  readonly gain: FakeParam;
}

interface FakeContext extends ContextLike {
  currentTime: number;
  readonly resumed: number;
  readonly suspended: number;
  readonly closed: boolean;
  readonly started: number;
  readonly oscillators: number;
  readonly gains: readonly FakeGain[];
}

/**
 * `startState` is the state a new context has: "suspended" where the page has not been touched yet, "running"
 * where the browser lets audio start without a gesture. A suspend takes effect only when `settle` is true,
 * as a real one does a moment later. `refusals` is how many resumes the browser refuses first, as one that wants a
 * gesture on the screen itself would. The test moves its clock.
 */
function fakeContext({ startState = "suspended", settle = true, refusals = 0 } = {}): FakeContext {
  let refused = 0;
  let state = startState;
  let resumed = 0;
  let suspended = 0;
  let closed = false;
  let started = 0;
  let oscillators = 0;
  const destination: NodeLike = { connect: () => undefined };
  const gains: FakeGain[] = [];
  return {
    currentTime: 1,
    sampleRate: 8000,
    destination,
    gains,
    get state() {
      return state;
    },
    get resumed() {
      return resumed;
    },
    get suspended() {
      return suspended;
    },
    get closed() {
      return closed;
    },
    get started() {
      return started;
    },
    get oscillators() {
      return oscillators;
    },
    createGain(): GainLike {
      const g = { gain: fakeParam(), connect: () => undefined };
      gains.push(g);
      return g;
    },
    createBiquadFilter(): FilterLike {
      return { type: "lowpass", frequency: fakeParam(), Q: fakeParam(), connect: () => undefined };
    },
    createBufferSource(): SourceLike {
      return {
        buffer: null,
        loop: false,
        playbackRate: fakeParam(),
        connect: () => undefined,
        start: () => {
          started++;
        },
        stop: () => undefined,
      };
    },
    createOscillator(): OscillatorLike {
      oscillators++;
      return {
        type: "sine",
        frequency: fakeParam(),
        connect: () => undefined,
        start: () => undefined,
        stop: () => undefined,
      };
    },
    createBuffer(_channels: number, length: number): BufferLike {
      const data = new Float32Array(length);
      return { getChannelData: () => data };
    },
    resume() {
      resumed++;
      if (refused < refusals) {
        refused++;
        return Promise.resolve();
      }
      state = "running";
      return Promise.resolve();
    },
    suspend() {
      suspended++;
      if (settle) state = "suspended";
      return Promise.resolve();
    },
    close() {
      closed = true;
      return Promise.resolve();
    },
  };
}

const gainOf = (g: FakeGain | undefined) => g?.gain.target ?? NaN;

/** An engine on contexts of its own making, with the time of the page the test moves. */
function engineOfContexts(...options: Parameters<typeof fakeContext>) {
  const contexts: FakeContext[] = [];
  const page = { nowMs: 0 };
  const engine = createSoundEngine(
    () => {
      const fake = fakeContext(...options);
      contexts.push(fake);
      return fake;
    },
    () => false,
    () => page.nowMs,
  );
  /** Time passes; the clock of the latest context runs along only when `clockRuns`. */
  const pass = (ms: number, clockRuns: boolean) => {
    page.nowMs += ms;
    const latest = contexts.at(-1);
    if (latest && clockRuns) latest.currentTime += ms / 1000;
  };
  return { engine, contexts, pass };
}

describe("sound engine", () => {
  it("stays silent until a gesture unlocks it, then starts the continuous layers once", () => {
    const fake = fakeContext();
    let made = 0;
    const engine = createSoundEngine(() => {
      made++;
      return fake;
    });
    engine.play("start");
    engine.update(
      soundMix({ airborne: false, onTrack: true, groundSpeedMPerS: 20, airSpeedMPerS: 0, windMPerS: 2, paused: false }),
    );
    expect(made).toBe(0);
    engine.unlock();
    engine.unlock();
    expect(made).toBe(1);
    expect(fake.resumed).toBe(1);
    // Rumble, skis, air, whistle and wind loop from the start (made louder or quieter afterwards), plus one silent tick
    // that unlocks iOS; once running, further gestures start nothing.
    expect(fake.started).toBe(6);
  });

  it("is prepared before any gesture, so that a gesture only resumes it", () => {
    const fake = fakeContext();
    let made = 0;
    const engine = createSoundEngine(() => {
      made++;
      return fake;
    });
    engine.prepare();
    // The context and the continuous layers exist, still silent.
    expect(made).toBe(1);
    expect(fake.started).toBe(5);
    expect(fake.resumed).toBe(0);
    engine.unlock();
    expect(made).toBe(1);
    expect(fake.resumed).toBe(1);
    expect(fake.started).toBe(6);
  });

  it("on a page not touched before, keeps a context that the browser started on its own silent until a gesture", () => {
    const fake = fakeContext({ startState: "running" });
    const engine = createSoundEngine(
      () => fake,
      () => false,
    );
    engine.prepare();
    expect(fake.suspended).toBe(1);
    expect(fake.state).toBe("suspended");
    engine.unlock();
    expect(fake.state).toBe("running");
  });

  it("starts at once where the page has been touched before, so the first sounds of a screen are heard", async () => {
    const fake = fakeContext();
    const engine = createSoundEngine(
      () => fake,
      () => true,
    );
    engine.prepare();
    expect(fake.suspended).toBe(0);
    expect(fake.resumed).toBe(1);
    await Promise.resolve();
    expect(engine.output()?.context).toBe(fake);
  });

  it("gives no output while a browser refuses to start it without a gesture on the screen, then resumes on one", async () => {
    const fake = fakeContext({ refusals: 1 });
    const engine = createSoundEngine(
      () => fake,
      () => true,
    );
    engine.prepare();
    await Promise.resolve();
    // Sounds asked for now would wait and play late, at the gesture; without an output they are not kept.
    expect(fake.state).toBe("suspended");
    expect(engine.output()).toBeNull();
    engine.unlock();
    expect(fake.resumed).toBe(2);
    expect(fake.state).toBe("running");
    expect(engine.output()?.context).toBe(fake);
  });

  it("gives other sounds its output only once a gesture has asked the context to start", () => {
    const fake = fakeContext({ settle: false });
    const engine = createSoundEngine(() => fake);
    engine.prepare();
    expect(engine.output()).toBeNull();
    engine.unlock();
    expect(engine.output()?.context).toBe(fake);
  });

  it("asks a context that has not started yet to stay suspended: some browsers start it a moment later", () => {
    const fake = fakeContext();
    const engine = createSoundEngine(() => fake);
    engine.prepare();
    expect(fake.suspended).toBe(1);
    engine.unlock();
    expect(fake.resumed).toBe(1);
  });

  it("stops while the page is hidden and goes on when it is back, once a gesture has started it", () => {
    const fake = fakeContext();
    const engine = createSoundEngine(() => fake);
    engine.prepare();
    // Hidden before any gesture: suspended, and back in view it still waits for a gesture.
    engine.setHidden(true);
    engine.setHidden(false);
    expect(fake.resumed).toBe(0);
    engine.unlock();
    expect(fake.state).toBe("running");
    engine.setHidden(true);
    expect(fake.state).toBe("suspended");
    engine.setHidden(false);
    expect(fake.state).toBe("running");
  });

  it("replaces at a gesture a context that came back saying it runs while its clock stands still", () => {
    const { engine, contexts, pass } = engineOfContexts();
    engine.setVolume(0.5);
    engine.unlock();
    pass(5000, true);
    engine.setHidden(true);
    pass(5000, false);
    engine.setHidden(false);
    // A touch right after the return: the clock may only be about to start.
    pass(100, false);
    engine.unlock();
    expect(contexts).toHaveLength(1);
    pass(1000, false);
    engine.unlock();
    expect(contexts.map((c) => [c.closed, c.state])).toEqual([
      [true, "running"],
      [false, "running"],
    ]);
    expect(engine.output()?.context).toBe(contexts[1]);
    expect(gainOf(contexts[1]?.gains[0])).toBe(0.5);
    // The new one runs, so the next gestures leave it alone.
    pass(1000, true);
    engine.unlock();
    pass(1000, true);
    engine.unlock();
    expect(contexts).toHaveLength(2);
  });

  it("replaces a stuck context at the first gesture when that comes a while after the return", () => {
    const { engine, contexts, pass } = engineOfContexts();
    engine.unlock();
    pass(5000, true);
    engine.setHidden(true);
    engine.setHidden(false);
    pass(1000, false);
    engine.unlock();
    expect(contexts).toHaveLength(2);
  });

  it("replaces a context that a gesture could not resume at a later gesture, not at the same one", () => {
    const { engine, contexts, pass } = engineOfContexts({ refusals: Number.POSITIVE_INFINITY, startState: "running" });
    engine.unlock();
    pass(5000, true);
    engine.setHidden(true);
    engine.setHidden(false);
    pass(5000, false);
    // The first touch after the return asks the context to resume, with every event it brings.
    engine.unlock();
    pass(300, false);
    engine.unlock();
    expect(contexts).toHaveLength(1);
    // Quick taps do not start the wait over.
    pass(300, false);
    engine.unlock();
    expect(contexts).toHaveLength(2);
  });

  it("leaves alone a context that has never run: there the browser waits for its gesture", () => {
    const { engine, contexts, pass } = engineOfContexts({ refusals: Number.POSITIVE_INFINITY });
    engine.prepare();
    for (const c of contexts) c.currentTime = 0;
    for (let touch = 0; touch < 3; touch++) {
      engine.unlock();
      pass(1000, false);
    }
    expect(contexts).toHaveLength(1);
  });

  it("resumes at the first gesture even while its suspend has not taken effect yet", () => {
    const fake = fakeContext({ startState: "running", settle: false });
    const engine = createSoundEngine(() => fake);
    engine.prepare();
    expect(fake.state).toBe("running");
    engine.unlock();
    expect(fake.resumed).toBe(1);
    // Once resumed and running, further gestures leave it alone.
    engine.unlock();
    expect(fake.resumed).toBe(1);
  });

  it("is switched off at once while its context has not started, not faded out from the first sound on", () => {
    const fake = fakeContext();
    const engine = createSoundEngine(() => fake);
    engine.prepare();
    // A saved choice arrives right after the screen opens: the stopped clock of the context would hold a fade.
    engine.setVolume(0);
    expect(gainOf(fake.gains[0])).toBe(0);
    expect(fake.gains[0]?.gain.set).toBe(true);
    engine.unlock();
    engine.setVolume(1);
    expect(gainOf(fake.gains[0])).toBe(1);
    // Once it runs, the switch fades, as before.
    expect(fake.gains[0]?.gain.set).toBe(false);
  });

  it("follows the mix and plays cues only while enabled", () => {
    const fake = fakeContext();
    const engine = createSoundEngine(() => fake);
    engine.unlock();
    // Gains: master, the ground layers' shared gain, the depth of its flutter, then one per layer (rumble, skis,
    // air, wind).
    engine.update(
      soundMix({ airborne: false, onTrack: true, groundSpeedMPerS: 20, airSpeedMPerS: 0, windMPerS: 2, paused: false }),
    );
    expect(gainOf(fake.gains[2])).toBeGreaterThan(0);
    expect(gainOf(fake.gains[1])).toBeLessThan(1);
    expect(gainOf(fake.gains[3])).toBeGreaterThan(0);
    expect(gainOf(fake.gains[4])).toBeGreaterThan(0);
    expect(gainOf(fake.gains[5])).toBe(0);
    // On the snow of the outrun the flutter stops.
    engine.update(
      soundMix({
        airborne: false,
        onTrack: false,
        groundSpeedMPerS: 20,
        airSpeedMPerS: 0,
        windMPerS: 2,
        paused: false,
      }),
    );
    expect(gainOf(fake.gains[2])).toBe(0);
    expect(gainOf(fake.gains[1])).toBe(1);
    engine.play("landing");
    const afterLanding = fake.oscillators;
    expect(afterLanding).toBeGreaterThan(0);
    engine.setVolume(0.4);
    expect(gainOf(fake.gains[0])).toBe(0.4);
    engine.setVolume(0);
    expect(gainOf(fake.gains[0])).toBe(0);
    engine.play("record");
    expect(fake.oscillators).toBe(afterLanding);
    engine.dispose();
    expect(fake.closed).toBe(true);
  });

  it("has a sound for every cue but the takeoff, which is only felt", () => {
    const cues = [
      "start",
      "push",
      "greenLight",
      "secondTouch",
      "crashContact",
      "closing",
      "menuClick",
      "menuHover",
      "takeoff",
      "landing",
      "crash",
      "greenFlash",
      "greenFlashAgain",
      "disqualified",
      "noteCounted",
      "noteDropped",
      "record",
    ] as const;
    const silent = cues.filter((cue) => {
      const fake = fakeContext();
      const engine = createSoundEngine(() => fake);
      engine.unlock();
      const before = fake.started + fake.oscillators;
      engine.play(cue);
      return fake.started + fake.oscillators === before;
    });
    expect(silent).toEqual(["takeoff"]);
  });

  it("does nothing where the browser has no Web Audio", () => {
    const engine = createSoundEngine(() => null);
    expect(() => {
      engine.prepare();
      engine.unlock();
      engine.play("crash");
      engine.update(
        soundMix({
          airborne: true,
          onTrack: false,
          groundSpeedMPerS: 0,
          airSpeedMPerS: 25,
          windMPerS: 3,
          paused: false,
        }),
      );
      engine.dispose();
    }).not.toThrow();
  });
});
