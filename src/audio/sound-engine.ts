import type { Layer, Mix, SoundCue } from "./sound-mix";

/**
 * Game sounds made in the browser (Web Audio): filtered noise for skis, air and wind, short synthesised cues
 * for the jump's moments. No recordings, so nothing to license. The engine only plays what it is told.
 */
/**
 * The parts of the Web Audio API the engine uses (a real AudioContext fits; tests pass a stand-in).
 * @internal Exported for tests and tools; the game does not import it.
 */
export interface ParamLike {
  setValueAtTime(value: number, time: number): unknown;
  linearRampToValueAtTime(value: number, time: number): unknown;
  exponentialRampToValueAtTime(value: number, time: number): unknown;
  setTargetAtTime(value: number, time: number, timeConstant: number): unknown;
}
export interface NodeLike {
  /** To another node, or to a parameter that the signal then moves (the flutter of the ground layers). */
  connect(destination: NodeLike | ParamLike): unknown;
}
/** @internal Exported for tests and tools; the game does not import it. */
export interface GainLike extends NodeLike {
  gain: ParamLike;
}
/** @internal Exported for tests and tools; the game does not import it. */
export interface FilterLike extends NodeLike {
  type: BiquadFilterType;
  frequency: ParamLike;
  Q: ParamLike;
}
export interface BufferLike {
  getChannelData(channel: number): Float32Array;
}
/** @internal Exported for tests and tools; the game does not import it. */
export interface SourceLike extends NodeLike {
  buffer: BufferLike | null;
  loop: boolean;
  readonly playbackRate: ParamLike;
  start(when?: number, offset?: number, duration?: number): void;
  stop(when?: number): void;
}
/** @internal Exported for tests and tools; the game does not import it. */
export interface OscillatorLike extends NodeLike {
  type: OscillatorType;
  frequency: ParamLike;
  start(when?: number): void;
  stop(when?: number): void;
}
/** The parts of a buffer source that the player of the original's samples uses. */
export interface PlayerSource extends NodeLike {
  buffer: BufferLike | null;
  loop: boolean;
  readonly playbackRate: ParamLike;
  start(when: number): void;
  stop(when: number): void;
}
/** The parts of a context that the player of the original's samples uses (the engine's own context fits). */
export interface PlayerContext {
  readonly currentTime: number;
  readonly sampleRate: number;
  createBuffer(channels: number, length: number, sampleRate: number): BufferLike;
  createBufferSource(): PlayerSource;
}
/** Where other sounds play on the engine's context: its clock, and the node behind the sound switch. */
export interface SoundOutput {
  readonly context: PlayerContext & { readonly state: string };
  readonly node: NodeLike;
}
export interface ContextLike {
  readonly currentTime: number;
  readonly sampleRate: number;
  readonly state: string;
  readonly destination: NodeLike;
  createGain(): GainLike;
  createBiquadFilter(): FilterLike;
  createBufferSource(): SourceLike;
  createOscillator(): OscillatorLike;
  createBuffer(channels: number, length: number, sampleRate: number): BufferLike;
  resume(): Promise<void>;
  suspend(): Promise<void>;
  close(): Promise<void>;
}

export interface SoundEngine {
  /**
   * Creates the audio context and the continuous layers, silent until `unlock` unless the page has been touched
   * before and the browser starts it (then the sounds of the screen's first moments, before any gesture on it, are
   * heard). Call it when the screen opens, outside the jump: creating a context blocks the page for up to a quarter
   * of a second on some machines, which inside the first gesture stalls the first frames of the jump.
   */
  prepare(): void;
  /** Call from a user gesture: browsers only start audio after one. */
  unlock(): void;
  /** The loudness of everything that plays on the engine, 0 (the sound is off) to 1. */
  setVolume(volume: number): void;
  /**
   * Stops the context while the page is hidden (another app, a locked screen), so nothing plays in the background
   * and the phone does not count the game as playing; back in view it goes on if a gesture had started it.
   */
  setHidden(hidden: boolean): void;
  update(mix: Mix): void;
  /** Plays the sound of a moment; `pitch` multiplies the frequencies of a contact in a fall, the others ignore it. */
  play(cue: SoundCue, pitch?: number): void;
  /**
   * The context and the node that other sounds play into, once a gesture, or `prepare` on a page touched before, has
   * asked the context to start (it may run only a moment later); null before that or without a context.
   */
  output(): SoundOutput | null;
  dispose(): void;
}

const NOISE_SECONDS = 2;
/** How quickly continuous layers follow the game (seconds to about two thirds of the way). */
const FOLLOW_S = 0.06;
const SILENT = 0.0001;
/** How long the clock of a context that should run may stand still before a gesture replaces the context. */
const STUCK_AFTER_MS = 500;
/** How far ahead of the context's clock a sound of a moment is scheduled. */
export const CUE_AHEAD_S = 0.01;

/** Whether the user has interacted with the page, so a browser may start audio without a new gesture. */
function pageHasBeenActive(): boolean {
  // Older browsers, which the compatibility bundle serves, have no `userActivation`: there the gesture decides.
  return typeof navigator !== "undefined" && "userActivation" in navigator && navigator.userActivation.hasBeenActive;
}

function defaultContext(): ContextLike | null {
  if (typeof AudioContext === "undefined") return null;
  playThroughSilentSwitch();
  try {
    return new AudioContext();
  } catch {
    return null;
  }
}

/**
 * iOS mutes web audio with the ring/silent switch unless the page asks for media playback (Audio Session API,
 * Safari 17+). The game has its own sound switch, so the phone's ringer setting does not silence it.
 */
function playThroughSilentSwitch(): void {
  const session: unknown = typeof navigator === "undefined" ? undefined : Reflect.get(navigator, "audioSession");
  if (typeof session !== "object" || session === null) return;
  try {
    Reflect.set(session, "type", "playback");
  } catch {
    // Not settable here: the ringer switch keeps its usual effect.
  }
}

/** White noise from a fixed linear congruential generator (the same hiss every time). */
function fillNoise(buffer: BufferLike, length: number): void {
  const data = buffer.getChannelData(0);
  let s = 0x2545f491;
  for (let i = 0; i < length; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    data[i] = s / 0x80000000 - 1;
  }
}

/** How far each sample of the deep noise moves towards a new random value. */
const DEEP_NOISE_STEP = 0.1;
const DEEP_NOISE_PEAK = 0.9;

/**
 * Deep noise for the rumble: white noise run through a leaky sum, so most of its energy sits low and it sounds
 * like a rumble where white noise sounds like radio static. The ends are joined so the loop does not click.
 */
function fillDeepNoise(buffer: BufferLike, length: number): void {
  const data = buffer.getChannelData(0);
  let s = 0x7f4a7c15;
  let level = 0;
  for (let i = 0; i < length; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    level = (level + DEEP_NOISE_STEP * (s / 0x80000000 - 1)) / (1 + DEEP_NOISE_STEP);
    data[i] = level;
  }
  const drift = length > 1 ? ((data[length - 1] ?? 0) - (data[0] ?? 0)) / (length - 1) : 0;
  let peak = 0;
  for (let i = 0; i < length; i++) {
    const v = (data[i] ?? 0) - drift * i;
    data[i] = v;
    peak = Math.max(peak, Math.abs(v));
  }
  if (peak === 0) return;
  for (let i = 0; i < length; i++) data[i] = ((data[i] ?? 0) / peak) * DEEP_NOISE_PEAK;
}

/** A short envelope: up to `peak` in `attack`, then down to silence over `decay`. */
function envelope(param: ParamLike, t: number, peak: number, attack: number, decay: number): void {
  param.setValueAtTime(SILENT, t);
  param.linearRampToValueAtTime(peak, t + attack);
  param.exponentialRampToValueAtTime(SILENT, t + attack + decay);
}

interface ContinuousLayer {
  filter: FilterLike;
  gain: GainLike;
}

/** The shared gain of the ground layers and the slow wave that pulses it. */
interface FlutterNodes {
  bus: GainLike;
  wave: OscillatorLike;
  depth: GainLike;
}

const LAYER_KEYS = ["rumble", "skis", "air", "whistle", "wind"] as const;

/** The nodes the engine builds once per context: the master gain, the noise, the continuous layers. */
interface SoundGraph {
  master: GainLike;
  noise: BufferLike;
  layers: Record<(typeof LAYER_KEYS)[number], ContinuousLayer>;
  flutter: FlutterNodes;
}

/** Builds the nodes of the continuous sound on a context; the layers start silent and loop from then on. */
function buildGraph(c: ContextLike, volume: number): SoundGraph {
  const master = c.createGain();
  master.gain.setValueAtTime(volume, c.currentTime);
  master.connect(c.destination);
  const length = Math.round(c.sampleRate * NOISE_SECONDS);
  const noise = c.createBuffer(1, length, c.sampleRate);
  fillNoise(noise, length);
  const deepNoise = c.createBuffer(1, length, c.sampleRate);
  fillDeepNoise(deepNoise, length);
  // The ground layers share one gain; a slow wave added to it makes the track chatter.
  const bus = c.createGain();
  bus.gain.setValueAtTime(1, c.currentTime);
  bus.connect(master);
  const wave = c.createOscillator();
  wave.type = "sine";
  wave.frequency.setValueAtTime(1, c.currentTime);
  const depth = c.createGain();
  depth.gain.setValueAtTime(0, c.currentTime);
  wave.connect(depth);
  depth.connect(bus.gain);
  wave.start();
  const layer = (buffer: BufferLike, type: BiquadFilterType, out: NodeLike): ContinuousLayer => {
    const source = c.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const filter = c.createBiquadFilter();
    filter.type = type;
    const gain = c.createGain();
    gain.gain.setValueAtTime(0, c.currentTime);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    source.start();
    return { filter, gain };
  };
  return {
    master,
    noise,
    layers: {
      rumble: layer(deepNoise, "lowpass", bus),
      skis: layer(noise, "bandpass", bus),
      air: layer(noise, "lowpass", master),
      whistle: layer(noise, "bandpass", master),
      wind: layer(noise, "lowpass", master),
    },
    flutter: { bus, wave, depth },
  };
}

/** The two voices the cues are made of, at time `t` on the graph's master gain. */
interface Voices {
  /** A short piece of noise through a filter that may sweep from one frequency to another. */
  burst: (t: number, type: BiquadFilterType, fromHz: number, toHz: number, peak: number, seconds: number) => void;
  /** A short tone that may glide from one frequency to another. */
  tone: (t: number, type: OscillatorType, fromHz: number, toHz: number, peak: number, seconds: number) => void;
}

function voicesOf(c: ContextLike, graph: SoundGraph): Voices {
  return {
    burst(t, type, fromHz, toHz, peak, seconds) {
      const source = c.createBufferSource();
      source.buffer = graph.noise;
      const filter = c.createBiquadFilter();
      filter.type = type;
      filter.frequency.setValueAtTime(fromHz, t);
      if (toHz !== fromHz) filter.frequency.exponentialRampToValueAtTime(toHz, t + seconds);
      const gain = c.createGain();
      envelope(gain.gain, t, peak, 0.005, seconds);
      source.connect(filter);
      filter.connect(gain);
      gain.connect(graph.master);
      source.start(t, (t * 0.37) % (NOISE_SECONDS - 1), seconds + 0.05);
    },
    tone(t, type, fromHz, toHz, peak, seconds) {
      const osc = c.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(fromHz, t);
      if (toHz !== fromHz) osc.frequency.exponentialRampToValueAtTime(toHz, t + seconds);
      const gain = c.createGain();
      envelope(gain.gain, t, peak, 0.005, seconds);
      osc.connect(gain);
      gain.connect(graph.master);
      osc.start(t);
      osc.stop(t + seconds + 0.05);
    },
  };
}

/** The sound of each cue of the game, made of noise bursts and tones from time `t`. */
function playCue({ burst, tone }: Voices, t: number, cue: SoundCue, pitch: number): void {
  switch (cue) {
    case "start":
      // The bar lets go: a click and a short wooden knock.
      burst(t, "highpass", 2500, 2500, 0.12, 0.03);
      tone(t, "sine", 190, 95, 0.16, 0.09);
      break;
    case "push":
      // The legs straighten: a rising swish over a short thump.
      burst(t, "bandpass", 450, 1900, 0.24, 0.14);
      tone(t, "sine", 170, 85, 0.3, 0.1);
      break;
    case "takeoff":
      // The skis leave the track: the air closes in.
      burst(t, "bandpass", 1400, 500, 0.2, 0.32);
      tone(t, "sine", 120, 60, 0.14, 0.1);
      break;
    case "landing":
      tone(t, "sine", 100, 45, 0.45, 0.22);
      burst(t, "lowpass", 600, 600, 0.28, 0.18);
      // Snow thrown up by the skis.
      burst(t, "bandpass", 3200, 1400, 0.14, 0.45);
      break;
    case "crash":
      // The blow itself, high enough for the speaker of a phone and above the rush of the flight.
      burst(t, "lowpass", 5000, 500, 0.6, 0.4);
      tone(t, "triangle", 520, 190, 0.2, 0.14);
      tone(t, "sine", 100, 40, 0.25, 0.25);
      tone(t + 0.15, "sine", 80, 35, 0.45, 0.3);
      // The slide on the snow.
      burst(t + 0.1, "bandpass", 900, 300, 0.2, 0.7);
      break;
    case "secondTouch":
      // The other ski, lighter than the landing.
      tone(t, "sine", 130, 65, 0.3, 0.12);
      burst(t, "bandpass", 2600, 1400, 0.12, 0.15);
      break;
    case "crashContact":
      // The body hits the snow again: a dull thud.
      tone(t, "sine", 150 * pitch, 55 * pitch, 0.6, 0.2);
      burst(t, "lowpass", 900 * pitch, 400 * pitch, 0.5, 0.2);
      break;
    case "greenLight":
      // A gong.
      burst(t, "bandpass", 1800, 900, 0.11, 0.05);
      tone(t, "sine", 330, 326, 0.18, 1.1);
      tone(t, "sine", 792, 788, 0.08, 0.7);
      tone(t, "sine", 1390, 1380, 0.036, 0.35);
      break;
    case "closing":
      // Two calm notes down.
      tone(t, "triangle", 784, 784, 0.187, 0.16);
      tone(t + 0.16, "triangle", 587, 587, 0.187, 0.5);
      break;
    case "menuClick":
      tone(t, "sine", 700, 480, 0.25, 0.08);
      break;
    case "menuHover":
      // A drop.
      tone(t, "sine", 500, 1000, 0.2, 0.06);
      break;
    case "greenFlash":
      tone(t, "square", 660, 660, 0.18, 0.07);
      break;
    case "greenFlashAgain":
      tone(t, "square", 880, 880, 0.18, 0.07);
      break;
    case "disqualified":
      tone(t, "sawtooth", 330, 110, 0.14, 0.7);
      tone(t, "square", 165, 55, 0.08, 0.7);
      break;
    case "noteCounted":
      tone(t, "square", 880, 880, 0.14, 0.07);
      break;
    case "noteDropped":
      tone(t, "square", 587, 587, 0.12, 0.07);
      break;
    case "record":
      // A fanfare: three short notes and a chord.
      [0, 0.1, 0.2].forEach((at) => tone(t + at, "square", 523.25, 523.25, 0.072, 0.07));
      [523.25, 659.25, 783.99].forEach((hz) => tone(t + 0.32, "triangle", hz, hz, 0.101, 0.9));
      break;
  }
}

/**
 * Tells at a gesture whether a context is stuck. After the page was in the background iOS may give it back with the
 * state "running" and a clock that stands still, or never carry out a resume (WebKit bugs 276016, 263627, 281566).
 * Nothing sounds then; a new context brings the sound back. A context that only starts slowly, or that a press held
 * long could not resume, may be replaced too: that costs a moment, not the sound.
 */
function createClockWatch(nowMs: () => number) {
  let clockS = 0;
  let sinceMs = 0;
  /** Whether a gesture has asked the context to run since its clock last moved. */
  let asked = false;
  const look = (c: ContextLike): void => {
    clockS = c.currentTime;
    sinceMs = nowMs();
    asked = false;
  };
  return {
    look,
    ask(c: ContextLike): void {
      if (asked) return;
      look(c);
      asked = true;
    },
    stuck(c: ContextLike): boolean {
      if (c.currentTime !== clockS) look(c);
      // A context that has never run is left alone, also one that says it runs: on a slow device each gesture could
      // replace it again.
      return clockS > 0 && (c.state === "running" || asked) && nowMs() - sinceMs >= STUCK_AFTER_MS;
    },
  };
}

export function createSoundEngine(
  makeContext: () => ContextLike | null = defaultContext,
  pageTouched: () => boolean = pageHasBeenActive,
  nowMs: () => number = () => performance.now(),
): SoundEngine {
  let ctx: ContextLike | null = null;
  let graph: SoundGraph | null = null;
  let volume = 1;
  /** Whether a gesture has resumed the context yet; until then every gesture resumes it, whatever its state says. */
  let resumed = false;
  const watch = createClockWatch(nowMs);

  const drop = (): void => {
    const c = ctx;
    ctx = null;
    graph = null;
    if (c) c.close().catch(() => undefined);
  };
  /** The context, created and built on first use. */
  const open = (): ContextLike | null => {
    if (!ctx) {
      ctx = makeContext();
      if (ctx) graph = buildGraph(ctx, volume);
    }
    return ctx;
  };

  return {
    prepare() {
      const c = open();
      if (!c || resumed) return;
      // Where the page has been touched before (the click that opened this screen), the browser lets the new
      // context start without a gesture on it, so a sound before the first press on the screen is heard. A browser
      // that still waits for one is resumed by `unlock`.
      if (pageTouched()) {
        // Counted as started only once it runs: a browser that refuses gives no output until the gesture, so
        // nothing asked for meanwhile waits to play late.
        c.resume().then(
          () => {
            if (c.state === "running") resumed = true;
          },
          () => undefined,
        );
        return;
      }
      // Otherwise it may still start on its own a moment later (WebKit reports "suspended" first); it stays quiet
      // until a gesture. The context carries out a suspend and a later resume in the order they were asked for.
      c.suspend().catch(() => undefined);
    },
    unlock() {
      if (ctx && resumed && watch.stuck(ctx)) drop();
      const c = open();
      if (!c) return;
      // iOS leaves a context "suspended" or "interrupted"; anything but running is resumed inside the gesture.
      // The first gesture resumes it in any case: a suspend asked for by `prepare` may not have taken effect yet.
      if (resumed && c.state === "running") return;
      resumed = true;
      watch.ask(c);
      c.resume().catch(() => undefined);
      // Starting a sound inside the gesture is what finally unlocks audio on older iOS.
      if (graph) {
        const tick = c.createBufferSource();
        tick.buffer = graph.noise;
        const hush = c.createGain();
        hush.gain.setValueAtTime(0, c.currentTime);
        tick.connect(hush);
        hush.connect(graph.master);
        tick.start(c.currentTime, 0, 0.01);
      }
    },
    setHidden(hidden) {
      const c = ctx;
      if (!c) return;
      if (hidden) c.suspend().catch(() => undefined);
      // Before the first gesture it stays as `prepare` left it; a browser that refuses to resume without a gesture
      // is resumed by the next one (`unlock` resumes anything that is not running, and replaces what is stuck).
      else if (resumed) {
        watch.look(c);
        c.resume().catch(() => undefined);
      }
    },
    setVolume(next) {
      volume = next;
      if (!ctx || !graph) return;
      // A context that is not running has a clock that stands still, so a fade asked for then would only start
      // with the first sound and let it through; until it runs, the switch takes effect at once.
      if (ctx.state === "running") graph.master.gain.setTargetAtTime(volume, ctx.currentTime, FOLLOW_S);
      else graph.master.gain.setValueAtTime(volume, ctx.currentTime);
    },
    update(mix) {
      if (!ctx || !graph) return;
      const t = ctx.currentTime;
      for (const key of LAYER_KEYS) {
        const target: Layer = mix[key];
        const layer = graph.layers[key];
        layer.gain.gain.setTargetAtTime(target.gain, t, FOLLOW_S);
        layer.filter.frequency.setTargetAtTime(target.freqHz, t, FOLLOW_S);
        layer.filter.Q.setTargetAtTime(target.q, t, FOLLOW_S);
      }
      // The wave swings the shared gain between 1 - depth and 1.
      const { flutter } = graph;
      flutter.wave.frequency.setTargetAtTime(mix.flutter.rateHz, t, FOLLOW_S);
      flutter.depth.gain.setTargetAtTime(mix.flutter.depth / 2, t, FOLLOW_S);
      flutter.bus.gain.setTargetAtTime(1 - mix.flutter.depth / 2, t, FOLLOW_S);
    },
    play(cue, pitch = 1) {
      const c = ctx;
      if (!c || !graph || volume === 0) return;
      playCue(voicesOf(c, graph), c.currentTime + CUE_AHEAD_S, cue, pitch);
    },
    output() {
      return ctx && graph && resumed ? { context: ctx, node: graph.master } : null;
    },
    dispose: drop,
  };
}
