import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { createPlayerInput } from "../game/player-input";
import { useGoOn } from "./held-veil";

type WaysBack = ReturnType<typeof useGoOn>;

/** A jump on a touch screen that waits for the player, with the menu closed, and the ways back its screen gets. */
function waitingJump() {
  const input = createPlayerInput();
  const menu = { menuOpen: false, held: true, release: () => undefined, closeMenu: () => undefined };
  const hands = { controls: "touch" as const, resetHands: () => input.reset() };
  const ways: WaysBack[] = [];
  function Screen() {
    ways.push(useGoOn(menu, hands, { current: null }));
    return null;
  }
  renderToStaticMarkup(createElement(Screen));
  return { input, ways };
}

describe("the ways back into a waiting jump", () => {
  it.each([
    { through: "the press on the veil", goBack: (back: WaysBack) => back.goOn(true) },
    { through: "the menu's button", goBack: (back: WaysBack) => back.resume() },
  ])("through $through drop what a finger dragged meanwhile", ({ goBack }) => {
    const t = waitingJump();
    t.input.addMotion(40);
    t.ways.forEach(goBack);
    expect(t.input.takeFrame().dy).toBe(0);
  });
});
