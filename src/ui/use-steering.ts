import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { createPlayerInput, type ButtonSide } from "../game/player-input";
import { sensitivityGain } from "../game/sensitivity";
import {
  TILT_AT_REST,
  pitchDeg,
  requestTiltPermission,
  tiltAsksFirst,
  tiltSupported,
  type TiltState,
} from "../game/tilt-input";
import type { Settings } from "../storage/save-data";
import { UI_TEXT } from "../text/ui-text";
import { steeringOf } from "./how-to-jump-text";
import { useLatest } from "./use-latest";
import { useNote } from "./use-note";

/** How long a note about the motion sensor stays on screen. */
const TILT_NOTE_MS = 5000;
/** How long tilt steering waits for the first reading of the motion sensor before the finger takes over. */
const TILT_SENSOR_WAIT_MS = 3000;

/** Latest phone pitch, and where the phone was a frame ago (`tiltStep`). */
export interface TiltReading {
  on: boolean;
  pitch: number | null;
  follow: TiltState;
}

/** How often the check for the sensor's first reading looks. */
const TILT_SENSOR_TICK_MS = 250;

/**
 * A phone that gives no reading for a while after tilting is switched on has no sensor to tilt with: the finger
 * leans the jumper for this visit (a sensor may just have been slow to start, so tilting stays the choice). Only
 * the time the page is seen counts, as a hidden page gets no readings.
 */
function useSensorCheck(tiltOn: boolean, sensedRef: RefObject<boolean>, giveUp: () => void) {
  useEffect(() => {
    if (!tiltOn) return undefined;
    let waitedMs = 0;
    const timer = setInterval(() => {
      if (!document.hidden) waitedMs += TILT_SENSOR_TICK_MS;
      if (sensedRef.current) clearInterval(timer);
      else if (waitedMs >= TILT_SENSOR_WAIT_MS) {
        clearInterval(timer);
        giveUp();
      }
    }, TILT_SENSOR_TICK_MS);
    return () => clearInterval(timer);
  }, [tiltOn, sensedRef, giveUp]);
}

/**
 * The player's hands on the jump screen: the input the jump loop reads, the touch zones, and the choice between
 * leaning with a finger and by tilting the phone.
 */
export function useSteering(touch: boolean, settings: Settings, onSettings: (change: Partial<Settings>) => void) {
  const inputRef = useRef(createPlayerInput());
  const tiltRef = useRef<TiltReading>({ on: false, pitch: null, follow: TILT_AT_REST });
  const [tiltOn, setTiltOn] = useState(false);
  const [tiltNote, setTiltNote] = useNote("");
  /** Whether the player is to be asked about tilting: the browser gives the sensor only after a tap (iOS). */
  const [tiltQuestion, setTiltQuestion] = useState(false);
  /** Whether the motion sensor has given a reading since the page opened. */
  const sensedRef = useRef(false);
  /** The latest way to change the settings, for the timers and promises that outlive a render. */
  const onSettingsRef = useLatest(onSettings);
  const controls = steeringOf(touch, tiltOn, settings.touchArea);

  // Notes about the motion sensor go away on their own.
  useEffect(() => {
    if (tiltNote === "") return undefined;
    const timer = setTimeout(() => setTiltNote(""), TILT_NOTE_MS);
    return () => clearTimeout(timer);
  }, [tiltNote, setTiltNote]);

  /** Lets go of the touch buttons when the way of steering changes under the player's fingers. */
  const releaseTouch = useCallback(() => inputRef.current.release("touch"), []);

  // Tilt steering (the default) is switched on where the browser gives the sensor without asking or remembers
  // the permission. Where it asks first, the player is asked, as the request needs a tap; where it has no sensor
  // at all, the finger leans the jumper from now on.
  const wantsTilt = settings.leanControl === "tilt";
  useEffect(() => {
    if (!touch || !wantsTilt) return undefined;
    if (!tiltSupported()) {
      onSettingsRef.current({ leanControl: "drag" });
      return undefined;
    }
    let cancelled = false;
    void requestTiltPermission().then((granted) => {
      if (cancelled) return;
      tiltRef.current.on = granted;
      tiltRef.current.follow = TILT_AT_REST;
      // A finger that went down on a zone before the answer would keep its button held.
      if (granted) releaseTouch();
      setTiltOn(granted);
      setTiltQuestion(!granted && tiltAsksFirst());
      if (!granted && !tiltAsksFirst()) onSettingsRef.current({ leanControl: "drag" });
    });
    return () => {
      cancelled = true;
    };
  }, [touch, wantsTilt, onSettingsRef, releaseTouch]);

  useEffect(() => {
    const onOrientation = (e: DeviceOrientationEvent) => {
      // oxlint-disable-next-line typescript/no-unnecessary-condition -- screen.orientation is missing in Safari before 16.4
      tiltRef.current.pitch = pitchDeg(e.beta, e.gamma, screen.orientation?.angle ?? 0);
      // A browser without the sensor may still send an event, with no angles in it.
      if (e.beta !== null) sensedRef.current = true;
    };
    globalThis.addEventListener("deviceorientation", onOrientation);
    return () => globalThis.removeEventListener("deviceorientation", onOrientation);
  }, []);

  // A finger down while the choice of where to touch changes would keep a button of the old way held.
  useEffect(releaseTouch, [releaseTouch, settings.touchArea]);
  /**
   * A finger on or off a zone, or a half of the screen where the whole screen steers, as game buttons. `padHeld` tells
   * whether that zone still has a finger, `alone` that no other touch is on the screen.
   */
  const pressZone = (side: ButtonSide, finger: number, down: boolean, padHeld: boolean, alone = false) => {
    const zones = !tiltRef.current.on && settings.touchArea === "zones";
    // A finger counted on the whole screen leaves the count also where the zones steer by the time it lifts.
    if (!zones || !down) inputRef.current.setFinger(finger, down, alone);
    // A zone is pressed by each new finger and let go by its last one: a lift beside another presses nothing.
    if (zones && (down || !padHeld)) inputRef.current.setButton("touch", side, down);
  };
  /** A dragged finger leans like the mouse; with tilt steering a finger resting there must not add to it. */
  const dragZone = (side: ButtonSide, finger: number, dy: number) => {
    if (tiltRef.current.on) return;
    if (settings.touchArea === "screen" ? !inputRef.current.leans(finger) : side !== "left") return;
    inputRef.current.addMotion(dy * sensitivityGain(settings.sensitivity.drag));
  };
  /** The finger leans the jumper from now on, with a note saying why when there is one. */
  const fingerFromNowOn = useCallback(
    (note: string) => {
      tiltRef.current.on = false;
      releaseTouch();
      setTiltOn(false);
      setTiltQuestion(false);
      setTiltNote(note);
      onSettingsRef.current({ leanControl: "drag" });
    },
    [releaseTouch, onSettingsRef, setTiltNote],
  );
  /** Asks the browser for the sensor, from a tap; tilting from now on if it gives it. */
  const askForTilt = () => {
    void requestTiltPermission().then((granted) => {
      if (!granted) {
        fingerFromNowOn(UI_TEXT.settings.tiltRefused);
        return;
      }
      tiltRef.current.on = true;
      tiltRef.current.follow = TILT_AT_REST;
      releaseTouch();
      setTiltOn(true);
      setTiltQuestion(false);
      setTiltNote("");
      onSettingsRef.current({ leanControl: "tilt" });
    });
  };

  const fingerForThisVisit = useCallback(() => {
    tiltRef.current.on = false;
    releaseTouch();
    setTiltOn(false);
    setTiltNote(UI_TEXT.jumpScreen.tiltNoSensor);
  }, [releaseTouch, setTiltNote]);
  useSensorCheck(tiltOn, sensedRef, fingerForThisVisit);

  /** Switches between leaning with a finger and by tilting the phone, which the browser has to allow. */
  const toggleTilt = () => {
    if (tiltOn) fingerFromNowOn("");
    else askForTilt();
  };
  /** The player's answer to the question about tilting: yes asks the browser, no keeps the finger. */
  const answerTiltQuestion = (yes: boolean) => {
    if (yes) askForTilt();
    else fingerFromNowOn("");
  };
  /** Nothing held and the phone taken as it is now, for a jump that starts again or goes on after waiting. */
  const resetHands = useCallback(() => {
    inputRef.current.letGo();
    tiltRef.current.follow = TILT_AT_REST;
  }, []);

  return {
    inputRef,
    tiltRef,
    controls,
    tiltOn,
    tiltNote,
    tiltQuestion,
    pressZone,
    dragZone,
    toggleTilt,
    answerTiltQuestion,
    resetHands,
  };
}
