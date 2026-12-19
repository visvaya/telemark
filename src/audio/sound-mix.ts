import { isFeedbackEvent, type FeedbackEvent } from "../game/haptics";
import type { JumpSoundEvent } from "./jump-sound-events";

/**
 * What the sound depends on in one frame. Sound only listens to the game: nothing here feeds back into the
 * simulation, so jumps stay deterministic with or without audio.
 */
export interface MixInput {
  airborne: boolean;
  /** On the inrun track (before the takeoff); otherwise the skis are on the snow of the landing hill. */
  onTrack: boolean;
  /** Speed along the track or the snow while on the ground, m/s. */
  groundSpeedMPerS: number;
  /** Speed through the air while flying, m/s. */
  airSpeedMPerS: number;
  /** Displayed wind speed (the indicator box), m/s. */
  windMPerS: number;
  /** The jump screen is paused (menu open, tab hidden): continuous sounds go quiet. */
  paused: boolean;
}

/** One continuous layer: a filtered noise at a gain. */
export interface Layer {
  gain: number;
  /** Centre (band-pass) or cut-off (low-pass) frequency of the layer's filter. */
  freqHz: number;
  /** Sharpness of the filter: a high value gives a band-pass a pitch, a low one leaves a hiss. */
  q: number;
}

/** Pulsing of the ground layers: the joints of the track passing under the skis. */
interface Flutter {
  rateHz: number;
  /** Share of the loudness that pulses, 0 (steady) to 1. */
  depth: number;
}

export interface Mix {
  /** The low body of the skis' sound, on the track and on the snow. */
  rumble: Layer;
  /** The skis' edge: ice under the skis on the track, a hiss on the snow. */
  skis: Layer;
  flutter: Flutter;
  /** Air rushing past in flight. */
  air: Layer;
  /** The note the air makes over that rush, rising with the speed. */
  whistle: Layer;
  /** Wind in the background, always faintly there. */
  wind: Layer;
}

/** A sound of a single moment: the ones the phone also buzzes for, and those that only the audio needs. */
export type SoundCue =
  | FeedbackEvent
  | "push"
  | "greenLight"
  | "secondTouch"
  | "crashContact"
  | "closing"
  | "menuClick"
  | "menuHover"
  | "greenFlash"
  | "greenFlashAgain"
  | "disqualified"
  | "noteCounted"
  | "noteDropped"
  | "record";

const GROUND_FULL_SPEED_M_PER_S = 26;
const RUMBLE_Q = 0.7;
const TRACK_RUMBLE_MAX_GAIN = 0.183;
const TRACK_RUMBLE_BASE_HZ = 250;
const TRACK_RUMBLE_HZ_PER_M_PER_S = 20;
const TRACK_SKIS_MAX_GAIN = 0.165;
const TRACK_SKIS_BASE_HZ = 1200;
const TRACK_SKIS_HZ_PER_M_PER_S = 55;
const TRACK_SKIS_Q = 1.2;
const TRACK_FLUTTER_BASE_HZ = 5;
const TRACK_FLUTTER_HZ_PER_M_PER_S = 0.5;
const TRACK_FLUTTER_DEPTH = 0.15;
const SNOW_RUMBLE_MAX_GAIN = 0.14;
const SNOW_RUMBLE_BASE_HZ = 140;
const SNOW_RUMBLE_HZ_PER_M_PER_S = 12;
const SNOW_SKIS_MAX_GAIN = 0.12;
const SNOW_SKIS_BASE_HZ = 2600;
const SNOW_SKIS_HZ_PER_M_PER_S = 55;
const SNOW_SKIS_Q = 0.9;
const AIR_MAX_GAIN = 0.319;
const AIR_FULL_SPEED_M_PER_S = 28;
const AIR_BASE_HZ = 350;
const AIR_HZ_PER_M_PER_S = 20;
const AIR_Q = 0.5;
const WHISTLE_MAX_GAIN = 0.294;
const WHISTLE_BASE_HZ = 500;
const WHISTLE_HZ_PER_M_PER_S = 26;
const WHISTLE_Q = 6;
const WIND_BASE_GAIN = 0.031;
const WIND_EXTRA_GAIN = 0.072;
const WIND_FULL_M_PER_S = 5;
// High enough for the speaker of a phone.
const WIND_BASE_HZ = 450;
const WIND_HZ_PER_M_PER_S = 60;
const WIND_Q = 0.7;
/** Below this the skis are standing still. */
const MOVING_M_PER_S = 0.3;

const share = (v: number, full: number) => Math.min(1, Math.max(0, v / full));

function groundLayers(i: MixInput, loudness: number): Pick<Mix, "rumble" | "skis" | "flutter"> {
  const v = i.groundSpeedMPerS;
  const speed = share(v, GROUND_FULL_SPEED_M_PER_S);
  if (i.onTrack) {
    return {
      rumble: {
        gain: loudness * TRACK_RUMBLE_MAX_GAIN * speed,
        freqHz: TRACK_RUMBLE_BASE_HZ + v * TRACK_RUMBLE_HZ_PER_M_PER_S,
        q: RUMBLE_Q,
      },
      // The ice comes in late: quiet while the skis are slow, clear near the takeoff.
      skis: {
        gain: loudness * TRACK_SKIS_MAX_GAIN * speed ** 1.2,
        freqHz: TRACK_SKIS_BASE_HZ + v * TRACK_SKIS_HZ_PER_M_PER_S,
        q: TRACK_SKIS_Q,
      },
      flutter: { rateHz: TRACK_FLUTTER_BASE_HZ + v * TRACK_FLUTTER_HZ_PER_M_PER_S, depth: TRACK_FLUTTER_DEPTH },
    };
  }
  return {
    rumble: {
      gain: loudness * SNOW_RUMBLE_MAX_GAIN * speed,
      freqHz: SNOW_RUMBLE_BASE_HZ + v * SNOW_RUMBLE_HZ_PER_M_PER_S,
      q: RUMBLE_Q,
    },
    skis: {
      gain: loudness * SNOW_SKIS_MAX_GAIN * speed,
      freqHz: SNOW_SKIS_BASE_HZ + v * SNOW_SKIS_HZ_PER_M_PER_S,
      q: SNOW_SKIS_Q,
    },
    flutter: { rateHz: TRACK_FLUTTER_BASE_HZ, depth: 0 },
  };
}

/** Gains and filter settings of the continuous layers for one frame. */
export function soundMix(i: MixInput): Mix {
  const quiet = i.paused ? 0 : 1;
  const sliding = !i.airborne && i.groundSpeedMPerS > MOVING_M_PER_S;
  const rush = i.airborne ? quiet * share(i.airSpeedMPerS, AIR_FULL_SPEED_M_PER_S) : 0;
  return {
    ...groundLayers(i, sliding ? quiet : 0),
    air: {
      gain: AIR_MAX_GAIN * rush,
      freqHz: AIR_BASE_HZ + i.airSpeedMPerS * AIR_HZ_PER_M_PER_S,
      q: AIR_Q,
    },
    whistle: {
      gain: WHISTLE_MAX_GAIN * rush,
      freqHz: WHISTLE_BASE_HZ + i.airSpeedMPerS * WHISTLE_HZ_PER_M_PER_S,
      q: WHISTLE_Q,
    },
    wind: {
      gain: quiet * (WIND_BASE_GAIN + WIND_EXTRA_GAIN * share(i.windMPerS, WIND_FULL_M_PER_S)),
      freqHz: WIND_BASE_HZ + i.windMPerS * WIND_HZ_PER_M_PER_S,
      q: WIND_Q,
    },
  };
}

/** The sound this set plays for a moment of the jump; null where it has none. */
function ownSoundCue(event: JumpSoundEvent): SoundCue | null {
  switch (event.kind) {
    case "start":
      return "start";
    case "takeoffPress":
      return "push";
    case "airborne":
      return "takeoff";
    case "touchdown":
      return event.fell ? "crash" : "landing";
    case "greenFlash":
      return event.again ? "greenFlashAgain" : "greenFlash";
    case "disqualified":
      return "disqualified";
    case "note":
      return event.counted ? "noteCounted" : "noteDropped";
    case "closing":
      return event.disqualified ? "disqualified" : "closing";
    case "gateCue":
      // The gong sounds with the light, ten frames later.
      return null;
    case "greenLight":
    case "secondTouch":
    case "crashContact":
      break;
  }
  return event.kind;
}

/** The highest draw of a contact in a fall, and how far its sound lies from the written pitch: lowest, and the range. */
const CONTACT_DRAW_MAX = 2999;
const CONTACT_PITCH_MIN = 0.85;
const CONTACT_PITCH_RANGE = 0.4;

interface OwnCue {
  readonly cue: SoundCue;
  /** Multiplies the frequencies of a contact in a fall; 1 for every other sound. */
  readonly pitch: number;
  /** The buzz that goes with a sound the phone feels. */
  readonly buzz: FeedbackEvent | null;
}

/** What the own set plays for the moments of a jump, in order. */
export function ownCues(events: readonly JumpSoundEvent[]): OwnCue[] {
  return events.flatMap((event) => {
    const cue = ownSoundCue(event);
    if (cue === null) return [];
    const pitch =
      event.kind === "crashContact" ? CONTACT_PITCH_MIN + (CONTACT_PITCH_RANGE * event.draw) / CONTACT_DRAW_MAX : 1;
    return [{ cue, pitch, buzz: isFeedbackEvent(cue) ? cue : null }];
  });
}
