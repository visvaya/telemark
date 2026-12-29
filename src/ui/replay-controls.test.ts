import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { UI_TEXT } from "../text/ui-text";
import { ReplayControls } from "./replay-controls";

const nothing = () => undefined;

function controls(changes: Partial<Parameters<typeof ReplayControls>[0]> = {}): string {
  return renderToStaticMarkup(
    createElement(ReplayControls, {
      replay: { speed: 1, paused: false, origin: "own" },
      position: () => null,
      onSeek: nothing,
      slider: false,
      onTogglePause: nothing,
      onSpeed: nothing,
      onFromStart: nothing,
      onBack: nothing,
      backLabel: UI_TEXT.jumpScreen.replay.end,
      note: null,
      inert: false,
      ...changes,
    }),
  );
}

describe("the pause button of the replay controls", () => {
  it("says pause while the replay plays", () => {
    expect(controls()).toContain(`>${UI_TEXT.jumpScreen.pauseTitle}<`);
  });

  it("says resume while the replay is paused", () => {
    const paused = controls({ replay: { speed: 1, paused: true, origin: "own" } });
    expect(paused).toContain(`>${UI_TEXT.competition.resume}<`);
    expect(paused).not.toContain(`>${UI_TEXT.jumpScreen.pauseTitle}<`);
  });
});

describe("the export row of the replay controls", () => {
  it("is offered only when there is something to export", () => {
    expect(controls({ onExport: nothing })).toContain(UI_TEXT.replays.rplExport);
    expect(controls()).not.toContain(UI_TEXT.replays.rplExport);
  });
});
