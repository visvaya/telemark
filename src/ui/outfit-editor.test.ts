import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DEFAULT_OUTFIT } from "../game/outfit";
import { OutfitEditor } from "./outfit-editor";

describe("the parts of the outfit", () => {
  it("all keep the room for the arrow that marks the chosen one", () => {
    const shown = renderToStaticMarkup(
      createElement(OutfitEditor, { outfit: DEFAULT_OUTFIT, onChange: () => undefined }),
    );
    expect(shown.match(/class="contest-team-marker"/gu)).toHaveLength(5);
    expect(shown).toContain('class="row outfit-part outfit-part-chosen"');
  });
});
