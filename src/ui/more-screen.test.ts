import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MoreScreen } from "./more-screen";

function more(): string {
  return renderToStaticMarkup(
    createElement(MoreScreen, {
      originalCount: 0,
      gameFiles: {},
      filesRemembered: true,
      onChooseFiles: () => Promise.resolve(null),
      onForgetFiles: () => Promise.resolve(true),
      offline: { state: null, updates: null },
      diagnostics: false,
      onOpen: () => undefined,
      onBack: () => undefined,
      focusOnEntry: false,
    }),
  );
}

describe("the message of the More screen", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("stays mounted while it has nothing to say", () => {
    expect(more()).toContain('<p class="note" role="status"></p>');
  });
});
