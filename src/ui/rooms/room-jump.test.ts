import { describe, expect, it } from "vitest";
import { ROOM, lastJumpStartMs } from "../../multiplayer/room-rules";
import { playerOf, viewOf } from "../../multiplayer/test-support/room-views";
import {
  gateSaid,
  gateSecondsLeft,
  jumpNoticeLines,
  typingGoesOnUntil,
  jumpRefusalLine,
  livePlateRows,
  roomJumpPlan,
  type LivePlateRow,
  type OwnJump,
  type RoomScene,
} from "./room-jump";

const HILL = "own-3";
const IN_ROUND: RoomScene = {
  phase: "inRoom",
  view: viewOf({
    phase: "round",
    round: 1,
    hillId: HILL,
    seed: 7,
    roundStartsAtMs: 0,
    roundEndsAtMs: ROOM.ROUND_MS,
    nowMs: 1000,
  }),
};
const ROUND_VIEW = IN_ROUND.view;
if (ROUND_VIEW === null) throw new TypeError("no round view");

const own = (overrides: Partial<OwnJump> = {}): OwnJump => ({
  seed: 7,
  round: 1,
  endsAtMs: ROOM.ROUND_MS,
  leftGate: false,
  done: false,
  ...overrides,
});

const withView = (overrides: Parameters<typeof viewOf>[0] = {}, scene: RoomScene = IN_ROUND): RoomScene => ({
  phase: scene.phase,
  view: viewOf({
    phase: "round",
    round: 1,
    hillId: HILL,
    seed: 7,
    roundStartsAtMs: 0,
    roundEndsAtMs: ROOM.ROUND_MS,
    nowMs: 1000,
    ...overrides,
  }),
});

/** The text as the reader sees it, without the soft hyphens that only mark where a word may break. */
const plain = (text: string): string => text.replaceAll("\u00ad", "");

/** The plan of a running round of two hills for a player who jumps from a later round. */
const joiningLate = (round: number, joinsFromRound: number) =>
  roomJumpPlan(
    {
      phase: "inRoom",
      view: viewOf({ phase: "round", round, hillIds: [HILL, "own-3"], hillId: HILL, seed: 7 }, { joinsFromRound }),
    },
    null,
  );

describe("which screen follows a room view", () => {
  it("shows the jump in a round when the player takes part, has no score and no jump of this seed", () => {
    const plan = roomJumpPlan(IN_ROUND, null);
    expect(plan).toMatchObject({ screen: "jump", key: "1:7", seed: 7, round: 1, continued: false });
    expect(plan.screen === "jump" && plan.lastStartMs).toBe(lastJumpStartMs(ROOM.ROUND_MS));
  });

  it("keys a jump by its round and seed alone, not by the room code", () => {
    const first = roomJumpPlan(IN_ROUND, null);
    const second = roomJumpPlan(withView({ code: "JHKMPQ" }), null);
    expect(first.screen === "jump" && first.key).toBe("1:7");
    expect(second.screen === "jump" && second.key).toBe(first.screen === "jump" && first.key);
  });

  it("gives the same hill object for two plans of the same view", () => {
    const first = roomJumpPlan(IN_ROUND, null);
    const second = roomJumpPlan(IN_ROUND, null);
    expect(first.screen === "jump" && first.hill).not.toBeNull();
    expect(first.screen === "jump" && first.hill).toBe(second.screen === "jump" && second.hill);
  });

  it("goes back to the room with the time over when the jumper is still on the gate as it ends", () => {
    const ended = roomJumpPlan(
      withView({ phase: "between", seed: null }, { phase: "inRoom", view: ROUND_VIEW }),
      own(),
    );
    expect(ended).toEqual({ screen: "room", notices: [{ kind: "timeOver" }] });
  });

  it("goes back to the room with the time over when the time to start has passed on the gate", () => {
    const late = withView({ nowMs: lastJumpStartMs(ROOM.ROUND_MS) });
    expect(roomJumpPlan(late, own())).toEqual({ screen: "room", notices: [{ kind: "timeOver" }] });
    expect(roomJumpPlan(late, null)).toEqual({ screen: "room", notices: [{ kind: "timeOver" }] });
  });

  it("keeps an airborne jump after the round ends and says the round ended when the player goes on", () => {
    const between: RoomScene = {
      phase: "inRoom",
      view: viewOf({
        phase: "between",
        round: 1,
        hillId: HILL,
        seed: null,
        roundStartsAtMs: null,
        roundEndsAtMs: null,
        nowMs: 1000,
      }),
    };
    const flying = own({ leftGate: true });
    expect(roomJumpPlan(between, flying)).toMatchObject({ screen: "jump", continued: true, seed: 7 });
    const done = own({ leftGate: true, done: true });
    expect(roomJumpPlan(between, done)).toEqual({
      screen: "room",
      notices: [{ kind: "roundEnded" }, { kind: "notCounted" }],
    });
    const scored: RoomScene = {
      phase: "inRoom",
      view: viewOf(
        {
          phase: "between",
          round: 1,
          hillId: HILL,
          seed: null,
          roundStartsAtMs: null,
          roundEndsAtMs: null,
          nowMs: 1000,
        },
        { scores: [{ distanceM: 100, points: 50, fell: false }, null] },
      ),
    };
    expect(roomJumpPlan(scored, done)).toEqual({ screen: "room", notices: [] });
    const lapsed = own({ done: true });
    expect(roomJumpPlan(between, lapsed)).toEqual({ screen: "room", notices: [{ kind: "timeOver" }] });
  });

  it("goes to the room once scored and gone on and never starts the same seed twice", () => {
    const done = own({ leftGate: true, done: true });
    expect(roomJumpPlan(IN_ROUND, done)).toEqual({ screen: "room", notices: [] });
    const scoredView = withView({}, { phase: "inRoom", view: ROUND_VIEW });
    expect(roomJumpPlan(scoredView, done)).toEqual({ screen: "room", notices: [] });
  });

  it("starts afresh with a new key when another seed or a rematch shows while the old jump is shown", () => {
    const next = withView({ round: 2, seed: 9 });
    const old = own({ leftGate: true });
    const plan = roomJumpPlan(next, old);
    expect(plan).toMatchObject({ screen: "jump", key: "2:9", seed: 9, round: 2, continued: false });
  });

  it("sends a late joiner to the room with the round they jump from", () => {
    const scene: RoomScene = {
      phase: "inRoom",
      view: viewOf(
        {
          phase: "round",
          round: 1,
          hillId: HILL,
          seed: 7,
          roundStartsAtMs: 0,
          roundEndsAtMs: ROOM.ROUND_MS,
          nowMs: 1000,
        },
        { joinsFromRound: 2 },
      ),
    };
    expect(roomJumpPlan(scene, null)).toEqual({ screen: "room", notices: [{ kind: "fromRound", round: 2 }] });
  });

  it("numbers the round on its hill, and names the next hill instead of its first round", () => {
    expect(joiningLate(3, 4)).toEqual({ screen: "room", notices: [{ kind: "fromRound", round: 2 }] });
    expect(joiningLate(2, 3)).toEqual({ screen: "room", notices: [{ kind: "fromNextHill" }] });
  });

  it("sends a player who joined in the last round to the room with the word of a rematch", () => {
    const scene: RoomScene = {
      phase: "inRoom",
      view: viewOf(
        {
          phase: "round",
          round: 2,
          hillId: HILL,
          seed: 9,
          roundStartsAtMs: 0,
          roundEndsAtMs: ROOM.ROUND_MS,
          nowMs: 1000,
        },
        { joinsFromRound: 3 },
      ),
    };
    expect(roomJumpPlan(scene, null)).toEqual({ screen: "room", notices: [{ kind: "fromRematch" }] });
  });

  it("sends a page loaded again with an own score already in the view to the room", () => {
    const scoredView: RoomScene = {
      phase: "inRoom",
      view: viewOf(
        {
          phase: "round",
          round: 1,
          hillId: HILL,
          seed: 7,
          roundStartsAtMs: 0,
          roundEndsAtMs: ROOM.ROUND_MS,
          nowMs: 1000,
        },
        { scores: [{ distanceM: 100, points: 50, fell: false }, null] },
      ),
    };
    expect(roomJumpPlan(scoredView, null)).toEqual({ screen: "room", notices: [] });
  });

  it("keeps the jump while reconnecting", () => {
    const scene: RoomScene = { phase: "reconnecting", view: ROUND_VIEW };
    expect(roomJumpPlan(scene, own())).toMatchObject({ screen: "jump", continued: true });
    expect(roomJumpPlan(scene, own({ leftGate: true }))).toMatchObject({ screen: "jump", continued: true });
  });

  it("shows the end screen at once when the connection ended", () => {
    expect(roomJumpPlan({ phase: "ended", view: ROUND_VIEW }, own({ leftGate: true }))).toEqual({
      screen: "ended",
    });
  });

  it("sends an unknown hill to the room with a line to reload the game", () => {
    const unknown = withView({ hillId: "no-such-hill" });
    expect(roomJumpPlan(unknown, null)).toEqual({ screen: "room", notices: [{ kind: "reload" }] });
  });

  it("waits without a view", () => {
    expect(roomJumpPlan({ phase: "connecting", view: null }, null)).toEqual({ screen: "waiting" });
  });
});

const other = (id: string, name: string, extra: Parameters<typeof playerOf>[0] = {}) =>
  playerOf({ id, name, own: false, host: false, number: 1, ...extra });

const plateView = (players: ReturnType<typeof playerOf>[], overrides = {}) =>
  viewOf({
    phase: "round",
    round: 1,
    hillId: HILL,
    seed: 7,
    roundStartsAtMs: 0,
    roundEndsAtMs: ROOM.ROUND_MS,
    nowMs: 1000,
    players,
    ...overrides,
  });

describe("the plate of the others", () => {
  it("starts in the order of the view and keeps only others who take part", () => {
    const view = plateView([
      playerOf({ id: "me", name: "Me", own: true }),
      other("a", "Ola"),
      other("b", "Hania"),
      other("c", "Late", { joinsFromRound: 2 }),
    ]);
    expect(livePlateRows([], view).map((row) => row.name)).toEqual(["Ola", "Hania"]);
    expect(livePlateRows([], plateView([playerOf({ id: "me", name: "Me", own: true })]))).toEqual([]);
  });

  it("hands over plain names for the plate to divide where it draws them", () => {
    const long = "Konstantynopolit";
    const rows = livePlateRows([], plateView([other("a", long)]));
    expect(rows.map((row) => row.name)).toEqual([long]);
    expect(rows.map((row) => row.name).join("")).not.toContain("\u00ad");
  });

  it("reads the distance, flying, gate and lost connection of each other player", () => {
    const view = plateView([
      playerOf({ id: "me", name: "Me", own: true }),
      other("a", "Ola", { scores: [{ distanceM: 95, points: 60, fell: false }, null] }),
      other("b", "Hania", { phase: "flying" }),
      other("c", "Jan", { phase: "gate" }),
      other("d", "Ewa", { connected: false }),
    ]);
    const rows = livePlateRows([], view);
    expect(rows.map((row) => [row.name, row.state])).toEqual([
      ["Ola", "distance"],
      ["Hania", "flying"],
      ["Jan", "gate"],
      ["Ewa", "offline"],
    ]);
    expect(rows[0]?.distanceM).toBe(95);
  });

  it("moves a player whose state changed in the new view to the front and keeps the rest in order", () => {
    const first = plateView([
      playerOf({ id: "me", name: "Me", own: true }),
      other("a", "Ola"),
      other("b", "Hania"),
      other("c", "Jan"),
    ]);
    const one = livePlateRows([], first);
    const second = plateView([
      playerOf({ id: "me", name: "Me", own: true }),
      other("a", "Ola"),
      other("b", "Hania", { phase: "flying" }),
      other("c", "Jan"),
    ]);
    const two = livePlateRows(one, second);
    expect(two.map((row) => row.name)).toEqual(["Hania", "Ola", "Jan"]);
    const third = plateView([
      playerOf({ id: "me", name: "Me", own: true }),
      other("a", "Ola"),
      other("b", "Hania", { phase: "flying" }),
      other("c", "Jan", { scores: [{ distanceM: 101, points: 70, fell: false }, null] }),
    ]);
    const three = livePlateRows(two, third);
    expect(three.map((row) => row.name)).toEqual(["Jan", "Hania", "Ola"]);
    const same = livePlateRows(two, second);
    expect(same.map((row) => row.name)).toEqual(["Hania", "Ola", "Jan"]);
  });

  it("keeps a previous row when the same state arrives again", () => {
    const view = plateView([other("a", "Ola"), other("b", "Hania")]);
    const previous: LivePlateRow[] = livePlateRows([], view);
    expect(livePlateRows(previous, view)).toEqual(previous);
  });
});

describe("the line of a refused jump", () => {
  it("says again that the server did not count the jump, then the reason", () => {
    expect(plain(jumpRefusalLine({ reason: "tooFast" }, own({ leftGate: true }), ROUND_VIEW) ?? "")).toBe(
      "Serwer nie zaliczył tego skoku. Skok przyszedł za wcześnie.",
    );
    expect(plain(jumpRefusalLine({ reason: "badInputs" }, own({ leftGate: true }), ROUND_VIEW) ?? "")).toBe(
      "Serwer nie zaliczył tego skoku. Skok ma nieprawidłowe dane.",
    );
  });

  it("hides the refusal of an earlier round so it never hides a line of the round in the view", () => {
    const round2 = viewOf({
      phase: "round",
      round: 2,
      hillId: HILL,
      seed: 9,
      roundStartsAtMs: 0,
      roundEndsAtMs: ROOM.ROUND_MS,
      nowMs: 1000,
    });
    expect(jumpRefusalLine({ reason: "tooFast" }, own({ leftGate: true, round: 1 }), round2)).toBeNull();
    expect(plain(jumpRefusalLine({ reason: "tooFast" }, own({ leftGate: true, round: 2 }), round2) ?? "")).toContain(
      "Skok przyszedł za wcześnie.",
    );
    expect(jumpRefusalLine({ reason: "tooFast" }, own({ leftGate: false }), ROUND_VIEW)).toBeNull();
    expect(jumpRefusalLine({ reason: "failed" }, own({ leftGate: true }), ROUND_VIEW)).toBeNull();
  });
});

describe("the lines about the last jump", () => {
  const between = viewOf({
    phase: "between",
    round: 1,
    hillId: HILL,
    seed: null,
    roundStartsAtMs: null,
    roundEndsAtMs: null,
    nowMs: 1000,
  });
  const used = own({ leftGate: true });

  it("gives the refusal with its reason when the jump was refused during the round", () => {
    expect(jumpNoticeLines([], { reason: "tooFast" }, used, ROUND_VIEW).map(plain)).toEqual([
      "Serwer nie zaliczył tego skoku. Skok przyszedł za wcześnie.",
    ]);
    expect(jumpNoticeLines([], { reason: "badInputs" }, used, ROUND_VIEW).map(plain)).toEqual([
      "Serwer nie zaliczył tego skoku. Skok ma nieprawidłowe dane.",
    ]);
  });

  it("leaves out the general line when the jump was refused and the round is over", () => {
    expect(
      jumpNoticeLines([{ kind: "roundEnded" }, { kind: "notCounted" }], { reason: "tooFast" }, used, between).map(
        plain,
      ),
    ).toEqual(["Seria się skończyła.", "Serwer nie zaliczył tego skoku. Skok przyszedł za wcześnie."]);
  });

  it("says the general line once when the jump was not counted and no reason is known", () => {
    expect(jumpNoticeLines([{ kind: "roundEnded" }, { kind: "notCounted" }], null, used, between).map(plain)).toEqual([
      "Seria się skończyła.",
      "Serwer nie zaliczył tego skoku.",
    ]);
  });

  it("ignores a refusal of an earlier round", () => {
    const round2 = viewOf({
      phase: "round",
      round: 2,
      hillId: HILL,
      seed: 9,
      roundStartsAtMs: 0,
      roundEndsAtMs: ROOM.ROUND_MS,
      nowMs: 1000,
    });
    expect(jumpNoticeLines([], { reason: "tooFast" }, own({ leftGate: true, round: 1 }), round2)).toEqual([]);
    expect(
      jumpNoticeLines([{ kind: "notCounted" }], { reason: "tooFast" }, own({ leftGate: true, round: 1 }), round2),
    ).toEqual(["Serwer nie zaliczył tego skoku."]);
  });

  it("keeps the general line for an unrelated refusal and leaves it to its own screen", () => {
    expect(jumpNoticeLines([{ kind: "notCounted" }], { reason: "failed" }, used, ROUND_VIEW)).toEqual([
      "Serwer nie zaliczył tego skoku.",
    ]);
  });

  it("names the jump after a rematch for a player who joined in the last round", () => {
    expect(jumpNoticeLines([{ kind: "fromRematch" }], null, null, ROUND_VIEW)).toEqual(["Skaczesz po rewanżu."]);
  });
});

describe("the time to start on the gate", () => {
  it("counts the whole seconds up to the last moment a jump may start", () => {
    expect(gateSecondsLeft(62_000, 0)).toBe(62);
    expect(gateSecondsLeft(62_000, 32_000)).toBe(30);
    expect(gateSecondsLeft(62_000, 32_001)).toBe(30);
    expect(gateSecondsLeft(62_000, 47_000)).toBe(15);
    expect(gateSecondsLeft(62_000, 62_000)).toBe(0);
  });

  it("is over once that moment has passed, as the jump lapses", () => {
    expect(gateSecondsLeft(62_000, 62_001)).toBeNull();
  });

  it("is said on entering the gate and once more at 15 s", () => {
    let now: number | null = null;
    const said = [40, 39, 16, 15, 14, 3].map((left) => (now = gateSaid(now, left)));
    expect(said).toEqual([40, 40, 40, 15, 15, 15]);
  });

  it("is said once when the gate is entered with less than 15 s left", () => {
    expect(gateSaid(null, 12)).toBe(12);
    expect(gateSaid(12, 11)).toBe(12);
  });
});

describe("keys right after typing", () => {
  it("are still typing within a second of the last one, which moves the end along", () => {
    expect(typingGoesOnUntil(1000, 999, 4000)).toBe(1999);
  });

  it("are the game's from the latest moment on, however many keys came before it", () => {
    expect(typingGoesOnUntil(3900, 3500, 4000)).toBe(4000);
    expect(typingGoesOnUntil(4000, 4000, 4000)).toBeNull();
  });

  it("are the game's after a second without a key", () => {
    expect(typingGoesOnUntil(1000, 1000, 4000)).toBeNull();
  });
});
