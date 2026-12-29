import { DatabaseSync } from "node:sqlite";

/** The base class the host provides; a stand-in so the Worker's Durable Objects run in Node tests. */
const functionProperty = (target: unknown, key: string): unknown =>
  typeof target === "function" ? Reflect.get(target, key) : undefined;

export function DurableObject(context: unknown, _env: unknown): object {
  const target: unknown = new.target;
  const candidate = functionProperty(target, "prototype");
  const prototype = typeof candidate === "object" && candidate !== null ? candidate : null;
  const self: object = {};
  if (prototype !== null) Object.setPrototypeOf(self, prototype);
  Reflect.set(self, "ctx", context);
  return self;
}

/** A WebSocket as the hibernation API hands it to the object. */
export interface FakeWebSocket extends WebSocket {
  readonly sent: string[];
  readonly closeCalls: { code: number; reason: string }[];
  failSend: boolean;
  serializeAttachment(value: unknown): void;
  deserializeAttachment(): unknown;
  messages(): unknown[];
  lastMessage(): unknown;
  /** The peer answers an earlier close, so the socket becomes closed and leaves `getWebSockets()`. */
  answerClose(): void;
}

export function createFakeWebSocket(): FakeWebSocket {
  let attachment: unknown = null;
  const sent: string[] = [];
  const closeCalls: { code: number; reason: string }[] = [];
  const state = { readyState: 1 as WebSocket["readyState"], failSend: false };
  const target = new EventTarget();
  return {
    CONNECTING: 0,
    OPEN: 1,
    CLOSING: 2,
    CLOSED: 3,
    binaryType: "blob",
    bufferedAmount: 0,
    extensions: "",
    protocol: "",
    url: "ws://game.example/",
    onclose: null,
    onerror: null,
    onmessage: null,
    onopen: null,
    get readyState(): WebSocket["readyState"] {
      return state.readyState;
    },
    get failSend(): boolean {
      return state.failSend;
    },
    set failSend(value: boolean) {
      state.failSend = value;
    },
    sent,
    closeCalls,
    addEventListener: target.addEventListener.bind(target),
    removeEventListener: target.removeEventListener.bind(target),
    dispatchEvent: target.dispatchEvent.bind(target),
    serializeAttachment(value: unknown): void {
      attachment = structuredClone(value);
    },
    deserializeAttachment(): unknown {
      return attachment === null ? null : structuredClone(attachment);
    },
    send(data: string | ArrayBufferLike | Blob | ArrayBufferView): void {
      if (state.failSend) throw new Error("the socket could not send");
      if (state.readyState !== 1) throw new Error("the socket is not open");
      if (typeof data !== "string") throw new TypeError("the test sends text only");
      sent.push(data);
    },
    close(code = 1000, reason = ""): void {
      closeCalls.push({ code, reason });
      if (state.readyState === 1) state.readyState = 2;
      else if (state.readyState === 2) state.readyState = 3;
    },
    answerClose(): void {
      if (state.readyState !== 3) state.readyState = 3;
    },
    messages(): unknown[] {
      return sent.map((line) => JSON.parse(line) as unknown);
    },
    lastMessage(): unknown {
      const last = sent.at(-1);
      if (last === undefined) throw new Error("the socket got no message");
      return JSON.parse(last) as unknown;
    },
  };
}

const FAKE_SOCKETS = new WeakMap<object, FakeWebSocket>();
const isFakeSocket = (ws: WebSocket): ws is FakeWebSocket => FAKE_SOCKETS.has(ws);

function newFakeSocket(): FakeWebSocket {
  const ws = createFakeWebSocket();
  FAKE_SOCKETS.set(ws, ws);
  return ws;
}

function FakeWebSocketPair(): { readonly 0: FakeWebSocket; readonly 1: FakeWebSocket } {
  return { 0: newFakeSocket(), 1: newFakeSocket() };
}

function FakeWebSocketRequestResponsePair(
  request: string,
  response: string,
): { readonly request: string; readonly response: string } {
  return { request, response };
}

export function installCloudflareGlobals(): void {
  Reflect.set(globalThis, "WebSocketPair", FakeWebSocketPair);
  Reflect.set(globalThis, "WebSocketRequestResponsePair", FakeWebSocketRequestResponsePair);
}

let upgradeDepth = 0;
let realResponse: typeof Response = globalThis.Response;

/** Runs the host call that answers a WebSocket upgrade, whose 101 Node's own Response cannot construct. */
export async function withUpgradeResponse<T>(run: () => T | Promise<T>): Promise<T> {
  if (upgradeDepth === 0) {
    realResponse = globalThis.Response;
    const Original = realResponse;
    function UpgradeResponse(this: unknown, body?: BodyInit | null, init?: ResponseInit): Response {
      if (init?.status === 101) {
        const response = new Original(null, {
          status: 200,
          ...(init.headers === undefined ? {} : { headers: init.headers }),
        });
        Object.defineProperty(response, "status", { value: 101 });
        Object.defineProperty(response, "webSocket", { value: init.webSocket });
        return response;
      }
      return new Original(body, init);
    }
    const replacement = Object.assign(UpgradeResponse, {
      json: (...args: Parameters<typeof Original.json>): ReturnType<typeof Original.json> => Original.json(...args),
    });
    Reflect.set(globalThis, "Response", replacement);
  }
  upgradeDepth += 1;
  try {
    return await run();
  } finally {
    upgradeDepth -= 1;
    if (upgradeDepth === 0) Reflect.set(globalThis, "Response", realResponse);
  }
}

function totalChanges(database: DatabaseSync): number {
  const row = database.prepare("SELECT total_changes() AS n").get();
  return Number((row as Record<string, unknown> | undefined)?.["n"] ?? 0);
}

function rowsIn(database: DatabaseSync, table: string): number {
  const count = database.prepare(`SELECT COUNT(*) AS n FROM "${table}"`).get();
  return Number((count as Record<string, unknown> | undefined)?.["n"] ?? 0);
}

/** The rows written so far; the host counts a new table as two. */
const writtenIn = (database: DatabaseSync): number => totalChanges(database) + 2 * rowsIn(database, "sqlite_master");

function storedRows(database: DatabaseSync): number {
  const tables = database
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name != 'sqlite_sequence'")
    .all();
  return tables.reduce((sum, row) => sum + rowsIn(database, String((row as Record<string, unknown>)["name"])), 0);
}

/** Rows a statement reads: scans count every row of a table, searches the rows they return. */
function rowsReadBy(database: DatabaseSync, query: string, params: (string | number)[], returned: number): number {
  if (!/^\s*SELECT\b/i.test(query)) return 0;
  let plans: Record<string, unknown>[];
  try {
    plans = database.prepare(`EXPLAIN QUERY PLAN ${query}`).all(...params);
  } catch {
    return returned;
  }
  let read = 0;
  for (const plan of plans) {
    const detail = typeof plan["detail"] === "string" ? plan["detail"] : "";

    const match = /^(SCAN|SEARCH) (?:TABLE )?([A-Za-z_][A-Za-z0-9_]*)/i.exec(detail);
    if (match === null) continue;
    read += match[1]?.toUpperCase() === "SCAN" ? rowsIn(database, match[2] ?? "") : returned;
  }
  return read;
}

interface FakeCore {
  readonly database: DatabaseSync;
  readonly statements: string[];
  sockets: FakeWebSocket[];
  readonly setAlarms: number[];
  readonly pingTimes: Map<FakeWebSocket, Date>;
  alarmMs: number | null;
  deleted: number;
  rowsWritten: number;
  rowsRead: number;
  readonly background: Promise<unknown>[];
}

function deleteTables(database: DatabaseSync): void {
  const rows = database.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all();
  for (const row of rows) {
    const table = String(row["name"]);
    if (table !== "sqlite_sequence") database.exec(`DROP TABLE "${table}"`);
  }
}

function fakeStorage(state: FakeCore) {
  const core = state;
  const { database, statements } = core;
  return {
    sql: {
      exec: (query: string, ...params: (string | number)[]) => {
        statements.push(query);
        const before = writtenIn(database);
        const rows = database.prepare(query).all(...params);
        const changed = writtenIn(database) - before;
        core.rowsWritten += changed;
        core.rowsRead += rowsReadBy(database, query, params, rows.length) + changed;
        return { toArray: () => rows };
      },
    },
    transactionSync: <T>(change: () => T): T => {
      database.exec("BEGIN");
      try {
        const result = change();
        database.exec("COMMIT");
        return result;
      } catch (error) {
        database.exec("ROLLBACK");
        throw error;
      }
    },
    getAlarm: (): Promise<number | null> => Promise.resolve(core.alarmMs),
    setAlarm: (atMs: number): Promise<void> => {
      core.alarmMs = atMs;
      core.setAlarms.push(atMs);
      core.rowsWritten += 1;
      return Promise.resolve();
    },
    deleteAll: (): Promise<void> => {
      core.rowsWritten += storedRows(database) + (core.alarmMs === null ? 0 : 1);
      deleteTables(database);
      core.alarmMs = null;
      core.deleted += 1;
      return Promise.resolve();
    },
  };
}

/** The part of the Durable Object state the Worker uses, over a real SQLite database in memory. */
export function createFakeDurableObjectState(name?: string) {
  const database = new DatabaseSync(":memory:");
  const statements: string[] = [];
  const core: FakeCore = {
    database,
    statements,
    sockets: [],
    setAlarms: [],
    pingTimes: new Map<FakeWebSocket, Date>(),
    alarmMs: null,
    deleted: 0,
    rowsWritten: 0,
    rowsRead: 0,
    background: [],
  };

  function makeFacade(ownName: string | undefined): FakeDurableObjectState {
    let autoResponse: { readonly request: string; readonly response: string } | null = null;
    const lastSocket = (): FakeWebSocket => {
      const ws = core.sockets.at(-1);
      if (ws === undefined) throw new Error("no connection was accepted");
      return ws;
    };
    return {
      id: ownName === undefined ? {} : { name: ownName },
      database,
      statements,
      get sockets(): FakeWebSocket[] {
        return core.sockets;
      },
      setAlarms: core.setAlarms,
      get alarmMs(): number | null {
        return core.alarmMs;
      },
      get autoResponse(): { readonly request: string; readonly response: string } | null {
        return autoResponse;
      },
      get deleted(): number {
        return core.deleted;
      },
      get rowsWritten(): number {
        return core.rowsWritten;
      },
      get rowsRead(): number {
        return core.rowsRead;
      },
      get background(): Promise<unknown>[] {
        return core.background;
      },
      waitUntil(promise: Promise<unknown>): void {
        core.background.push(promise);
      },
      storage: fakeStorage(core),
      acceptWebSocket(ws: WebSocket, socketTags: string[] = []): void {
        if (!isFakeSocket(ws)) throw new TypeError("the test accepted another kind of WebSocket");
        core.sockets.push(ws);
        tags.set(ws, [...socketTags]);
      },
      getWebSockets(): FakeWebSocket[] {
        return core.sockets.filter((ws) => ws.readyState !== 3);
      },
      getTags(ws: WebSocket): string[] {
        return isFakeSocket(ws) ? (tags.get(ws) ?? []) : [];
      },
      setWebSocketAutoResponse(pair: { readonly request: string; readonly response: string } | null): void {
        autoResponse = pair;
      },
      getWebSocketAutoResponseTimestamp(ws: WebSocket): Date | null {
        return isFakeSocket(ws) ? (core.pingTimes.get(ws) ?? null) : null;
      },
      ping(ws: FakeWebSocket, atMs: number): void {
        core.pingTimes.set(ws, new Date(atMs));
      },
      lastSocket,
      /** Makes the object anew: with the same storage and sockets, or with the same storage and none. */
      restart(keepSockets = true): FakeDurableObjectState {
        if (!keepSockets) core.sockets = [];
        return makeFacade(ownName);
      },
    };
  }

  const tags = new Map<FakeWebSocket, string[]>();
  return makeFacade(name);
}

export type FakeDurableObjectState = {
  readonly id: { readonly name?: string };
  readonly database: DatabaseSync;
  readonly statements: string[];
  readonly sockets: FakeWebSocket[];
  readonly setAlarms: number[];
  readonly alarmMs: number | null;
  readonly autoResponse: { readonly request: string; readonly response: string } | null;
  readonly deleted: number;
  /** Rows written: rows changed by SQL, alarms set, and rows removed by deleteAll so far. */
  readonly rowsWritten: number;
  /** Rows read by SQL so far. */
  readonly rowsRead: number;
  /** Promises handed to `waitUntil`, to await in tests. */
  readonly background: Promise<unknown>[];
  waitUntil: (promise: Promise<unknown>) => void;
  readonly storage: {
    readonly sql: {
      exec: (query: string, ...params: (string | number)[]) => { toArray: () => Record<string, unknown>[] };
    };
    readonly transactionSync: <T>(change: () => T) => T;
    readonly getAlarm: () => Promise<number | null>;
    readonly setAlarm: (atMs: number) => Promise<void>;
    readonly deleteAll: () => Promise<void>;
  };
  acceptWebSocket: (ws: WebSocket, tags?: string[]) => void;
  getWebSockets: () => FakeWebSocket[];
  getTags: (ws: WebSocket) => string[];
  setWebSocketAutoResponse: (pair: { readonly request: string; readonly response: string } | null) => void;
  getWebSocketAutoResponseTimestamp: (ws: WebSocket) => Date | null;
  ping: (ws: FakeWebSocket, atMs: number) => void;
  lastSocket: () => FakeWebSocket;
  /** Makes the object anew: with the same storage and sockets, or with the same storage and none. */
  restart: (keepSockets?: boolean) => FakeDurableObjectState;
};
