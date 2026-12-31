// Types of what the browser tests use from check-server.mjs, which are TypeScript.
import type { ChildProcess } from "node:child_process";

export interface CheckServer {
  readonly origin: string;
  readonly port: number;
  readonly server: ChildProcess;
  /** Kills the server and removes its state. */
  stop(): Promise<void>;
}

/** Starts the built server in Wrangler's own development runtime, on a free port, with fresh state. */
export function startServer(statePrefix: string): Promise<CheckServer>;

/** Waits until the address answers with JSON, and gives it back; fails when the server stops or takes too long. */
export function untilAnswers(address: string, server: ChildProcess): Promise<unknown>;
