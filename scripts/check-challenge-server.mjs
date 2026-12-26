// Runs the built server of the daily challenge in the host's own runtime on this machine and plays one attempt
// against it: the server has to come to the result the game comes to, frame for frame, in another engine. Then it
// changes the name in the table.
//
// Usage: node scripts/check-challenge-server.mjs
//   (run after `pnpm build` and `pnpm install --frozen-lockfile` in deploy/; takes about half a minute, because the
//   server takes no jump sooner than it lasts)
import { spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as wait } from "node:timers/promises";

import { loadTypeScript } from "./lib/load-typescript.mjs";
import { acceptNoArguments } from "./lib/no-arguments.mjs";

const DEPLOY_DIR = resolve(import.meta.dirname, "..", "deploy");
const TOOL = join(DEPLOY_DIR, "node_modules", "wrangler", "bin", "wrangler.js");
const START_TIMEOUT_MS = 60_000;
const POLL_INTERVAL_MS = 250;
const FRAMES_PER_SECOND = 70;
const MAX_DIFFERENCE = 0.001;
/** The name the jump is given once it is in the table. */
const NEW_NAME = "Nowe";

acceptNoArguments("Usage: node scripts/check-challenge-server.mjs");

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

async function untilAnswers(address, server) {
  const deadlineMs = Date.now() + START_TIMEOUT_MS;
  while (Date.now() < deadlineMs) {
    if (server.exitCode !== null) throw new Error(`the server stopped with exit code ${server.exitCode}`);
    try {
      // oxlint-disable-next-line no-await-in-loop -- one request at a time, until the server is up
      const response = await fetch(address);
      // oxlint-disable-next-line no-await-in-loop -- as above
      if (response.ok) return await response.json();
    } catch {
      // Not listening yet.
    }
    // oxlint-disable-next-line no-await-in-loop -- as above
    await wait(POLL_INTERVAL_MS);
  }
  throw new Error("the server did not answer in time");
}

async function playAttempt(origin, today) {
  const { pilotJump } = await loadTypeScript("src/challenge/test-support/pilot-jump.ts");
  const { encodeInputs } = await loadTypeScript("src/storage/input-codec.ts");
  const { CHALLENGE_REVISION } = await loadTypeScript("src/challenge/challenge-rules.ts");
  const key = randomBytes(32).toString("base64url");
  const post = async (action, body) => {
    const response = await fetch(`${origin}/api/challenge/${action}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify(body),
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`${action}: HTTP ${response.status} ${text}`);
    return JSON.parse(text);
  };
  const attempt = { day: today.day, attempt: randomUUID(), revision: CHALLENGE_REVISION };
  const { hillId, seed } = await post("attempt", attempt);
  const { inputs, logic } = pilotJump(hillId, seed, 1);
  await wait((logic.frame / FRAMES_PER_SECOND) * 1000);
  const result = await post("jump", { ...attempt, name: "Test", inputs: encodeInputs(inputs) });
  await post("name", { day: attempt.day, name: NEW_NAME });
  const table = await (await fetch(`${origin}/api/challenge/${attempt.day}`)).json();
  return { hillId, logic, result, table };
}

async function main() {
  const port = await freePort();
  const stateDir = mkdtempSync(join(tmpdir(), "telemark-challenge-"));
  const args = [TOOL, "dev", "--ip", "127.0.0.1", "--port", String(port), "--persist-to", stateDir];
  const server = spawn(process.execPath, args, {
    cwd: DEPLOY_DIR,
    env: { ...process.env, CI: "true", NO_COLOR: "1", WRANGLER_SEND_METRICS: "false" },
    stdio: ["ignore", "ignore", "inherit"],
  });
  const stopped = new Promise((done) => {
    server.once("close", done);
  });
  try {
    const origin = `http://127.0.0.1:${port}`;
    const today = await untilAnswers(`${origin}/api/challenge/today`, server);
    const { hillId, logic, result, table } = await playAttempt(origin, today);
    const near = (a, b) => Math.abs(a - b) < MAX_DIFFERENCE;
    if (!near(result.distanceM, logic.distanceM) || !near(result.points, logic.points)) {
      console.error(
        `check-challenge-server: the server came to ${result.distanceM} m and ${result.points} points, ` +
          `the game to ${logic.distanceM} m and ${logic.points}`,
      );
      return 1;
    }
    if (table.rows.length !== 1 || table.rows[0].points !== result.points) {
      console.error("check-challenge-server: the jump is not in the table");
      return 1;
    }
    if (table.rows[0].name !== NEW_NAME) {
      console.error(`check-challenge-server: the name in the table is still ${table.rows[0].name}`);
      return 1;
    }
    console.log(`check-challenge-server: ${hillId}, ${result.distanceM} m, ${result.points} points, as in the game`);
    return 0;
  } finally {
    server.kill();
    await stopped;
    rmSync(stateDir, { recursive: true, force: true });
  }
}

process.exitCode = await main();
