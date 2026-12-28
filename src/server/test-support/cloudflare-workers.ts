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
      if (typeof data !== "string") throw new TypeError("the test sends text only");
      if (state.readyState === 1) sent.push(data);
    },
    close(code = 1000, reason = ""): void {
      closeCalls.push({ code, reason });
      state.readyState = 3;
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

/** Runs the host call that answers a WebSocket upgrade, whose 101 Node's own Response cannot construct. */
export function withUpgradeResponse<T>(run: () => T): T {
  const Original = globalThis.Response;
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
  try {
    return run();
  } finally {
    Reflect.set(globalThis, "Response", Original);
  }
}

/** The part of the Durable Object state the Worker uses, over a real SQLite database in memory. */
export function createFakeDurableObjectState(name?: string) {
  const database = new DatabaseSync(":memory:");
  const statements: string[] = [];
  const sockets: FakeWebSocket[] = [];
  const setAlarms: number[] = [];
  const pingTimes = new Map<FakeWebSocket, Date>();
  const id: { readonly name?: string } = name === undefined ? {} : { name };
  let alarmMs: number | null = null;
  let autoResponse: { readonly request: string; readonly response: string } | null = null;
  let deleted = 0;

  const deleteTables = (): void => {
    const rows = database.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all();
    for (const row of rows) {
      const table = String(row["name"]);
      if (table !== "sqlite_sequence") database.exec(`DROP TABLE "${table}"`);
    }
  };

  const lastSocket = (): FakeWebSocket => {
    const ws = sockets.at(-1);
    if (ws === undefined) throw new Error("no connection was accepted");
    return ws;
  };

  return {
    id,
    database,
    statements,
    sockets,
    setAlarms,
    get alarmMs(): number | null {
      return alarmMs;
    },
    get autoResponse(): { readonly request: string; readonly response: string } | null {
      return autoResponse;
    },
    get deleted(): number {
      return deleted;
    },
    storage: {
      sql: {
        exec: (query: string, ...params: (string | number)[]) => {
          statements.push(query);
          const rows = database.prepare(query).all(...params);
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
      getAlarm: (): Promise<number | null> => Promise.resolve(alarmMs),
      setAlarm: (atMs: number): Promise<void> => {
        alarmMs = atMs;
        setAlarms.push(atMs);
        return Promise.resolve();
      },
      deleteAll: (): Promise<void> => {
        deleteTables();
        alarmMs = null;
        deleted += 1;
        return Promise.resolve();
      },
    },
    acceptWebSocket(ws: WebSocket): void {
      if (!isFakeSocket(ws)) throw new TypeError("the test accepted another kind of WebSocket");
      sockets.push(ws);
    },
    getWebSockets(): FakeWebSocket[] {
      return sockets.filter((ws) => ws.readyState === 1);
    },
    setWebSocketAutoResponse(pair: { readonly request: string; readonly response: string } | null): void {
      autoResponse = pair;
    },
    getWebSocketAutoResponseTimestamp(ws: WebSocket): Date | null {
      return isFakeSocket(ws) ? (pingTimes.get(ws) ?? null) : null;
    },
    ping(ws: FakeWebSocket, atMs: number): void {
      pingTimes.set(ws, new Date(atMs));
    },
    lastSocket,
  };
}

export type FakeDurableObjectState = ReturnType<typeof createFakeDurableObjectState>;
