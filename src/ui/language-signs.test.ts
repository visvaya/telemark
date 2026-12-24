import { describe, expect, it } from "vitest";
import { EXTRA_SIGNS, showSignFaces } from "./language-signs";

/** What the stacks of app.css read their face of signs from, as the page's root element holds it. */
function root() {
  const set = new Map<string, string>();
  return {
    set,
    setProperty: (name: string, value: string | null) => set.set(name, value ?? ""),
    removeProperty: (name: string) => {
      set.delete(name);
      return "";
    },
  };
}

describe("the faces of the signs on the screens", () => {
  it("are the device's own for a language with signs of its own, when the player chooses them", () => {
    const style = root();
    showSignFaces("ja", "system", style);
    expect([...style.set]).toEqual([["--font-signs", EXTRA_SIGNS.ja?.deviceFaces]]);
    showSignFaces("ja", "pixel", style);
    expect([...style.set]).toEqual([]);
  });

  it("stay the stylesheet's own in a language the game's fonts draw, whatever was chosen in another", () => {
    const style = root();
    showSignFaces("ja", "system", style);
    showSignFaces("de", "system", style);
    expect([...style.set]).toEqual([]);
  });
});
