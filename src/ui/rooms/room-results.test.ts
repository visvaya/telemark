import { describe, expect, it } from "vitest";
import { ROOMS_TEXT } from "../../text/ui-text";
import { longestJumpOf, roomResults, winnersOf } from "./room-results";
import { playerOf, viewOf } from "./test-support/views";

/** The text as the reader sees it, without the soft hyphens that only mark where a word may break. */
const plain = (text: string): string => text.replaceAll("\u00ad", "");

const p = (id: string, name: string, extra: Parameters<typeof playerOf>[0] = {}) =>
  playerOf({ id, name, own: false, host: false, ...extra });

describe("the rows of the room table", () => {
  it("hands over plain names for the table and the winner line to divide where they draw them", () => {
    const long = "Konstantynopolit";
    const view = viewOf({
      phase: "finished",
      round: 2,
      players: [
        p("a", long, {
          place: 1,
          totalPoints: 100,
          scores: [{ distanceM: 90, points: 50, fell: false }, null],
        }),
      ],
    });
    expect(roomResults(view).rows.map((row) => row.name)).toEqual([long]);
    expect(winnersOf(view)).toEqual([long]);
    expect(longestJumpOf(view)).toEqual({ distanceM: 90, name: long });
    expect(
      roomResults(view)
        .rows.map((row) => row.name)
        .join(""),
    ).not.toContain("\u00ad");
  });

  it("writes every distance with both decimals, or with one as DSJ2 does with its setting", () => {
    const view = viewOf({
      phase: "finished",
      round: 2,
      players: [
        p("a", "Ola", {
          place: 1,
          totalPoints: 100,
          scores: [
            { distanceM: 95, points: 50, fell: false },
            { distanceM: 100.5, points: 50, fell: true },
          ],
        }),
      ],
    });
    const distances = (halfMetres: boolean) =>
      roomResults(view, halfMetres).rows[0]?.cells.map((cell) => (cell.kind === "score" ? cell.distanceText : ""));
    expect(distances(false)).toEqual(["95,00", "100,50"]);
    expect(distances(true)).toEqual(["95,0", "100,5"]);
    expect(roomResults(view).rows[0]?.cells[0]).toMatchObject({ text: "95,00\u00a0m" });
    expect(roomResults(view, true).rows[0]?.cells[0]).toMatchObject({ text: "95,0\u00a0m" });
  });

  it("orders by the place of the view, never counting places again", () => {
    const view = viewOf({
      phase: "finished",
      round: 2,
      players: [
        p("a", "Ola", { place: 2, totalPoints: 999, scores: [{ distanceM: 120, points: 999, fell: false }, null] }),
        p("me", "Ala", {
          own: true,
          host: true,
          place: 1,
          totalPoints: 1,
          scores: [{ distanceM: 80, points: 1, fell: false }, null],
        }),
      ],
    });
    expect(roomResults(view).rows.map((row) => row.name)).toEqual(["Ala", "Ola"]);
    expect(roomResults(view).rows.map((row) => row.place)).toEqual([1, 2]);
  });

  it("keeps equal places the same number and keeps their order in the view", () => {
    const view = viewOf({
      phase: "finished",
      round: 2,
      players: [
        p("a", "Ola", { place: 2, totalPoints: 100 }),
        p("b", "Hania", { place: 1, totalPoints: 200 }),
        p("c", "Jan", { place: 2, totalPoints: 100 }),
      ],
    });
    const rows = roomResults(view).rows;
    expect(rows.map((row) => [row.name, row.place])).toEqual([
      ["Hania", 1],
      ["Ola", 2],
      ["Jan", 2],
    ]);
  });

  it("puts the players without a result after those with one", () => {
    const view = viewOf({
      phase: "finished",
      round: 2,
      players: [
        p("late", "Późny", { place: null, totalPoints: 0, joinsFromRound: 3 }),
        p("a", "Ola", { place: 2, totalPoints: 10 }),
        p("b", "Hania", { place: 1, totalPoints: 20 }),
      ],
    });
    expect(roomResults(view).rows.map((row) => row.name)).toEqual(["Hania", "Ola", "Późny"]);
  });

  it("gives a player who did not jump a word and zero points, not an empty cell", () => {
    const view = viewOf({
      phase: "finished",
      round: 2,
      players: [p("a", "Ola", { place: 1, totalPoints: 0, scores: [null, null] })],
    });
    const row = roomResults(view).rows[0];
    expect(row?.cells[0]).toMatchObject({ kind: "noJump", text: "Brak skoku" });
    expect(row?.cells[1]).toMatchObject({ kind: "noJump", text: "Brak skoku" });
    expect(row?.totalText).toBe("0,00");
  });

  it("names a fall beside the distance", () => {
    const view = viewOf({
      phase: "finished",
      round: 2,
      players: [
        p("a", "Ola", {
          place: 1,
          totalPoints: 10,
          scores: [{ distanceM: 88.25, points: 10, fell: true }, null],
        }),
      ],
    });
    const cell = roomResults(view).rows[0]?.cells[0];
    expect(cell).toMatchObject({ kind: "score", text: "88,25\u00a0m (upadek)" });
  });

  it("gives a player who joined later a dash for the earlier round", () => {
    const view = viewOf({
      phase: "finished",
      round: 2,
      players: [
        p("late", "Późny", {
          place: 1,
          totalPoints: 50,
          joinsFromRound: 2,
          scores: [null, { distanceM: 90, points: 50, fell: false }],
        }),
      ],
    });
    const row = roomResults(view).rows[0];
    expect(row?.cells[0]).toMatchObject({ kind: "earlier", text: "-" });
    expect(row?.cells[1]).toMatchObject({ kind: "score" });
  });

  it("marks the own row and leaves out a player who is no longer in the view", () => {
    const before = viewOf({
      phase: "finished",
      round: 2,
      players: [
        playerOf({ id: "me", name: "Ala", own: true, place: 1, totalPoints: 10 }),
        p("a", "Ola", { place: 2, totalPoints: 5 }),
      ],
    });
    expect(roomResults(before).rows.map((row) => [row.name, row.own])).toEqual([
      ["Ala", true],
      ["Ola", false],
    ]);
    const after = viewOf({
      phase: "finished",
      round: 2,
      players: [playerOf({ id: "me", name: "Ala", own: true, place: 1, totalPoints: 10 })],
    });
    expect(roomResults(after).rows.map((row) => row.name)).toEqual(["Ala"]);
  });
});

describe("the players still jumping", () => {
  it("lists the others of the round with their state and leaves out the own, the scored and the late joiner", () => {
    const view = viewOf({
      phase: "round",
      round: 1,
      seed: 7,
      players: [
        playerOf({ id: "me", name: "Ala", own: true, scores: [{ distanceM: 90, points: 50, fell: false }, null] }),
        p("flying", "Ola", { phase: "flying", scores: [null, null] }),
        p("gate", "Hania", { phase: "gate", scores: [null, null] }),
        p("offline", "Ewa", { connected: false, scores: [null, null] }),
        p("scored", "Jan", { scores: [{ distanceM: 95, points: 60, fell: false }, null] }),
        p("late", "Późny", { joinsFromRound: 2, scores: [null, null] }),
      ],
    });
    const results = roomResults(view);
    expect(results.jumping.map((row) => [row.name, plain(row.text)])).toEqual([
      ["Ola", "Skacze"],
      ["Hania", "Na belce"],
      ["Ewa", "Brak połączenia"],
    ]);
    expect(results.late.map((row) => [row.name, plain(row.text)])).toEqual([["Późny", "W następnej serii"]]);
  });

  it("says of a player who joined in the last round that they jump after a rematch", () => {
    const view = viewOf({
      phase: "round",
      round: 2,
      seed: 7,
      players: [
        playerOf({ id: "me", name: "Ala", own: true, scores: [{ distanceM: 90, points: 50, fell: false }, null] }),
        p("late", "Późny", { joinsFromRound: 3, scores: [null, null] }),
      ],
    });
    expect(roomResults(view).late).toEqual([{ id: "late", computer: false, name: "Późny", text: "Po rewanżu" }]);
  });

  it("puts every player of a running round in a shown row or in a list", () => {
    const cases = [
      {
        round: 1,
        phase: "round" as const,
        own: {
          id: "me",
          name: "Ala",
          own: true,
          host: true,
          scores: [{ distanceM: 90, points: 50, fell: false }, null],
        },
        lateFrom: 2,
        rows: ["me", "scored"] as string[],
        late: [["late", "W następnej serii"]],
        jumping: ["gate", "flying", "offline"],
        ownCell: "score",
      },
      {
        round: 2,
        phase: "round" as const,
        own: { id: "me", name: "Ala", own: true, host: true, scores: [null, null] },
        lateFrom: 3,
        rows: ["me", "scored"] as string[],
        late: [["late", "Po rewanżu"]],
        jumping: ["gate", "flying", "offline"],
        ownCell: "noJump",
      },
      {
        round: 1,
        phase: "between" as const,
        own: {
          id: "me",
          name: "Ala",
          own: true,
          host: true,
          scores: [{ distanceM: 90, points: 50, fell: false }, null],
        },
        lateFrom: 2,
        rows: ["me", "scored", "gate", "flying", "offline", "late"] as string[],
        late: [] as [string, string][],
        jumping: [] as string[],
        ownCell: "score",
      },
    ];
    for (const one of cases) {
      const view = viewOf({
        phase: one.phase,
        round: one.round,
        seed: 7,
        players: [
          playerOf(one.own),
          p("scored", "Ola", {
            scores: [
              { distanceM: 95, points: 60, fell: false },
              { distanceM: 93, points: 55, fell: false },
            ],
          }),
          p("gate", "Hania", { phase: "gate", joinsFromRound: 1, scores: [null, null] }),
          p("flying", "Ewa", { phase: "flying", joinsFromRound: 1, scores: [null, null] }),
          p("offline", "Jan", { connected: false, joinsFromRound: 1, scores: [null, null] }),
          p("late", "Późny", { joinsFromRound: one.lateFrom, scores: [null, null] }),
        ],
      });
      const results = roomResults(view);
      const round = one.round;
      const shown = results.rows.map((row) => row.id);
      expect(shown).toEqual(one.rows);
      const listed = [...results.jumping, ...results.late].map((row) => row.id);
      const where = [...shown, ...listed];
      expect(new Set(where).size).toBe(view.players.length);
      expect(shown.filter((id) => listed.includes(id))).toEqual([]);
      expect(view.players.filter((player) => !where.includes(player.id))).toEqual([]);
      expect(results.rows.find((row) => row.own)?.cells[round - 1]?.kind).toBe(one.ownCell);
      expect(results.late.map((row) => [row.id, plain(row.text)])).toEqual(one.late);
      expect(results.jumping.map((row) => row.id)).toEqual(one.jumping);
    }
  });

  it("lists nobody outside a running round", () => {
    const view = viewOf({
      phase: "between",
      round: 1,
      players: [p("a", "Ola", { phase: "gate", scores: [null, null] })],
    });
    expect(roomResults(view).jumping).toEqual([]);
  });

  it("shows a jump being sent as jumping, never as no jump", () => {
    const view = viewOf({
      phase: "round",
      round: 1,
      seed: 7,
      players: [playerOf({ id: "me", own: true, host: true, scores: [null, null] })],
    });
    const pending = { round: 1, seed: 7, inputs: "", sentOnGeneration: 1 };
    const cell = roomResults(view, false, pending).rows.find((row) => row.own)?.cells[0];
    expect(cell).toMatchObject({ kind: "pending", text: ROOMS_TEXT.state.jumping });
    expect(plain(cell?.text ?? "")).not.toBe(ROOMS_TEXT.table.noJump);
    expect(roomResults(view).rows.find((row) => row.own)?.cells[0]).toMatchObject({
      kind: "noJump",
      text: ROOMS_TEXT.table.noJump,
    });
    expect(roomResults(view, false, { ...pending, seed: 8 }).rows.find((row) => row.own)?.cells[0]).toMatchObject({
      kind: "noJump",
    });
    expect(roomResults(view, false, { ...pending, round: 2 }).rows.find((row) => row.own)?.cells[0]).toMatchObject({
      kind: "noJump",
    });
  });
});

describe("the winners and the longest jump", () => {
  it("names every shared first place", () => {
    const view = viewOf({
      phase: "finished",
      round: 2,
      players: [
        p("a", "Ola", { place: 1, totalPoints: 100, scores: [{ distanceM: 90, points: 50, fell: false }, null] }),
        p("b", "Hania", { place: 1, totalPoints: 100, scores: [{ distanceM: 91, points: 50, fell: false }, null] }),
        p("c", "Jan", { place: 3, totalPoints: 80, scores: [{ distanceM: 80, points: 40, fell: false }, null] }),
      ],
    });
    expect(winnersOf(view)).toEqual(["Ola", "Hania"]);
  });

  it("names only players with a score when a jump of zero points shares first place with no jump", () => {
    const view = viewOf({
      phase: "finished",
      round: 2,
      players: [
        p("zero", "Ola", {
          place: 1,
          totalPoints: 0,
          scores: [{ distanceM: 80, points: 0, fell: false }, null],
        }),
        p("none", "Hania", { place: 1, totalPoints: 0, scores: [null, null] }),
      ],
    });
    expect(winnersOf(view)).toEqual(["Ola"]);
  });

  it("names nobody when nobody jumped, even if the view gives a first place", () => {
    const view = viewOf({
      phase: "finished",
      round: 2,
      players: [p("a", "Ola", { place: 1, totalPoints: 0, scores: [null, null] })],
    });
    expect(winnersOf(view)).toEqual([]);
  });

  it("finds the longest jump of both rounds and who made it", () => {
    const view = viewOf({
      phase: "finished",
      round: 2,
      players: [
        p("a", "Ola", {
          place: 2,
          scores: [
            { distanceM: 90, points: 50, fell: false },
            { distanceM: 93.5, points: 55, fell: false },
          ],
        }),
        p("b", "Hania", {
          place: 1,
          scores: [
            { distanceM: 95, points: 60, fell: false },
            { distanceM: 90, points: 50, fell: false },
          ],
        }),
      ],
    });
    expect(longestJumpOf(view)).toEqual({ distanceM: 95, name: "Hania" });
    expect(longestJumpOf(viewOf({ phase: "finished", round: 2, players: [] }))).toBeNull();
  });
});
