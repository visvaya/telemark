import type { Page } from "@playwright/test";

/**
 * Watches the page's sound from the outside. An init script wraps `AudioContext` before the game loads, keeps
 * every context the page creates and listens, through an analyser, to whatever the page connects to a context's
 * output. Nothing in the game knows about it.
 */
interface AudioProbe {
  contexts: AudioContext[];
  taps: { context: BaseAudioContext; analyser: AnalyserNode }[];
}

declare global {
  interface Window {
    audioProbe?: AudioProbe;
  }
  var audioProbe: AudioProbe | undefined;
}

export interface AudioState {
  /** Contexts the page has created so far. */
  created: number;
  /** Contexts that are running, that is, allowed to make sound. */
  running: number;
  /**
   * Loudness (root mean square of the samples, full scale 1) of what running contexts send to their output: the
   * loudest 50 ms or so of the latest 190, so a look now and then does not miss a click.
   */
  level: number;
}

/** Above this level the output is a sound; the quietest continuous layer (a calm at the gate) is over twice as loud. */
export const AUDIBLE_LEVEL = 0.0005;
/** Below this level the output is silence: a faded-out gain keeps decaying towards zero and never reaches it. */
export const SILENT_LEVEL = 0.0001;

/**
 * Keeps the tests silent on the machine that runs them: whatever a page connects to a context's output goes through
 * a gain of zero there. Added to every context before the probe, so the probe still hears the sound in front of it
 * and the contexts still run as they would. Playwright does not promise that a context's init scripts run before a
 * page's, it only does so; if that changed, the probe would hear silence and the sound tests would fail.
 */
export function silenceOutput(): void {
  if (typeof AudioNode === "undefined") return;
  const original: unknown = Reflect.get(AudioNode.prototype, "connect");
  if (typeof original !== "function") return;
  const mutes = new WeakMap<BaseAudioContext, GainNode>();
  Reflect.set(AudioNode.prototype, "connect", function (this: AudioNode, ...parameters: unknown[]) {
    const [destination, ...rest] = parameters;
    if (destination !== this.context.destination) return Reflect.apply(original, this, parameters) as unknown;
    const context = this.context;
    let mute = mutes.get(context);
    if (mute === undefined) {
      mute = context.createGain();
      mute.gain.value = 0;
      Reflect.apply(original, mute, [context.destination]);
      mutes.set(context, mute);
    }
    Reflect.apply(original, this, [mute, ...rest]);
    return destination;
  });
}

export async function installAudioProbe(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const probe: AudioProbe = { contexts: [], taps: [] };
    globalThis.audioProbe = probe;
    if (typeof AudioContext === "undefined") return;
    globalThis.AudioContext = new Proxy(AudioContext, {
      construct(target, parameters: ConstructorParameters<typeof AudioContext>) {
        const context = new target(...parameters);
        probe.contexts.push(context);
        return context;
      },
    });
    const original: unknown = Reflect.get(AudioNode.prototype, "connect");
    if (typeof original !== "function") return;
    // Every node the page connects to an output is also connected to the probe's analyser of that context.
    Reflect.set(AudioNode.prototype, "connect", function (this: AudioNode, ...parameters: unknown[]) {
      const [destination] = parameters;
      if (destination === this.context.destination) {
        const context = this.context;
        let tap = probe.taps.find((candidate) => candidate.context === context);
        if (!tap) {
          tap = { context, analyser: new AnalyserNode(context, { fftSize: 8192 }) };
          probe.taps.push(tap);
        }
        Reflect.apply(original, this, [tap.analyser]);
      }
      return Reflect.apply(original, this, parameters) as unknown;
    });
  });
}

export function audioState(page: Page): Promise<AudioState> {
  return page.evaluate(() => {
    const probe = globalThis.audioProbe ?? { contexts: [], taps: [] };
    let level = 0;
    for (const tap of probe.taps) {
      if (tap.context.state !== "running") continue;
      const samples = new Float32Array(tap.analyser.fftSize);
      tap.analyser.getFloatTimeDomainData(samples);
      const part = samples.length / 4;
      for (let from = 0; from < samples.length; from += part) {
        const meanSquare = samples.subarray(from, from + part).reduce((sum, sample) => sum + sample * sample, 0) / part;
        level = Math.max(level, Math.sqrt(meanSquare));
      }
    }
    return {
      created: probe.contexts.length,
      running: probe.contexts.filter((context) => context.state === "running").length,
      level,
    };
  });
}

/**
 * In Firefox on the Linux runner the audio context stays suspended even with sound allowed (playwright.config.ts);
 * the runner has no sound device, which is the likely cause (not checked further). On Windows the sound tests pass in
 * Playwright's Firefox.
 */
export const noFirefoxSound = (browserName: string): boolean =>
  browserName === "firefox" && process.platform === "linux";
