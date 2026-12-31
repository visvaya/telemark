import { act, createElement, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useRoomLink, type RoomLinkStart } from "./use-room-link";

const START: RoomLinkStart = { target: "ACDEFG", key: "A".repeat(43), name: "Ala" };

function Stub(): void {
  return undefined;
}

function Screen() {
  useRoomLink(START);
  return null;
}

interface FakeSocket {
  readonly url: string;
  closed: boolean;
  readonly addEventListener: () => void;
  readonly send: () => void;
  readonly close: () => void;
}

const opened: FakeSocket[] = [];

function FakeWebSocket(url: string): FakeSocket {
  const socket: FakeSocket = {
    url,
    closed: false,
    addEventListener: () => undefined,
    send: () => undefined,
    close: () => {
      socket.closed = true;
    },
  };
  opened.push(socket);
  return socket;
}

interface FakeNode {
  nodeType: number;
  tagName?: string;
  nodeName?: string;
  ownerDocument: FakeNode | null;
  parentNode: FakeNode | null;
  childNodes: FakeNode[];
  style: Record<string, unknown>;
  textContent: string;
  addEventListener: () => void;
  removeEventListener: () => void;
  appendChild: (child: FakeNode) => FakeNode;
  insertBefore: (child: FakeNode) => FakeNode;
  removeChild: (child: FakeNode) => FakeNode;
  setAttribute: () => void;
  removeAttribute: () => void;
  getAttribute: () => null;
  [key: string]: unknown;
}

function node(tag: string): FakeNode {
  const made: FakeNode = {
    nodeType: 1,
    tagName: tag.toUpperCase(),
    nodeName: tag.toUpperCase(),
    ownerDocument: null,
    parentNode: null,
    childNodes: [],
    style: {},
    textContent: "",
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    appendChild: (child) => {
      made.childNodes.push(child);
      return child;
    },
    insertBefore: (child) => {
      made.childNodes.push(child);
      return child;
    },
    removeChild: (child) => {
      made.childNodes = made.childNodes.filter((one) => one !== child);
      return child;
    },
    setAttribute: () => undefined,
    removeAttribute: () => undefined,
    getAttribute: () => null,
  };
  return made;
}

function installFakeDom(): FakeNode {
  const document = node("#document");
  document.nodeType = 9;
  document["documentElement"] = node("html");
  document["head"] = node("head");
  const body = node("body");
  document["body"] = body;
  document["ownerDocument"] = null;
  document["activeElement"] = body;
  document["visibilityState"] = "visible";
  document["createElement"] = (tag: string) => node(tag);
  document["createTextNode"] = (text: string) => ({
    nodeType: 3,
    nodeValue: text,
    textContent: text,
    parentNode: null,
  });
  document["createComment"] = (text: string) => ({ nodeType: 8, nodeValue: text });
  document["querySelector"] = () => null;
  const window: Record<string, unknown> = {
    document,
    navigator: { userAgent: "node" },
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    getComputedStyle: () => ({}),
  };
  document["defaultView"] = window;
  for (const name of [
    "Element",
    "HTMLElement",
    "HTMLIFrameElement",
    "SVGElement",
    "MathMLElement",
    "HTMLInputElement",
    "HTMLTextAreaElement",
    "HTMLSelectElement",
    "HTMLButtonElement",
    "HTMLAnchorElement",
    "HTMLImageElement",
    "HTMLFormElement",
    "HTMLScriptElement",
    "HTMLStyleElement",
    "HTMLTemplateElement",
    "HTMLDivElement",
    "HTMLSpanElement",
    "HTMLBodyElement",
    "HTMLHtmlElement",
    "Text",
    "Comment",
    "DocumentFragment",
    "DocumentType",
    "Attr",
    "CharacterData",
  ]) {
    window[name] = Stub;
  }
  window["Node"] = { ELEMENT_NODE: 1, TEXT_NODE: 3, COMMENT_NODE: 8, DOCUMENT_NODE: 9, DOCUMENT_FRAGMENT_NODE: 11 };
  for (const [name, value] of Object.entries(window)) {
    if (!["document", "navigator", "addEventListener", "removeEventListener", "getComputedStyle"].includes(name)) {
      vi.stubGlobal(name, value);
    }
  }
  vi.stubGlobal("window", window);
  vi.stubGlobal("document", document);
  vi.stubGlobal("navigator", window["navigator"]);
  vi.stubGlobal("addEventListener", () => undefined);
  vi.stubGlobal("removeEventListener", () => undefined);
  vi.stubGlobal("getComputedStyle", window["getComputedStyle"]);
  vi.stubGlobal("WebSocket", FakeWebSocket);
  vi.stubGlobal("location", { protocol: "http:", host: "game.test" });
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = node("div");
  body.childNodes.push(container);
  return container;
}

function isElement(value: unknown): value is Element {
  return typeof value === "object" && value !== null && "nodeType" in value;
}

beforeEach(() => {
  opened.length = 0;
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the room link hook", () => {
  it("opens one socket when mounted under strict mode", async () => {
    const container = installFakeDom();
    if (!isElement(container)) throw new TypeError("the fake container is no element");
    const root = createRoot(container);
    await act(async () => {
      await Promise.resolve();
      root.render(createElement(StrictMode, null, createElement(Screen)));
    });
    expect(opened).toHaveLength(1);
    expect(opened[0]?.url).toBe("ws://game.test/api/rooms/ACDEFG");
    await act(async () => {
      await Promise.resolve();
      root.unmount();
    });
  });
});
