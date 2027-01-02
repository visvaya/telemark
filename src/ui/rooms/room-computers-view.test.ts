import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ROOM_RIVALS } from "../../game/competition-rivals";
import type { RoomComputerView, RoomScoreView, RoomView } from "../../multiplayer/room-protocol";
import { ROOMS_TEXT, UI_TEXT } from "../../text/ui-text";
import { cupRows, longestJumpOf, roomResults, winnersOf } from "./room-results";
import { WaitStage } from "./room-stages";
import { RoomTable } from "./room-table";
import { SettingsScreen } from "./settings-screen";
import { playerOf, viewOf } from "./test-support/views";

const nothing = () => undefined;
const jump = (distanceM: number, points: number): RoomScoreView => ({ distanceM, points, fell: false });
const [first, second] = ROOM_RIVALS;

const computerOf = (person: number, over: Partial<RoomComputerView> = {}): RoomComputerView => ({
  person,
  scores: [null, null],
  totalPoints: 0,
  place: null,
  cupPoints: 0,
  cupPlace: null,
  lastCupPoints: 0,
  ...over,
});

const me = playerOf({
  id: "me",
  name: "Ala",
  own: true,
  host: true,
  scores: [jump(80, 60), null],
  totalPoints: 60,
  place: 2,
});

/** The first round of a hill: the viewer and one computer have jumped, another computer has not. */
const running = (): RoomView =>
  viewOf({
    phase: "round",
    round: 1,
    seed: 7,
    players: [me],
    computerLevel: 2,
    computers: [computerOf(0, { scores: [jump(95, 90), null], totalPoints: 90, place: 1 }), computerOf(1)],
  });

describe("computer jumpers in the room tables", () => {
  it("rank among the people by the server's place, under their own name and flag", () => {
    const { rows } = roomResults(running());
    expect(rows.map((row) => [row.name, row.country, row.place])).toEqual([
      [first?.name, first?.country, 1],
      ["Ala", null, 2],
    ]);
  });

  it("are among those still jumping until their jump is there", () => {
    const results = roomResults(running());
    expect(results.jumping).toEqual([
      { id: "cpu-1", name: second?.name, computer: true, text: ROOMS_TEXT.state.flying },
    ]);
    expect(results.late).toEqual([]);
  });

  it("can win a hill and the competition, and make the longest jump", () => {
    const over = viewOf({ ...running(), phase: "finished", round: 2, seed: null });
    expect(winnersOf(over)).toEqual([first?.name]);
    expect(longestJumpOf(over)).toEqual({ distanceM: 95, name: first?.name });
    const cup = viewOf({
      ...over,
      hillIds: ["own-3", "own-5"],
      players: [{ ...me, cupPoints: 80, cupPlace: 2 }],
      computers: [computerOf(0, { cupPoints: 100, cupPlace: 1, lastCupPoints: 100 })],
    });
    expect(cupRows(cup).map((row) => [row.name, row.totalText])).toEqual([
      [first?.name, "100"],
      ["Ala", "80"],
    ]);
    expect(winnersOf(cup)).toEqual([first?.name]);
  });

  it("show their flag in the table and open no player screen, while a person's name does", () => {
    const view = viewOf({
      ...running(),
      players: [me, playerOf({ id: "ola", name: "Ola", scores: [jump(70, 40), null], totalPoints: 40, place: 3 })],
    });
    const html = renderToStaticMarkup(
      createElement(RoomTable, {
        rows: roomResults(view).rows,
        columns: [{ round: 1, label: "1" }],
        caption: "table",
        onOpenPlayer: nothing,
      }),
    );
    expect(html).toContain(`aria-label="${UI_TEXT.flags.countryName[first?.country ?? "PL"]}"`);
    expect(html).toContain('data-room-player="ola"');
    expect(html).not.toContain('data-room-player="cpu-0"');
  });

  it("stand in the waiting list without a button", () => {
    const view = running();
    const html = renderToStaticMarkup(
      createElement(WaitStage, { view, results: roomResults(view), onOpenPlayer: nothing }),
    );
    expect(html).toContain(ROOMS_TEXT.state.flying);
    expect(html).not.toContain("<button");
  });
});

const settings = (over: Partial<RoomView>) =>
  renderToStaticMarkup(
    createElement(SettingsScreen, {
      view: viewOf(over),
      refusal: null,
      onAccess: nothing,
      onNewCode: nothing,
      onPlaces: nothing,
      onComputers: nothing,
      onChatOn: nothing,
      onUnban: nothing,
      onBack: nothing,
      reconnecting: false,
    }),
  );

describe("the setting of computer jumpers", () => {
  it("offers none and every level while the room is in the lobby", () => {
    const html = settings({ computerLevel: null });
    expect(html).toContain(ROOMS_TEXT.computers.label);
    for (const name of [ROOMS_TEXT.computers.off, ...UI_TEXT.competition.levels]) {
      expect(html).toContain(`>${name}</option>`);
    }
  });

  it("is not there once the competition runs", () => {
    expect(settings({ phase: "between", round: 1 })).not.toContain(ROOMS_TEXT.computers.label);
  });
});
