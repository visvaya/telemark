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
  }

  export abstract class DurableObject {
    protected readonly ctx: DurableObjectState;
    constructor(ctx: DurableObjectState, env: unknown);
  }
}
