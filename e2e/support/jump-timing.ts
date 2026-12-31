/**
 * When the buttons of a scripted jump go down, by the state of the jump as the page shows it to an automated test
 * (src/ui/jump-probe.ts): the takeoff by where the jumper is, the rest by frames of the simulation counted from the
 * takeoff. Kept apart from the Playwright code, so a unit test can run the same presses in the simulation.
 *
 * Not by the clock: on a loaded machine the game drops time it cannot keep up with (at most 8 steps of the
 * simulation for one animation frame), so the jumper falls behind the clock and a press by time comes early.
 *
 * The values sit inside windows measured by running the built-in hill in the simulation with 12 seeds
 * (2026-11-03): both buttons pressed at the lead below before the edge of the takeoff, or up to 35 frames (half a
 * second) after that, take off cleanly, held for a moment as a mouse holds them or tapped one after the other as on
 * a touch screen (a tap counts for one frame); a press of the right button between 14 and 101 frames after the takeoff
 * prepares the landing, and the left button up to 28 frames after it puts the telemark down at once, which makes
 * the landing clean wherever in the flight it happens. The mouse presses both buttons for the landing as one chord:
 * pressed apart in WebKit, the left one came up to 38 frames after the right one.
 */
export const JUMP_TIMING = {
  /**
   * How far before the edge both buttons go down. A tap too early starts the takeoff so soon that the jumper leaves
   * the inrun before the edge, and the slower the inrun, the shorter the way that is too early: 4.1 m on the hill
   * K50, 4.8 m on K90. Buttons held by a mouse take off cleanly from 4.5 m on every built-in hill, and a slow
   * mouse whose press comes 22 frames late needs at least 4.4 m (2026-12-31, src/game/scripted-jump-timing.test.ts).
   */
  TAKEOFF_LEAD_M: { mouse: 4.5, touch: 3.5 },
  LANDING_AFTER_TAKEOFF_FRAMES: 41,
  /**
   * For a jump that does not stop for the presses (the measurement of its frames, `neverStops` in jump.ts): the
   * least frames between the end of the takeoff press and the landing: a takeoff press that arrived late, or a
   * slow one that still holds the buttons (WebKit), would otherwise be followed by the landing too soon. A narrow
   * margin (2026-11-14, src/game/scripted-jump-timing.test.ts): with 8 a takeoff 35 frames late lands too soon after
   * it, with 12 the slow mouse lands too late.
   */
  FRAMES_AFTER_RELEASE: 10,
  /** The least number of frames each scripted press of the mouse holds its button down. */
  PRESS_HOLD_FRAMES: 5,
  /**
   * A jump played with chords, both buttons at once (e2e/input.spec.ts): the takeoff chord at the same place, the
   * landing chord this many frames after it, at the very beginning of the flight. Its first button prepares the
   * landing and its second puts the telemark down: the jump lands clean when both buttons of both chords count,
   * and falls when the second button of the landing chord is lost, because a landing prepared this early and never
   * put down is held too long.
   */
  LANDING_CHORD_AFTER_TAKEOFF_FRAMES: 34,
  /** The least number of frames a chord holds its buttons down. */
  CHORD_HOLD_FRAMES: 7,
} as const;
