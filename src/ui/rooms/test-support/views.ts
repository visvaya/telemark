import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { vi } from "vitest";
import type { RoomPlayerView, RoomView } from "../../../multiplayer/room-protocol";
import { playerOf as sharedPlayerOf, viewOf as sharedViewOf } from "../../../multiplayer/test-support/room-views";

export function playerOf(overrides: Partial<RoomPlayerView> = {}): RoomPlayerView {
  return sharedPlayerOf({
    id: "one",
    name: "Ala",
    host: false,
    own: false,
    ...overrides,
  });
}

export function viewOf(overrides: Partial<RoomView> = {}): RoomView {
  const own = sharedPlayerOf({ id: "me", name: "Ala", own: true, host: true });
  return sharedViewOf({
    code: "ACDEFG",
    access: "open",
    listId: "a".repeat(32),
    hillIds: ["own-3"],
    hillId: "own-3",
    hostId: "me",
    nowMs: 1_000,
    players: [own],
    ...overrides,
  });
}

function Stub(): void {
  return undefined;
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
  insertBefore: (child: FakeNode, before: FakeNode) => FakeNode;
  removeChild: (child: FakeNode) => FakeNode;
  setAttribute: () => void;
  removeAttribute: () => void;
  getAttribute: () => null;
  focus: () => void;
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
    // A `select` reads its options as it mounts.
    options: [],
    style: { setProperty: () => undefined },
    textContent: "",
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    appendChild: (child) => {
      made.childNodes.push(child);
      return child;
    },
    insertBefore: (child, before) => {
      const others = made.childNodes.filter((one) => one !== child);
      const at = others.indexOf(before);
      made.childNodes = others.toSpliced(at < 0 ? others.length : at, 0, child);
      return child;
    },
    removeChild: (child) => {
      made.childNodes = made.childNodes.filter((one) => one !== child);
      return child;
    },
    setAttribute: () => undefined,
    removeAttribute: () => undefined,
    getAttribute: () => null,
    focus: () => undefined,
  };
  return made;
}

function fakeDocument(): FakeNode {
  const document = node("#document");
  document.nodeType = 9;
  document["documentElement"] = node("html");
  document["head"] = node("head");
  const body = node("body");
  document["body"] = body;
  document["ownerDocument"] = null;
  document["activeElement"] = body;
  document["visibilityState"] = "visible";
  document["createElement"] = (tag: string) => Object.assign(node(tag), { ownerDocument: document });
  document["createElementNS"] = (_namespace: string, tag: string) =>
    Object.assign(node(tag), { ownerDocument: document });
  document["createTextNode"] = (text: string) => ({
    nodeType: 3,
    nodeValue: text,
    textContent: text,
    parentNode: null,
    childNodes: [],
  });
  document["createComment"] = (text: string) => ({ nodeType: 8, nodeValue: text });
  document["querySelector"] = () => null;
  const window: Record<string, unknown> = {
    document,
    navigator: { userAgent: "node" },
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    getComputedStyle: () => ({}),
    matchMedia: () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }),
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
  window["Node"] = Object.assign(Stub, {
    ELEMENT_NODE: 1,
    TEXT_NODE: 3,
    COMMENT_NODE: 8,
    DOCUMENT_NODE: 9,
    DOCUMENT_FRAGMENT_NODE: 11,
  });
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
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = Object.assign(node("div"), { ownerDocument: document });
  body.childNodes.push(container);
  return container;
}

function isElement(value: unknown): value is Element {
  return typeof value === "object" && value !== null && "nodeType" in value;
}

const isHandler = (value: unknown): value is (event: unknown) => unknown => typeof value === "function";

/** The props React holds for one element: its handlers and attributes, called and read in place of the DOM. */
function propsOf(one: FakeNode): Record<string, unknown> {
  const key = Object.keys(one).find((name) => name.startsWith("__reactProps$"));
  const props = key === undefined ? null : one[key];
  return typeof props === "object" && props !== null ? { ...props } : {};
}

const textOf = (one: FakeNode): string =>
  one.childNodes.length > 0 ? one.childNodes.map(textOf).join("") : one.textContent;

const elementsIn = (one: FakeNode): FakeNode[] => one.childNodes.flatMap((child) => [child, ...elementsIn(child)]);

/** Runs a change of a mounted screen and lets its effects and replies settle. */
export async function settled(change: () => unknown): Promise<void> {
  await act(async () => {
    await change();
  });
}

/**
 * A screen mounted on a stand-in for the DOM, which the tests of this folder need in place of a browser. An
 * element is read through its React props; `vi.unstubAllGlobals` takes the stand-in away again.
 */
export async function mountOnFakeDom(screen: ReactNode) {
  const container = fakeDocument();
  if (!isElement(container)) throw new TypeError("the fake container is no element");
  const root = createRoot(container);
  const render = (next: ReactNode) => settled(() => root.render(next));
  await render(screen);
  return {
    render,
    unmount: () => settled(() => root.unmount()),
    /** The props of every element with this tag, in the order of the page, with the text it holds. */
    all: (tag: string) =>
      elementsIn(container)
        .filter((one) => one.tagName === tag.toUpperCase())
        .map((one) => {
          const props = propsOf(one);
          /** Calls one handler of the element, such as `onClick`, with the event it reads. */
          const fire = (handler: string, event: unknown = {}) =>
            settled(() => {
              const run = props[handler];
              if (!isHandler(run)) throw new TypeError(`no ${handler} on ${tag}`);
              return run(event);
            });
          return { text: textOf(one).replaceAll("\u00ad", ""), props, fire };
        }),
  };
}
