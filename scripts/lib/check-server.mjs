// What the checks of the server in the host's runtime share: a free local port, the pinned Wrangler dev server
// with its temporary state, and waiting until it answers. Each check kills the server and removes its state.
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as wait } from "node:timers/promises";

const DEPLOY_DIR = resolve(import.meta.dirname, "..", "..", "deploy");
const TOOL = join(DEPLOY_DIR, "node_modules", "wrangler", "bin", "wrangler.js");
const START_TIMEOUT_MS = 60_000;
const POLL_INTERVAL_MS = 250;
export const FRAMES_PER_SECOND = 70;
export const MAX_DIFFERENCE = 0.001;

async function freePort() {
  const probe = createServer();
  await new Promise((done, failed) => {
    probe.once("error", failed);
    probe.listen(0, "127.0.0.1", done);
  });
  const { port } = probe.address();
  await new Promise((done) => {
    probe.close(done);
  });
  return port;
}

export async function untilAnswers(address, server) {
  const deadlineMs = Date.now() + START_TIMEOUT_MS;
  const poll = async () => {
    if (Date.now() >= deadlineMs) throw new Error("the server did not answer in time");
    if (server.exitCode !== null) throw new Error(`the server stopped with exit code ${server.exitCode}`);
    try {
      const response = await fetch(address);
      if (response.ok) return await response.json();
    } catch {
      // Not listening yet.
    }
    await wait(POLL_INTERVAL_MS);
    return poll();
  };
  return poll();
}

/** Starts the built server in Wrangler's own development runtime, on a free port, with fresh state. */
export async function startServer(statePrefix) {
  const port = await freePort();
  const stateDir = mkdtempSync(join(tmpdir(), statePrefix));
  const args = [TOOL, "dev", "--ip", "127.0.0.1", "--port", String(port), "--persist-to", stateDir];
  const server = spawn(process.execPath, args, {
    cwd: DEPLOY_DIR,
    env: { ...process.env, CI: "true", NO_COLOR: "1", WRANGLER_SEND_METRICS: "false" },
    stdio: ["ignore", "ignore", "inherit"],
  });
  const stopped = new Promise((done) => {
    server.once("close", done);
  });
  const origin = `http://127.0.0.1:${port}`;
  return {
    origin,
    port,
    server,
    stop: async () => {
      server.kill();
      await stopped;
      rmSync(stateDir, { recursive: true, force: true });
    },
  };
}
