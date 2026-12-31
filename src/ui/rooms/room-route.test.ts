import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BLOCKED_PARTS } from "../../challenge/blocked-words";
import type { RoomConnectionState } from "../../multiplayer/room-connection";
import { createRoomLink, type RoomLink } from "../../multiplayer/room-link";
import type { ChatLineMessage, RoomView } from "../../multiplayer/room-protocol";
import { ROOMS_TEXT } from "../../text/ui-text";
import { ChatPanel } from "./chat-panel";
import { MakeScreen } from "./make-screen";
import { RoomRoute, WaitingScreen } from "./room-route";
import { markChatRulesSeen } from "./rooms-memory";
import { mountOnFakeDom, playerOf, settled, viewOf } from "./test-support/views";

const KEY = "A".repeat(43);
/** Text as the reader sees it, without the soft hyphens that only mark where a word may break. */
const plain = (text: string): string => text.replaceAll("\u00ad", "");

const nothing = () => undefined;

function unreachableLink() {
  let clock = 0;
  const runs: (() => void)[] = [];
  const link = createRoomLink({
    openSocket: () => {
      throw new Error("no connection");
    },
    setTimer: (_afterMs, run) => {
      runs.push(run);
      return () => undefined;
    },
    nowMs: () => clock,
    random: () => 0,
    target: "ACDEFG",
    key: KEY,
    name: "Ala",
    revision: 1,
  });
  clock = 500;
  runs.at(-1)?.();
  return link;
}

describe("a room that cannot be reached", () => {
  it("says the code or the connection may be wrong, with another try and back", () => {
    const link = unreachableLink();
    expect(link.getState().unreachable).toBe(true);
    const html = renderToStaticMarkup(
      createElement(RoomRoute, {
        link,
        state: link.getState(),
        halfMetres: false,
        join: null,
        drawJump: () => createElement("div"),
        onLeaveRoom: nothing,
        onEndBack: nothing,
        updateNotice: null,
        setBackHandler: nothing,
      }),
    );
    expect(plain(html)).toContain("Brak połączenia z pokojem");
    expect(plain(html)).toContain("Kod pokoju może być błędny albo może nie być połączenia");
    expect(html).toContain("Spróbuj ponownie");
    expect(html).toContain("Wstecz");
    const trying = renderToStaticMarkup(
      createElement(RoomRoute, {
        link,
        state: { ...link.getState(), socket: "opening" },
        halfMetres: false,
        join: null,
        drawJump: () => createElement("div"),
        onLeaveRoom: nothing,
        onEndBack: nothing,
        updateNotice: null,
        setBackHandler: nothing,
      }),
    );
    expect(trying).toContain("Łączę z pokojem");
    expect(trying).not.toContain("Kod pokoju może być błędny");
    link.close();
  });
});

describe("a screen that waits", () => {
  it("has its line read with the heading, as the line comes together with its status", () => {
    const bottom = { name: "Pokój", value: "ACDEFG" };
    const html = renderToStaticMarkup(createElement(WaitingScreen, { text: "Czekaj", bottom, onBack: nothing }));
    const described = /<h1[^>]*aria-describedby="([^"]+)"/.exec(html)?.[1];
    expect(described).toBeDefined();
    expect(html).toContain(`<p id="${described}" class="note" role="status">Czekaj</p>`);
  });
});

describe("the chat of a player who is silenced", () => {
  it("says so once, without the refusal of a line that says the same", () => {
    const own = playerOf({ id: "me", own: true, silenced: true });
    const html = renderToStaticMarkup(
      createElement(ChatPanel, {
        view: viewOf({ players: [own] }),
        chat: [],
        hidden: new Set<string>(),
        refusal: "silenced",
        draft: "",
        onDraft: nothing,
        onSend: nothing,
        onOpenRules: nothing,
      }),
    );
    expect(html.split(ROOMS_TEXT.chat.silenced)).toHaveLength(2);
  });
});

const leader = playerOf({ id: "me", own: true, host: true });
const ola = playerOf({ id: "ola", name: "Ola" });

/** The route of a room already entered, over a link whose chat lines all leave. */
function inRoom(view: RoomView, state: Partial<RoomConnectionState> = {}) {
  const idle = unreachableLink();
  const link: RoomLink = { ...idle, chat: () => true };
  return createElement(RoomRoute, {
    link,
    state: { ...idle.getState(), phase: "inRoom", socket: "open", generation: 1, unreachable: false, view, ...state },
    halfMetres: false,
    join: null,
    drawJump: () => createElement("div"),
    onLeaveRoom: nothing,
    onEndBack: nothing,
    updateNotice: null,
    setBackHandler: nothing,
  });
}

describe("a connected room", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("closes the screen of a player once the lead has passed, as the echo of a chat line arrives", async () => {
    markChatRulesSeen();
    const screen = await mountOnFakeDom(inRoom(viewOf({ players: [leader, ola] })));
    await screen
      .all("input")
      .find((one) => one.props["placeholder"] !== undefined)
      ?.fire("onChange", { currentTarget: { value: "Hej" } });
    await screen.all("form")[0]?.fire("onSubmit", { preventDefault: nothing });
    await screen
      .all("button")
      .find((one) => one.text.includes("Ola"))
      ?.fire("onClick");
    expect(screen.all("button").map((one) => one.text)).not.toContain(ROOMS_TEXT.room.sendLink);
    const passed = [
      { ...leader, host: false },
      { ...ola, host: true },
    ];
    // The line's echo clears the field in the same commit, so the screen is settled after the view was stored.
    const echo: ChatLineMessage = { type: "chat", id: "me", name: "Ala", number: 1, nowMs: 10, text: "Hej" };
    await screen.render(inRoom(viewOf({ players: passed, hostId: "ola" }), { chat: [echo] }));
    expect(screen.all("button").map((one) => one.text)).toContain(ROOMS_TEXT.room.sendLink);
    await screen.unmount();
  });

  it("keeps a draft that was not sent when an old own line comes again after notices pushed it out", async () => {
    markChatRulesSeen();
    const view = viewOf();
    const old: ChatLineMessage = { type: "chat", id: "me", name: "Ala", number: 1, nowMs: 10, text: "Stara" };
    const screen = await mountOnFakeDom(inRoom(view, { chat: [old] }));
    await screen.render(inRoom(view, { chat: [] }));
    const field = () => screen.all("input").find((one) => one.props["placeholder"] !== undefined);
    await field()?.fire("onChange", { currentTarget: { value: "Nowa" } });
    await screen.all("form")[0]?.fire("onSubmit", { preventDefault: nothing });
    await screen.render(inRoom(view, { chat: [old], generation: 2 }));
    expect(field()?.props["value"]).toBe("Nowa");
    await screen.unmount();
  });

  it("takes back the word of a failed share once the link has been shared", async () => {
    const screen = await mountOnFakeDom(inRoom(viewOf()));
    const share = vi.fn<() => Promise<void>>().mockRejectedValueOnce(new Error("refused")).mockResolvedValue();
    vi.stubGlobal("navigator", { userAgent: "node", share });
    vi.stubGlobal("location", { origin: "http://game.test", pathname: "/" });
    const send = () => screen.all("button").find((one) => one.text === ROOMS_TEXT.room.sendLink);
    const failed = () => screen.all("p").some((one) => one.text === ROOMS_TEXT.room.shareFailed);
    await send()?.fire("onClick");
    await settled(nothing);
    expect(failed()).toBe(true);
    await send()?.fire("onClick");
    await settled(nothing);
    expect(failed()).toBe(false);
    await screen.unmount();
  });
});

describe("the errors of the form of a new room", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("marks the field the error is about, and clears it as that field changes", async () => {
    const screen = await mountOnFakeDom(
      createElement(MakeScreen, {
        savedName: "Ala",
        initialAccess: "open",
        onMake: () => Promise.resolve("refused"),
        onBack: nothing,
        focusOnEntry: false,
      }),
    );
    const fields = () => screen.all("input").slice(0, 2);
    const invalid = () => fields().map((one) => one.props["aria-invalid"]);
    const type = (index: number, value: string) =>
      fields()[index]?.fire("onChange", { currentTarget: { value }, nativeEvent: {} });
    const submit = () => screen.all("form")[0]?.fire("onSubmit", { preventDefault: nothing });
    await type(1, BLOCKED_PARTS[0] ?? "");
    await submit();
    expect(invalid()).toEqual([false, true]);
    await type(1, "Klub");
    expect(invalid()).toEqual([false, false]);
    await submit();
    await settled(nothing);
    // What the server says is about neither field.
    expect(invalid()).toEqual([false, false]);
    expect(screen.all("p").some((one) => one.text === "refused")).toBe(true);
    await type(1, "Klub 2");
    expect(screen.all("p").some((one) => one.text === "refused")).toBe(false);
    await screen.unmount();
  });
});
