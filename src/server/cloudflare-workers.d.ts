/** The few parts of the host's runtime that the server uses; its full types would replace the browser's. */
declare module "cloudflare:workers" {
  interface DurableObjectState {
    readonly id: { readonly name?: string };
    readonly storage: {
      readonly sql: {
        exec: (query: string, ...params: (string | number)[]) => { toArray: () => Record<string, unknown>[] };
      };
      /** Rolls back what `change` has written when it throws. */
      transactionSync: <T>(change: () => T) => T;
      getAlarm: () => Promise<number | null>;
      setAlarm: (atMs: number) => Promise<void>;
      deleteAll: () => Promise<void>;
    };
    /** Accepts a WebSocket into the hibernation API, so messages reach this object after it wakes. */
    acceptWebSocket: (ws: WebSocket, tags?: string[]) => void;
    getWebSockets: (tag?: string) => WebSocket[];
    getTags: (ws: WebSocket) => string[];
    setWebSocketAutoResponse: (pair: WebSocketRequestResponsePair | null) => void;
    getWebSocketAutoResponseTimestamp: (ws: WebSocket) => Date | null;
    /** Keeps a promise alive after the event answers without making it wait. */
    waitUntil: (promise: Promise<unknown>) => void;
  }

  export abstract class DurableObject {
    protected readonly ctx: DurableObjectState;
    constructor(ctx: DurableObjectState, env: unknown);
  }
}

interface WebSocket {
  serializeAttachment(value: unknown): void;
  deserializeAttachment(): unknown;
}

interface WebSocketPair {
  readonly 0: WebSocket;
  readonly 1: WebSocket;
}

declare const WebSocketPair: {
  new (): WebSocketPair;
};

interface WebSocketRequestResponsePair {
  readonly request: string;
  readonly response: string;
}

declare const WebSocketRequestResponsePair: {
  new (request: string, response: string): WebSocketRequestResponsePair;
};

interface ResponseInit {
  /** The server end of an upgraded WebSocket, as the host's Response takes it. */
  webSocket?: WebSocket;
}
