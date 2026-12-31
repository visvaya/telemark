import { describe, expect, it } from "vitest";
import type { ChatRefusal, ConnectionPhase, RoomConnectionState } from "../../multiplayer/room-connection";
import type { ChatLineMessage, NoticeMessage } from "../../multiplayer/room-protocol";
import {
  chatBlocked,
  chatEntryKeys,
  chatRefusalText,
  chatSenderName,
  chatSpeech,
  rememberOwnKeys,
  newChatEntries,
  noticeText,
  settleWaitingChat,
  visibleChat,
  type WaitingChat,
} from "./chat-model";
import { clampChatDraft } from "./names";
import { playerOf, viewOf } from "./test-support/views";

/** The text as the reader sees it, without the soft hyphens that only mark where a word may break. */
const plain = (text: string): string => text.replaceAll("\u00ad", "");

const line = (overrides: Partial<ChatLineMessage> = {}): ChatLineMessage => ({
  type: "chat",
  id: "one",
  name: "Ala",
  number: 1,
  nowMs: 1000,
  text: "Cześć",
  ...overrides,
});

const notice = (kind: NoticeMessage["kind"], name = "Ala"): NoticeMessage => ({
  type: "event",
  kind,
  id: "one",
  name,
});

describe("the chat of a room", () => {
  it("hides the lines of a hidden person but keeps system notices", () => {
    const chat = [line(), notice("joined"), line({ id: "two", name: "Ola", text: "Hej" })] as const;
    expect(visibleChat(chat, new Set(["one"]))).toEqual([
      notice("joined"),
      line({ id: "two", name: "Ola", text: "Hej" }),
    ]);
    expect(visibleChat(chat, new Set())).toHaveLength(3);
  });

  it("words notices and names senders, telling players of one name apart by number", () => {
    const players = [playerOf({ id: "one", name: "Ala", number: 2 }), playerOf({ id: "two", name: "Ala", number: 1 })];
    expect(noticeText(notice("joined"), players)).toBe("Ala #2 wchodzi do pokoju.");
    expect(noticeText(notice("left"), players)).toBe("Ala #2 wychodzi z pokoju.");
    expect(plain(noticeText(notice("removed"), players))).toBe("Prowadzący wyrzuca: Ala #2.");
    expect(plain(noticeText(notice("banned"), players))).toBe("Prowadzący blokuje wejście: Ala #2.");
    expect(noticeText(notice("host"), players)).toBe("Ala #2 prowadzi teraz pokój.");
    expect(chatSpeech(line({ id: "one", name: "Ala" }), players)).toBe("Ala #2: Cześć");
    expect(chatSpeech(notice("joined"), players)).toBe("Ala #2 wchodzi do pokoju.");
  });

  it("hands over plain names for the chat to divide where it draws them, also in what it speaks", () => {
    const long = "Konstantynopolit";
    const players = [playerOf({ id: "one", name: long, number: 2 })];
    expect(chatSenderName(line({ id: "one", name: long }), players)).toBe(`${long} #2`);
    expect(chatSenderName(line({ id: "one", name: long }), players)).not.toContain("\u00ad");
    expect(noticeText(notice("joined", long), players)).toBe(`${long} #2 wchodzi do pokoju.`);
    expect(noticeText(notice("joined", long), players)).not.toContain("\u00ad");
    expect(chatSpeech(line({ id: "one", name: long }), players)).toBe(`${long} #2: Cześć`);
    expect(chatSpeech(notice("removed", long), players)).not.toContain("\u00ad");
  });

  it("says why the chat line was refused", () => {
    expect(plain(chatRefusalText("chatTooFast"))).toBe(
      "Za szybko wysyłasz wiadomości. Za chwilę możesz spróbować ponownie.",
    );
    expect(plain(chatRefusalText("silenced"))).toBe("Prowadzący wyciszył twoje wiadomości.");
    expect(plain(chatRefusalText("chatOff"))).toBe("Czat jest wyłączony.");
    expect(plain(chatRefusalText("badText"))).toBe("Wiadomość jest pusta albo ma niedozwolone znaki.");
  });

  it("gives way to a line when chat is off or the player is silenced", () => {
    const own = playerOf({ id: "me", own: true });
    expect(chatBlocked(viewOf({ chatOn: true }), own)).toBeNull();
    expect(chatBlocked(viewOf({ chatOn: false }), own)).toBe("chatOff");
    expect(chatBlocked(viewOf({ chatOn: true }), { ...own, silenced: true })).toBe("silenced");
  });

  it("finds only the entries that arrived after the previous list, also when the list is capped", () => {
    const first = line({ number: 1 });
    const second = line({ number: 2, text: "Druga" });
    const third = line({ number: 3, text: "Trzecia" });
    expect(newChatEntries([], [first])).toEqual([first]);
    expect(newChatEntries([], [])).toEqual([]);
    expect(newChatEntries([first], [first, second])).toEqual([second]);
    expect(newChatEntries([first, second], [second, third])).toEqual([third]);
    expect(newChatEntries([first, second], [first, second])).toEqual([]);
  });

  it("gives every chat entry its own key, also when the same notice repeats", () => {
    const leadA = notice("host", "Ala");
    const leadB = notice("host", "Ola");
    const keys = chatEntryKeys([leadA, leadB, leadA, leadB, line({ number: 1 }), line({ number: 1 })]);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("cuts a draft at 120 code points without breaking a surrogate pair", () => {
    expect(Array.from(clampChatDraft("\u{1d11e}".repeat(121)))).toHaveLength(120);
  });
});

const waiting = (text: string, earlierKey: string | null, generation = 1): WaitingChat => ({
  text,
  earlierKeys: new Set(earlierKey === null ? [] : [earlierKey]),
  generation,
});

const connection = (
  phase: ConnectionPhase,
  socket: RoomConnectionState["socket"],
  generation = 1,
): Pick<RoomConnectionState, "phase" | "socket" | "generation"> => ({ phase, socket, generation });

describe("the wait for the answer to a chat line", () => {
  const own = (number: number): ChatLineMessage =>
    line({ id: "me", name: "Ja", number, nowMs: number * 10, text: "Stara" });
  interface Row {
    readonly name: string;
    readonly waiting: WaitingChat | null;
    readonly connection: Pick<RoomConnectionState, "phase" | "socket" | "generation">;
    readonly ownLines: readonly ChatLineMessage[];
    readonly refusal: ChatRefusal | null;
    readonly draft: string;
    readonly expected: { readonly waiting: boolean; readonly draft: string };
  }

  const rows: readonly Row[] = [
    {
      name: "no line waits, so nothing changes",
      waiting: null,
      connection: connection("inRoom", "open"),
      ownLines: [own(1)],
      refusal: "chatTooFast",
      draft: "Cześć",
      expected: { waiting: false, draft: "Cześć" },
    },
    {
      name: "a waiting line goes on while the same socket has no answer yet",
      waiting: waiting("Cześć", "me:1:10"),
      connection: connection("inRoom", "open"),
      ownLines: [own(1)],
      refusal: null,
      draft: "Cześć",
      expected: { waiting: true, draft: "Cześć" },
    },
    {
      name: "the echo of the waiting line clears the draft that still says it",
      waiting: waiting("Cześć", "me:1:10"),
      connection: connection("inRoom", "open"),
      ownLines: [own(1), line({ id: "me", name: "Ja", number: 2, nowMs: 20, text: "Cześć" })],
      refusal: null,
      draft: "Cześć",
      expected: { waiting: false, draft: "" },
    },
    {
      name: "trailing space: the echo clears a draft whose trimmed text was sent",
      waiting: waiting("Cześć", "me:1:10"),
      connection: connection("inRoom", "open"),
      ownLines: [own(1), line({ id: "me", name: "Ja", number: 2, nowMs: 20, text: "Cześć" })],
      refusal: null,
      draft: "Cześć ",
      expected: { waiting: false, draft: "" },
    },
    {
      name: "a line edited while it waits keeps the edit when the echo comes",
      waiting: waiting("Cześć", "me:1:10"),
      connection: connection("inRoom", "open"),
      ownLines: [own(1), line({ id: "me", name: "Ja", number: 2, nowMs: 20, text: "Cześć" })],
      refusal: null,
      draft: "Cześć to ja",
      expected: { waiting: false, draft: "Cześć to ja" },
    },
    {
      name: "a refusal ends the wait and keeps the draft",
      waiting: waiting("Cześć", "me:1:10"),
      connection: connection("inRoom", "open"),
      ownLines: [own(1)],
      refusal: "chatTooFast",
      draft: "Cześć",
      expected: { waiting: false, draft: "Cześć" },
    },
    {
      name: "another equal refusal ends the wait again and keeps the edited draft",
      waiting: waiting("Cześć", "me:1:10"),
      connection: connection("inRoom", "open"),
      ownLines: [own(1)],
      refusal: "chatTooFast",
      draft: "Cześć inaczej",
      expected: { waiting: false, draft: "Cześć inaczej" },
    },
    {
      name: "a line replaced while it waits keeps the new text when it is refused",
      waiting: waiting("Stara", "me:1:10"),
      connection: connection("inRoom", "open"),
      ownLines: [own(1)],
      refusal: "badText",
      draft: "Nowa",
      expected: { waiting: false, draft: "Nowa" },
    },
    {
      name: "a dropped connection before the echo keeps waiting",
      waiting: waiting("Cześć", "me:1:10"),
      connection: connection("reconnecting", "none"),
      ownLines: [own(1)],
      refusal: null,
      draft: "Cześć",
      expected: { waiting: true, draft: "Cześć" },
    },
    {
      name: "the echo arriving on the new socket before its view keeps waiting",
      waiting: waiting("Cześć", "me:1:10"),
      connection: connection("reconnecting", "open", 2),
      ownLines: [own(1), line({ id: "me", name: "Ja", number: 2, nowMs: 20, text: "Cześć" })],
      refusal: null,
      draft: "Cześć",
      expected: { waiting: true, draft: "Cześć" },
    },
    {
      name: "a line stored before the drop clears the draft once the new view is in",
      waiting: waiting("Cześć", "me:1:10"),
      connection: connection("inRoom", "open", 2),
      ownLines: [own(1), line({ id: "me", name: "Ja", number: 2, nowMs: 20, text: "Cześć" })],
      refusal: null,
      draft: "Cześć",
      expected: { waiting: false, draft: "" },
    },
    {
      name: "a line dropped before the server stored it ends the wait on the new view and stays in the field",
      waiting: waiting("Cześć", "me:1:10"),
      connection: connection("inRoom", "open", 2),
      ownLines: [own(1)],
      refusal: null,
      draft: "Cześć",
      expected: { waiting: false, draft: "Cześć" },
    },
    {
      name: "two reconnects in a row keep waiting while the connection is not back",
      waiting: waiting("Cześć", "me:1:10"),
      connection: connection("reconnecting", "opening", 3),
      ownLines: [own(1)],
      refusal: null,
      draft: "Cześć",
      expected: { waiting: true, draft: "Cześć" },
    },
    {
      name: "two reconnects in a row end the wait when the new view brings no own line",
      waiting: waiting("Cześć", "me:1:10"),
      connection: connection("inRoom", "open", 3),
      ownLines: [own(1)],
      refusal: null,
      draft: "Cześć",
      expected: { waiting: false, draft: "Cześć" },
    },
    {
      name: "two reconnects in a row clear the draft when the new view brings the stored line",
      waiting: waiting("Cześć", "me:1:10"),
      connection: connection("inRoom", "open", 3),
      ownLines: [own(1), line({ id: "me", name: "Ja", number: 2, nowMs: 20, text: "Cześć" })],
      refusal: null,
      draft: "Cześć",
      expected: { waiting: false, draft: "" },
    },
    {
      name: "an edit during the outage stays through the outage",
      waiting: waiting("Cześć", "me:1:10"),
      connection: connection("reconnecting", "none"),
      ownLines: [own(1)],
      refusal: null,
      draft: "Nowa",
      expected: { waiting: true, draft: "Nowa" },
    },
    {
      name: "an edit during the outage stays when the stored line comes back",
      waiting: waiting("Cześć", "me:1:10"),
      connection: connection("inRoom", "open", 2),
      ownLines: [own(1), line({ id: "me", name: "Ja", number: 2, nowMs: 20, text: "Cześć" })],
      refusal: null,
      draft: "Nowa",
      expected: { waiting: false, draft: "Nowa" },
    },
    {
      name: "a line dropped before it was stored keeps the draft edited during the outage",
      waiting: waiting("Cześć", "me:1:10"),
      connection: connection("inRoom", "open", 2),
      ownLines: [own(1)],
      refusal: null,
      draft: "Nowa",
      expected: { waiting: false, draft: "Nowa" },
    },
    {
      name: "a line sent with no own line before it waits until the first own line",
      waiting: waiting("Pierwsza", null),
      connection: connection("inRoom", "open"),
      ownLines: [line({ id: "me", name: "Ja", number: 1, nowMs: 10, text: "Pierwsza" })],
      refusal: null,
      draft: "Pierwsza",
      expected: { waiting: false, draft: "" },
    },
  ];

  it.each(rows)("$name", (row) => {
    const result = settleWaitingChat(row.waiting, row.connection, row.ownLines, row.refusal, row.draft);
    expect(result.waiting).toBe(row.expected.waiting ? row.waiting : null);
    expect(result.draft).toBe(row.expected.draft);
  });

  it("remembers the own lines seen, also those no longer kept", () => {
    const first = rememberOwnKeys(new Set(), [own(1)]);
    expect([...rememberOwnKeys(first, [own(2)])]).toEqual(["me:1:10", "me:2:20"]);
  });
});
