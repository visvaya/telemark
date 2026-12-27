import { describe, expect, it } from "vitest";
import { UI_TEXT } from "../text/ui-text";
import { howToJump, steeringOf, type Steering } from "./how-to-jump-text";

const ALL: readonly Steering[] = ["mouse", "touch", "screen", "tilt"];

/** The single-letter shortcuts a text names as words of their own ("Z", "R"), in the order of the game's list. */
const letterKeysIn = (text: string): string[] => {
  const words = text.split(/[ ,.;:()]+/);
  return ["R", "P", "S", "Z", "X"].filter((key) => words.includes(key));
};

/** Everything the instructions say for one way of steering. */
const text = (steering: Steering, letterShortcuts = true): string =>
  howToJump(steering, letterShortcuts)
    .map((step) => step.text)
    .join(" ");

const screenStep = (title: string): string => howToJump("screen").find((each) => each.title === title)?.text ?? "";

describe("how to jump", () => {
  it("tells the same steps in the same order for every way of steering, none of them empty", () => {
    const titles = howToJump("mouse").map((step) => step.title);
    expect(titles).toEqual(["Start", "Wybicie", "Lot", "Telemark", "Lądowanie na dwie nogi", "Następny skok", "Menu"]);
    for (const steering of ALL) {
      const steps = howToJump(steering);
      expect(steps.map((step) => step.title)).toEqual(titles);
      for (const step of steps) expect(step.text.length).toBeGreaterThan(20);
      expect(UI_TEXT.howTo.steeringName[steering].length).toBeGreaterThan(0);
    }
  });

  it("says how the width of a telemark is set, in every way of steering", () => {
    for (const steering of ALL) {
      const telemark = howToJump(steering).find((step) => step.title === "Telemark");
      expect(telemark?.text).toContain("zaraz po pierwszym daje wąski telemark; im dłuższa przerwa, tym szerszy");
    }
  });

  it("names what the player has in hand: keys and buttons, the zones, or thumbs on the screen", () => {
    expect(text("mouse")).toContain("Esc");
    expect(text("mouse")).toContain("F11");
    expect(text("touch")).toContain("pola P");
    // With tilt steering there are no zones and no keys to name.
    expect(text("tilt")).not.toMatch(/pol[ae] [LP]\b|Esc|F11|mysz/);
    expect(text("tilt")).toContain("kciuk");
  });

  it("names no letter key of the mouse steering once the shortcuts are off, and still names Spacja and Esc", () => {
    expect(letterKeysIn(text("mouse"))).toEqual(["R", "P", "S", "Z", "X"]);
    const off = text("mouse", false);
    expect(letterKeysIn(off)).toEqual([]);
    expect(off).toContain("Spacja");
    expect(off).toContain("Esc");
    // The menu is where a jump is watched and kept, in the words of a touch screen's announcement.
    expect(off).toContain("skok obejrzysz i zachowasz w menu");
    // The other ways of steering never named them.
    for (const steering of ["touch", "screen", "tilt"] as const) expect(text(steering, false)).toBe(text(steering));
  });

  it("tells on the whole screen to slide a thumb, and to land the telemark with the other one", () => {
    expect(screenStep("Lot")).toContain("Przesuwasz kciuk");
    expect(screenStep("Telemark")).toContain("drugim kciukiem");
    // No zones, no keys, and the phone is not tilted.
    expect(text("screen")).not.toMatch(/pol[ae] [LP]\b|Esc|F11|mysz|obrac|obróc/);
  });

  it("names the key that pauses a replay, in the instructions and in the name of the picture", () => {
    expect(text("mouse")).toContain("Spacja");
    expect(UI_TEXT.jumpScreen.canvas("Hill", "mouse")).toContain("Spacja");
  });
});

const label = (steering: Steering, contest = false, letterShortcuts = true): string =>
  UI_TEXT.jumpScreen.canvas("Hill", steering, contest, letterShortcuts);

describe("the name of the picture of the jump", () => {
  it("describes the mouse and the keys, R included, only where there is a keyboard", () => {
    expect(label("mouse")).toContain("lewy przycisk albo R: jeszcze raz");
    expect(label("touch")).not.toMatch(/mysz|Esc|Z i X/);
    expect(label("tilt")).not.toMatch(/mysz|Esc|Z i X|pole [LP]/);
  });

  it("names no letter key once the shortcuts are off, and still names the mouse, the arrows, Spacja and Esc", () => {
    for (const contest of [false, true]) {
      const off = label("mouse", contest, false);
      expect(letterKeysIn(off)).toEqual([]);
      expect(off).toContain("mysz albo strzałki");
      expect(off).toContain("Spacja");
      expect(off).toContain("Esc");
    }
  });

  it("describes the zones on a touch screen and the thumbs when the phone is tilted", () => {
    expect(label("touch")).toContain("pola L i P");
    expect(label("tilt")).toContain("kciuk");
    expect(label("tilt")).toContain("przechylanie telefonu");
    expect(label("screen")).toContain("przesuwanie kciuka");
    expect(label("screen")).not.toMatch(/pol[ae] [LP]\b|przechylanie telefonu/);
  });

  it("says what the press after the jump does in a competition", () => {
    for (const steering of ALL) expect(label(steering, true)).toContain(": dalej;");
  });
});

describe("the way of steering", () => {
  it("is the mouse without a touch screen, whatever the settings of a finger say", () => {
    expect(steeringOf(false, true, "screen")).toBe("mouse");
  });

  it("is the tilt where it is on, and otherwise the finger on the zones or on the whole screen", () => {
    expect(steeringOf(true, true, "screen")).toBe("tilt");
    expect(steeringOf(true, true, "zones")).toBe("tilt");
    expect(steeringOf(true, false, "zones")).toBe("touch");
    expect(steeringOf(true, false, "screen")).toBe("screen");
  });
});
