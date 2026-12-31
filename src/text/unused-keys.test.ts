// Every text of the catalog is used by the game, except the keys named through a computed key at the list below.
// A key used only by tests is not used: the tests read the same catalog the game does.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseSync } from "oxc-parser";
import { describe, expect, it } from "vitest";
import { messages } from "./locales/pl";
import { rooms } from "./rooms/pl";

const SRC = fileURLToPath(new URL("..", import.meta.url));

type Node = Record<string, unknown>;

const isNode = (value: unknown): value is Node => typeof value === "object" && value !== null;
const get = (node: Node, key: string): unknown => {
  const value: unknown = Reflect.get(node, key);
  return value;
};
const child = (node: Node, key: string): Node | null => {
  const value = get(node, key);
  return isNode(value) ? value : null;
};
const typeOf = (node: Node): string | undefined => {
  const type = get(node, "type");
  return typeof type === "string" ? type : undefined;
};
const nameOf = (node: Node | null): string | undefined => {
  if (node === null) return undefined;
  const name = get(node, "name");
  return typeof name === "string" ? name : undefined;
};
const childNodes = (node: Node): Node[] => {
  const nodes: Node[] = [];
  for (const [key, value] of Object.entries(node)) {
    if (["type", "start", "end", "loc", "range"].includes(key)) continue;
    for (const item of Array.isArray(value) ? value : [value]) if (isNode(item)) nodes.push(item);
  }
  return nodes;
};
const childOf = (node: Node | null, key: string): Node | null => (node === null ? null : child(node, key));

function walk(
  node: unknown,
  visit: (node: Node, parent: Node | null, grand: Node | null) => void,
  parent: Node | null = null,
  grand: Node | null = null,
): void {
  if (Array.isArray(node)) {
    for (const item of node) walk(item, visit, parent, grand);
    return;
  }
  if (!isNode(node)) return;
  visit(node, parent, grand);
  for (const item of childNodes(node)) walk(item, visit, node, parent);
}

/** The paths of the leaves of the Polish catalog, and the paths of its objects from which they hang. */
function catalogPaths(): { readonly leaves: Set<string>; readonly nodes: Set<string> } {
  const leaves = new Set<string>();
  const nodes = new Set<string>();
  const collect = (value: unknown, path: string): void => {
    if (typeof value === "string" || typeof value === "function") {
      leaves.add(path);
      return;
    }
    if (Array.isArray(value)) {
      value.forEach((item, index) => collect(item, `${path}.${index}`));
      return;
    }
    if (typeof value !== "object" || value === null) return;
    for (const [key, part] of Object.entries(value)) {
      const next = path === "" ? key : `${path}.${key}`;
      nodes.add(next);
      collect(part, next);
    }
  };
  collect(messages, "");
  // The room texts are a catalog of their own, named through ROOMS_TEXT.
  collect(rooms, "rooms");
  return { leaves, nodes };
}

type Chain = { readonly path: string; readonly dynamic: Node | null };

/** The path of a property chain rooted in a known name, or of a call to one; null for anything else. */
function chainOf(node: Node, aliases: ReadonlyMap<string, string>): Chain | null {
  const type = typeOf(node);
  if (type === "Identifier") {
    const name = nameOf(node);
    if (name === undefined || !aliases.has(name)) return null;
    return { path: aliases.get(name) ?? "", dynamic: null };
  }
  if (type === "TSNonNullExpression" || type === "ChainExpression" || type === "ParenthesizedExpression") {
    const inner = child(node, "expression") ?? child(node, "argument");
    return inner === null ? null : chainOf(inner, aliases);
  }
  if (type === "CallExpression") {
    const callee = child(node, "callee");
    if (callee === null) return null;
    const name = typeOf(callee) === "Identifier" ? nameOf(callee) : undefined;
    if (name !== undefined && aliases.has(name)) return { path: aliases.get(name) ?? "", dynamic: null };
    return chainOf(callee, aliases);
  }
  if (type !== "MemberExpression") return null;
  const object = child(node, "object");
  if (object === null) return null;
  const obj = chainOf(object, aliases);
  if (obj === null) return null;
  if (get(node, "computed") === true) return { path: obj.path, dynamic: child(node, "property") };
  const property = nameOf(child(node, "property"));
  if (property === undefined) return null;
  return { path: obj.path === "" ? property : `${obj.path}.${property}`, dynamic: obj.dynamic };
}

const SOURCE_IMPORT = /(?:^|\/)(?:ui-text|locales\/pl)(?:\.ts)?$/u;
const ROOMS_IMPORT = /(?:^|\/)rooms\/pl(?:\.ts)?$/u;

/** The local names of the catalog and of `UI_TEXT`, with any name that stands for a part of a catalog. */
function localAliases(ast: Node): { readonly aliases: Map<string, string>; readonly fnAliases: Set<string> } {
  const aliases = new Map<string, string>();
  const fnAliases = new Set<string>();
  walk(ast, (node) => {
    if (typeOf(node) !== "ImportDeclaration" || get(node, "importKind") === "type") return;
    const source = child(node, "source");
    const value = source === null ? undefined : get(source, "value");
    if (typeof value !== "string") return;
    const fromText = SOURCE_IMPORT.test(value);
    const fromRooms = ROOMS_IMPORT.test(value);
    if (!fromText && !fromRooms) return;
    for (const specifier of childNodes(node)) {
      if (typeOf(specifier) !== "ImportSpecifier" || get(specifier, "importKind") === "type") continue;
      const imported = nameOf(child(specifier, "imported"));
      const base = fromRooms
        ? imported === "rooms"
          ? "rooms"
          : undefined
        : imported === "ROOMS_TEXT"
          ? "rooms"
          : imported === "UI_TEXT" || imported === "messages"
            ? ""
            : undefined;
      if (base === undefined) continue;
      const local = nameOf(child(specifier, "local"));
      if (local !== undefined) aliases.set(local, base);
    }
  });
  let changed = true;
  while (changed) {
    changed = false;
    walk(ast, (node) => {
      if (typeOf(node) !== "VariableDeclarator") return;
      const id = child(node, "id");
      const init = child(node, "init");
      if (id === null || init === null) return;
      const fn = typeOf(init) === "ArrowFunctionExpression";
      let chain = chainOf(init, aliases);
      if (chain === null && fn) {
        const body = child(init, "body");
        chain = body === null ? null : chainOf(body, aliases);
      }
      if (chain === null) return;
      if (chain.dynamic !== null) return;
      const name = nameOf(id);
      if (name !== undefined && name !== "" && !aliases.has(name)) {
        aliases.set(name, chain.path);
        if (fn) fnAliases.add(name);
        changed = true;
        return;
      }
      if (typeOf(id) !== "ObjectPattern") return;
      for (const property of childNodes(id)) {
        if (typeOf(property) !== "Property") continue;
        const key = nameOf(child(property, "key"));
        const local = nameOf(child(property, "value"));
        if (key === undefined || local === undefined || aliases.has(local)) continue;
        aliases.set(local, chain.path === "" ? key : `${chain.path}.${key}`);
        changed = true;
      }
    });
  }
  return { aliases, fnAliases };
}

const isInner = (node: Node, parent: Node | null, grand: Node | null): boolean => {
  if (parent === null) return false;
  const type = typeOf(parent);
  if (type === "MemberExpression" && child(parent, "object") === node) return true;
  if (type === "ChainExpression" && child(parent, "expression") === node) return true;
  if (type === "TSNonNullExpression" && child(parent, "expression") === node) return true;
  if (type === "ParenthesizedExpression" && child(parent, "expression") === node) return true;
  return type === "Property" && typeOf(grand ?? {}) === "ObjectPattern";
};

function sourceFiles(dir: string, found: string[]): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "locales" || entry.name === "test-support") continue;
      sourceFiles(path, found);
    } else if (/\.tsx?$/u.test(entry.name) && !/\.test\.tsx?$/u.test(entry.name)) {
      found.push(path);
    }
  }
  return found;
}

/**
 * Keys that no code names as a property: the game reads them through a computed name, listed with why.
 * A prefix covers the keys below it.
 */
const COMPUTED: Readonly<Record<string, string>> = {
  page: "notes of the page before the game starts, held in index.html",
  townHills: "hills named by their number",
  disqualificationReasons: "the reason of a disqualification, chosen by its cause",
  "competition.kinds": "the kind of competition, chosen by its kind",
  "competition.levels": "the levels of computer jumpers, chosen by level",
  "competition.fileSaved": "the outcome of saving a competition, chosen by its outcome",
  "competition.fileRefused": "why a competition file was refused, chosen by its reason",
  "challenge.errors": "the error of a request, chosen by its kind",
  "challenge.leave": "leaving a challenge, chosen by what the jump is worth",
  "replays.groups": "the replay groups, chosen by their kind",
  "replays.exported": "the outcome of exporting replays, chosen by its outcome",
  "replays.rplExported": "the outcome of exporting .rpl files, chosen by its outcome",
  "replays.rplUnfit": "why a jump cannot be a .rpl file, chosen by the reason",
  "replays.rplUnfitMotion": "why a jump cannot be a .rpl file, chosen by the reason",
  "replays.rplUnfitDiffers": "why a jump cannot be a .rpl file, chosen by the reason",
  "replays.keptFull": "the answer of the replay shelf, chosen by its refusal",
  "replays.loadedFull": "the answer of the replay shelf, chosen by its refusal",
  "replays.alreadyKept": "the answer of the replay shelf, chosen by its refusal",
  "replays.budgetFull": "the answer of the replay shelf, chosen by its refusal",
  "outfit.part": "the part of an outfit, chosen by the part",
  "outfit.swatch": "the colour of an outfit, chosen by its index",
  "consent.reports": "the question about reports, chosen by its topic",
  "consent.visits": "the question about visits, chosen by its topic",
  "howTo.steps.mouse": "the mouse steps, chosen by the steering",
  "howTo.steps.touch": "the touch steps, chosen by the steering",
  "offline.readiness": "the readiness of the offline game, chosen by its state",
  "offline.cause": "why the offline game is not ready, chosen by its cause",
  "offline.retry": "the answer to asking again, chosen by its state",
  "offline.reinstall": "the state of reinstalling, chosen by its state",
  "offline.check.checking": "the state of checking for a release, chosen by its state",
  "offline.check.saving": "the state of checking for a release, chosen by its state",
  "offline.check.unreachable": "the state of checking for a release, chosen by its state",
  "offline.check.unsaved": "the state of checking for a release, chosen by its state",
  "offline.check.unavailable": "the state of checking for a release, chosen by its state",
  "jumpScreen.padKey": "the pad key, chosen by the side",
  "jumpScreen.leftPadHints": "the hints of the left pad, indexed and chosen by the phase",
  "jumpScreen.rightPadHints": "the hints of the right pad, indexed and chosen by the phase",
  "jumpScreen.leftPadTilt": "a touch pad's name, built from its side",
  "jumpScreen.leftPad": "a touch pad's name, built from its side",
  "jumpScreen.rightPadTilt": "a touch pad's name, built from its side",
  "jumpScreen.rightPad": "a touch pad's name, built from its side",
  "announcement.replayOver": "what a replay says when it ends, chosen by its origin",
  "announcement.replayReady": "what is said when a replay is ready, chosen by the controls",
  "announcement.nextJump": "what is said for the next jump, chosen by the controls",
  "announcement.contestNext": "what is said for the next jumper, chosen by the controls",
  "hud.recordSave": "the state of saving a new record, chosen by its state",
  "rooms.access": "who may enter a room, chosen by its kind",
  "rooms.chat.refusal": "why a chat line was refused, chosen by its kind",
  "rooms.endReasons": "why a room connection ended, chosen by its kind",
};

const isComputed = (path: string): boolean =>
  Object.keys(COMPUTED).some((prefix) => path === prefix || path.startsWith(`${prefix}.`));

function usedPaths(leaves: ReadonlySet<string>, nodes: ReadonlySet<string>): Set<string> {
  const used = new Set<string>();
  const mark = (path: string): void => {
    let prefix = path;
    while (prefix !== "" && !leaves.has(prefix) && !nodes.has(prefix)) {
      const dot = prefix.lastIndexOf(".");
      prefix = dot < 0 ? "" : prefix.slice(0, dot);
    }
    if (leaves.has(prefix)) used.add(prefix);
    if (nodes.has(prefix)) for (const leaf of leaves) if (leaf.startsWith(`${prefix}.`)) used.add(leaf);
  };
  for (const file of sourceFiles(SRC, [])) {
    const ast = parseSync(file, readFileSync(file, "utf8")).program;
    if (!isNode(ast)) continue;
    const { aliases, fnAliases } = localAliases(ast);
    walk(ast, (node, parent, grand) => {
      if (isInner(node, parent, grand)) return;
      const type = typeOf(node);
      if (type !== "MemberExpression" && type !== "CallExpression" && type !== "Identifier") return;
      const chain = chainOf(node, aliases);
      if (chain === null) return;
      const name = nameOf(node);
      const callee = child(node, "callee");
      const baseCall =
        (type === "CallExpression" && callee !== null && typeOf(callee) === "Identifier") ||
        (type === "Identifier" && name !== undefined && fnAliases.has(name));
      const parentType = parent === null ? undefined : typeOf(parent);
      const importBinding = parentType?.startsWith("Import") === true;
      const binding =
        type === "Identifier" &&
        ((parentType === "VariableDeclarator" && childOf(parent, "id") === node) ||
          (parentType === "Property" && grand !== null && typeOf(grand) === "ObjectPattern") ||
          (parentType === "AssignmentPattern" && childOf(parent, "left") === node));
      const aliasDef =
        (parentType === "ArrowFunctionExpression" && childOf(parent, "body") === node) ||
        (parentType === "VariableDeclarator" && childOf(parent, "init") === node) ||
        binding;
      if (
        chain.path !== "" &&
        chain.dynamic === null &&
        !baseCall &&
        !importBinding &&
        !(aliasDef && nodes.has(chain.path))
      ) {
        mark(chain.path);
      }
    });
  }
  return used;
}

describe("the keys of the catalog", () => {
  it("are all read by the game, but for the keys named through a computed name", () => {
    const { leaves, nodes } = catalogPaths();
    const used = usedPaths(leaves, nodes);
    const unused = [...leaves].filter((path) => !used.has(path) && !isComputed(path)).toSorted();
    expect(unused).toEqual([]);
  });

  // A path of a catalog with a key named through a computed name is listed with its reason, not left to guess.
  it("lists a computed name with a reason and a path that exists", () => {
    const { leaves, nodes } = catalogPaths();
    const entries = Object.entries(COMPUTED);
    expect(entries.filter(([, reason]) => reason.length === 0).map(([prefix]) => prefix)).toEqual([]);
    expect(entries.filter(([prefix]) => !nodes.has(prefix) && !leaves.has(prefix)).map(([prefix]) => prefix)).toEqual(
      [],
    );
  });

  it("exempts only the keys chosen by the state of a check for a release", () => {
    for (const state of ["checking", "saving", "unreachable", "unsaved", "unavailable"]) {
      expect(isComputed(`offline.check.${state}`)).toBe(true);
    }
    expect(isComputed("offline.check.newKey")).toBe(false);
  });
});
