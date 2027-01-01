// Runs the built server of multiplayer rooms in the host's own runtime on this machine and plays two rounds with
// three clients: the server has to come to the same jumps the game computes, chat and the leader's tools work,
// one client drops and comes back in the first round, and the host leaves in the second. A foreign Origin, a code
// with no room and a jump sent too soon must be refused.
//
// Usage: node scripts/check-room-server.mjs
//   (run after `pnpm build` and `pnpm install --frozen-lockfile` in deploy/; takes about a minute, because the server
//   takes no jump sooner than it lasts)
import { randomBytes } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";

import { loadTypeScript } from "./lib/load-typescript.mjs";
import { acceptNoArguments } from "./lib/no-arguments.mjs";
import { FRAMES_PER_SECOND, MAX_DIFFERENCE, startServer, untilAnswers } from "./lib/check-server.mjs";

const CONNECT_TIMEOUT_MS = 10_000;
const MESSAGE_TIMEOUT_MS = 30_000;
const PING_INTERVAL_MS = 10_000;
const NAMES = ["Ala", "Ola", "Ewa"];

acceptNoArguments("Usage: node scripts/check-room-server.mjs");

const problem = (message) => new Error(message);
const near = (a, b) => Math.abs(a - b) < MAX_DIFFERENCE;

/** Clients still connected, closed when the check ends. */
const OPEN_CLIENTS = new Set();

function closeAllClients() {
  for (const client of OPEN_CLIENTS) client.close();
}

function openWebSocket(url, origin, pingText, extraHeaders = {}) {
  return new Promise((resolve, reject) => {
    const headers = { ...(origin === undefined ? {} : { Origin: origin }), ...extraHeaders };
    const ws = new WebSocket(url, { headers });
    const timer = setTimeout(() => {
      try {
        ws.close();
      } catch {
        // Already closed.
      }
      reject(new Error(`the connection to ${url} did not open in time`));
    }, CONNECT_TIMEOUT_MS);
    ws.addEventListener(
      "open",
      () => {
        clearTimeout(timer);
        resolve(new RoomClient(ws, pingText));
      },
      { once: true },
    );
    ws.addEventListener(
      "error",
      () => {
        clearTimeout(timer);
        reject(new Error(`the connection to ${url} was refused`));
      },
      { once: true },
    );
    ws.addEventListener(
      "close",
      (event) => {
        clearTimeout(timer);
        reject(new Error(`the connection to ${url} closed before it opened (${event.code})`));
      },
      { once: true },
    );
  });
}

class RoomClient {
  constructor(ws, pingText) {
    this.ws = ws;
    this.messages = [];
    this.waiters = new Set();
    this.closed = false;
    this.closeInfo = null;
    this.pingTimer = null;
    OPEN_CLIENTS.add(this);
    ws.addEventListener("message", (event) => {
      if (typeof event.data !== "string") return;
      // The answer to the ping text, sent by the host's auto-response without waking the room.
      if (event.data === "pong") return;
      let message;
      try {
        message = JSON.parse(event.data);
      } catch {
        return;
      }
      this.#deliver(message);
    });
    ws.addEventListener("close", (event) => {
      this.closed = true;
      this.closeInfo = { code: event.code, reason: event.reason };
      OPEN_CLIENTS.delete(this);
      if (this.pingTimer !== null) clearInterval(this.pingTimer);
      for (const waiter of this.waiters) {
        clearTimeout(waiter.timer);
        waiter.reject(new Error(`the connection closed (${event.code}) while waiting`));
      }
      this.waiters.clear();
    });
    if (pingText !== undefined) {
      this.pingTimer = setInterval(() => {
        if (!this.closed && this.ws.readyState === WebSocket.OPEN) this.ws.send(pingText);
      }, PING_INTERVAL_MS);
      this.pingTimer.unref?.();
    }
  }

  #deliver(message) {
    this.messages.push(message);
    for (const waiter of this.waiters) {
      if (waiter.predicate(message) === true) {
        clearTimeout(waiter.timer);
        this.waiters.delete(waiter);
        waiter.resolve(message);
      }
    }
  }

  cursor() {
    return this.messages.length;
  }

  send(message) {
    this.ws.send(JSON.stringify(message));
  }

  waitFor(predicate, from = 0, timeoutMs = MESSAGE_TIMEOUT_MS) {
    const existing = this.messages.slice(from).find((message) => predicate(message) === true);
    if (existing !== undefined) return Promise.resolve(existing);
    if (this.closed) return Promise.reject(new Error(`the connection is closed (${this.closeInfo?.code})`));
    return new Promise((resolve, reject) => {
      const waiter = { predicate, resolve, reject, timer: null };
      waiter.timer = setTimeout(() => {
        this.waiters.delete(waiter);
        reject(new Error("no matching message came in time"));
      }, timeoutMs);
      this.waiters.add(waiter);
    });
  }

  drop() {
    this.ws.close(4000, "drop");
  }

  closeWith(code, reason) {
    try {
      this.ws.close(code, reason);
    } catch {
      // Already closed.
    }
  }

  close() {
    if (this.closed) return;
    try {
      this.ws.close(1000, "done");
    } catch {
      // Already closed.
    }
  }
}

async function expectRefusedConnection(url, origin) {
  await new Promise((resolve, reject) => {
    const headers = origin === undefined ? {} : { Origin: origin };
    const ws = new WebSocket(url, { headers });
    const timer = setTimeout(() => {
      try {
        ws.close();
      } catch {
        // Already closed.
      }
      reject(new Error(`the connection to ${url} neither opened nor was refused in time`));
    }, CONNECT_TIMEOUT_MS);
    const done = () => {
      clearTimeout(timer);
      resolve();
    };
    ws.addEventListener("open", () => {
      clearTimeout(timer);
      ws.close();
      reject(new Error(`the connection to ${url} was accepted`));
    });
    ws.addEventListener("error", done, { once: true });
    ws.addEventListener("close", done, { once: true });
  });
}

const ROOM_LIMIT_WAIT_MS = 75_000;
const ROOM_RETRY_MS = 5_000;

async function makeRoom(origin, choices = {}) {
  const key = randomBytes(32).toString("base64url");
  const headers = { Authorization: `Bearer ${key}` };
  const init = { method: "POST", headers };
  if (Object.keys(choices).length === 0) return requestRoom(`${origin}/api/rooms`, init);
  return requestRoom(`${origin}/api/rooms`, {
    ...init,
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify(choices),
  });
}

/** Asks for a room; the server allows two a minute from one network, so a refusal is waited out for that long. */
async function requestRoom(url, init, giveUpAtMs = Date.now() + ROOM_LIMIT_WAIT_MS) {
  const response = await fetch(url, init);
  const text = await response.text();
  if (response.status === 429 && Date.now() < giveUpAtMs) {
    await wait(ROOM_RETRY_MS);
    return requestRoom(url, init, giveUpAtMs);
  }
  if (!response.ok) throw problem(`making a room: HTTP ${response.status} ${text}`);
  const parsed = JSON.parse(text);
  if (typeof parsed.code !== "string" || typeof parsed.id !== "string") {
    throw problem(`making a room: no code or id in ${text}`);
  }
  return { code: parsed.code, id: parsed.id };
}

async function checkUnknownHillPost(origin) {
  const key = randomBytes(32).toString("base64url");
  const response = await fetch(`${origin}/api/rooms`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ hillId: "x".repeat(64) }),
  });
  const text = await response.text();
  let body = null;
  try {
    body = JSON.parse(text);
  } catch {
    // Reported below.
  }
  if (response.status !== 422 || body?.error !== "badHill") {
    throw problem(`an unknown hill made a room: HTTP ${response.status} ${text}`);
  }
}

async function helloOn(client, key, name, { revision, protocol }) {
  const from = client.cursor();
  client.send({ type: "hello", key, name, revision, protocol });
  const answer = await client.waitFor(
    (message) =>
      message.type === "refused" ||
      (message.type === "room" && message.view.players.some((player) => player.own === true && player.name === name)),
    from,
  );
  return answer;
}

function viewOf(client) {
  const message = client.messages.toReversed().find((one) => one.type === "room");
  if (message === undefined) throw problem("a client has no room view");
  return message.view;
}

function shortIdOf(client, name) {
  const player = viewOf(client).players.find((one) => one.name === name);
  if (player === undefined) throw problem(`the room has no player named ${name}`);
  return player.id;
}

async function checkChatAndTools(clients) {
  const [host, second, third] = clients;
  const hostId = shortIdOf(host, "Ala");
  const secondId = shortIdOf(host, "Ola");
  const events = host.messages.filter((message) => message.type === "event");
  if (events.some((event) => event.kind === "joined" && event.name === "Ola") !== true) {
    throw problem("joining Ola sent no joined event");
  }
  if (events.some((event) => Object.hasOwn(event, "text")) === true) throw problem("a system event carried text");

  const chatFrom = clients.map((client) => client.cursor());
  second.send({ type: "chat", text: "  Cześć   załoga  " });
  const lines = await Promise.all(
    clients.map((client, i) => client.waitFor((message) => message.type === "chat", chatFrom[i])),
  );
  if (
    lines.some(
      (line) =>
        line.text !== "Cześć załoga" ||
        line.id !== secondId ||
        line.name !== "Ola" ||
        line.number !== 1 ||
        typeof line.nowMs !== "number",
    )
  ) {
    throw problem("a chat line did not reach every player with its sender, number and time");
  }

  const filteredFrom = clients.map((client) => client.cursor());
  third.send({ type: "chat", text: "kurwa example.com" });
  const filtered = await Promise.all(
    clients.map((client, i) => client.waitFor((message) => message.type === "chat", filteredFrom[i])),
  );
  if (filtered.some((line) => line.text !== "***** ***********")) {
    throw problem("chat did not hide a forbidden word and an address");
  }

  const offFrom = clients.map((client) => client.cursor());
  host.send({ type: "chatOn", on: false });
  await Promise.all(
    clients.map((client, i) =>
      client.waitFor((message) => message.type === "room" && message.view.chatOn === false, offFrom[i]),
    ),
  );
  const refusedFrom = second.cursor();
  second.send({ type: "chat", text: "off now" });
  const off = await second.waitFor((message) => message.type === "refused" || message.type === "chat", refusedFrom);
  if (off.type !== "refused" || off.reason !== "chatOff") throw problem("a chat line was accepted with chat off");

  const onFrom = clients.map((client) => client.cursor());
  host.send({ type: "chatOn", on: true });
  await Promise.all(
    clients.map((client, i) =>
      client.waitFor((message) => message.type === "room" && message.view.chatOn === true, onFrom[i]),
    ),
  );

  const silenceFrom = host.cursor();
  host.send({ type: "silence", id: secondId });
  await host.waitFor(
    (message) => message.type === "room" && message.view.players.some((p) => p.id === secondId && p.silenced === true),
    silenceFrom,
  );
  const silentFrom = second.cursor();
  second.send({ type: "chat", text: "silenced line" });
  const silenced = await second.waitFor((message) => message.type === "refused" || message.type === "chat", silentFrom);
  if (silenced.type !== "refused" || silenced.reason !== "silenced") {
    throw problem("a silenced player's line was not refused as silenced");
  }
  const unsilenceFrom = host.cursor();
  host.send({ type: "unsilence", id: secondId });
  await host.waitFor(
    (message) => message.type === "room" && message.view.players.some((p) => p.id === secondId && p.silenced === false),
    unsilenceFrom,
  );

  const badPlacesFrom = host.cursor();
  host.send({ type: "places", places: 2 });
  const badPlaces = await host.waitFor(
    (message) => message.type === "refused" || message.type === "room",
    badPlacesFrom,
  );
  if (badPlaces.type !== "refused" || badPlaces.reason !== "badPlaces") {
    throw problem("places below the players in the room was not refused as badPlaces");
  }
  const placesFrom = clients.map((client) => client.cursor());
  host.send({ type: "places", places: 4 });
  await Promise.all(
    clients.map((client, i) =>
      client.waitFor((message) => message.type === "room" && message.view.places === 4, placesFrom[i]),
    ),
  );
  const restoreFrom = host.cursor();
  host.send({ type: "places", places: 8 });
  await host.waitFor((message) => message.type === "room" && message.view.places === 8, restoreFrom);

  const handFrom = clients.map((client) => client.cursor());
  host.send({ type: "handOver", id: secondId });
  await Promise.all(
    clients.map((client, i) =>
      client.waitFor((message) => message.type === "room" && message.view.hostId === secondId, handFrom[i]),
    ),
  );
  const backFrom = clients.map((client) => client.cursor());
  second.send({ type: "handOver", id: hostId });
  await Promise.all(
    clients.map((client, i) =>
      client.waitFor((message) => message.type === "room" && message.view.hostId === hostId, backFrom[i]),
    ),
  );
  if (host.messages.some((message) => message.type === "event" && message.kind === "host") !== true) {
    throw problem("handing over sent no host event");
  }
}

async function join(origin, target, key, name, hello) {
  const wsUrl = `${origin.replace(/^http/, "ws")}/api/rooms/${target}`;
  const client = await openWebSocket(wsUrl, origin, hello.pingText);
  const answer = await helloOn(client, key, name, hello);
  if (answer.type === "refused") {
    client.close();
    throw problem(`hello of ${name} was refused with ${answer.reason}`);
  }
  return { client, view: answer.view };
}

async function joinRefused(origin, target, key, name, hello, reason) {
  const wsUrl = `${origin.replace(/^http/, "ws")}/api/rooms/${target}`;
  const client = await openWebSocket(wsUrl, origin, hello.pingText);
  const answer = await helloOn(client, key, name, hello);
  client.close();
  if (answer.type !== "refused" || answer.reason !== reason) {
    throw problem(`joining as ${name} was not refused with ${reason}`);
  }
}

async function startRound(clients, host, round) {
  const cursors = clients.map((client) => client.cursor());
  host.send({ type: "start" });
  const views = await Promise.all(
    clients.map((client, i) =>
      client.waitFor(
        (message) => message.type === "room" && message.view.phase === "round" && message.view.round === round,
        cursors[i],
      ),
    ),
  );
  const first = views[0].view;
  if (typeof first.seed !== "number" || typeof first.roundStartsAtMs !== "number") {
    throw problem(`round ${round} started without a seed or a start time`);
  }
  if (views.some(({ view }) => view.seed !== first.seed || view.roundStartsAtMs !== first.roundStartsAtMs)) {
    throw problem(`round ${round} gave the players different conditions`);
  }
  return { seed: first.seed, hillId: first.hillId, startsAtMs: first.roundStartsAtMs };
}

async function waitUntilAllowed(startsAtMs, durationsMs) {
  const longestMs = Math.max(...durationsMs);
  const waitMs = startsAtMs + longestMs - Date.now();
  if (waitMs > 0) await wait(waitMs);
}

function expectedJump(pilotJump, encodeInputs, hillId, seed, pilotSeed) {
  const { inputs, logic } = pilotJump(hillId, seed, pilotSeed);
  return {
    inputs: encodeInputs(inputs),
    distanceM: logic.distanceM,
    points: logic.points,
    fell: logic.fallType !== 0,
    durationMs: (logic.frame / FRAMES_PER_SECOND) * 1000,
  };
}

function expectScore(score, expected, where) {
  if (score === null) throw problem(`${where}: no score`);
  if (
    !near(score.distanceM, expected.distanceM) ||
    !near(score.points, expected.points) ||
    score.fell !== expected.fell
  ) {
    throw problem(
      `${where}: the server gave ${score.distanceM} m and ${score.points} points, ` +
        `the game ${expected.distanceM} m and ${expected.points}`,
    );
  }
}

function checkPlayerScores(view, roundIndex, expectedByName, where) {
  if (view.players.length !== expectedByName.size) {
    throw problem(`${where}: the room has ${view.players.length} players`);
  }
  for (const player of view.players) {
    const expected = expectedByName.get(player.name);
    if (expected === undefined) throw problem(`${where}: an unexpected player ${player.name}`);
    expectScore(player.scores[roundIndex] ?? null, expected, `${where}, ${player.name}, round ${roundIndex + 1}`);
  }
}

/** The first client to join hosts the room, so the joins go one after another in the players' order. */
async function joinAll(origin, code, keys, hello, index = 0, clients = []) {
  if (index >= NAMES.length) return clients;
  const name = NAMES[index];
  const { client, view } = await join(origin, code, keys[index], name, hello);
  if (view.players.length !== index + 1) throw problem(`joining ${name} gave ${view.players.length} players`);
  return joinAll(origin, code, keys, hello, index + 1, [...clients, client]);
}

async function checkRefusals(origin, code) {
  const wsUrl = `${origin.replace(/^http/, "ws")}/api/rooms/`;
  await expectRefusedConnection(`${wsUrl}${code}`, "https://evil.example");
  await expectRefusedConnection(`${wsUrl}${code}`, undefined);
  const unknownCode = code === "YYYYYY" ? "YYYYYX" : "YYYYYY";
  await expectRefusedConnection(`${wsUrl}${unknownCode}`, origin);
}

async function checkRefusedHello(origin, code, key, hello, host) {
  const wsUrl = `${origin.replace(/^http/, "ws")}/api/rooms/${code}`;
  const second = await openWebSocket(wsUrl, origin, hello.pingText);
  const from = second.cursor();
  second.send({ type: "hello", key, name: "kurwa", revision: hello.revision, protocol: hello.protocol });
  const answer = await second.waitFor(
    (message) => message.type === "refused" || (message.type === "room" && message.view.players.length > 0),
    from,
  );
  if (answer.type !== "refused" || answer.reason !== "badName") {
    throw problem("a refused hello on a second connection was not refused with badName");
  }
  const sendReady = async (ready) => {
    const at = host.cursor();
    host.send({ type: "ready", ready });
    const view = await host.waitFor(
      (message) =>
        message.type === "room" &&
        message.view.players.some((player) => player.own === true && player.ready === ready) === true,
      at,
    );
    if (view.view.phase !== "lobby") throw problem("the room left the lobby while checking a refused hello");
  };
  await sendReady(true);
  await sendReady(false);
}

async function checkConcurrent(origin, code, hello, host) {
  const wsUrl = `${origin.replace(/^http/, "ws")}/api/rooms/${code}`;
  const [one, two] = await Promise.all([
    // The client's own network header is ignored; the API counts the connection under its real network.
    openWebSocket(wsUrl, origin, hello.pingText, { "x-telemark-network": "198.51.100.99" }),
    openWebSocket(wsUrl, origin, hello.pingText),
  ]);
  const from = host.cursor();
  const helloOf = (key, name) => ({
    type: "hello",
    key,
    name,
    revision: hello.revision,
    protocol: hello.protocol,
  });
  one.send(helloOf(randomBytes(32).toString("base64url"), "Jan"));
  two.send(helloOf(randomBytes(32).toString("base64url"), "Iza"));
  host.send({ type: "settings", hillIds: ["own-16"], doubleCup: false });
  await host.waitFor(
    (message) =>
      message.type === "room" &&
      message.view.hillId === "own-16" &&
      ["Ala", "Ola", "Ewa", "Jan", "Iza"].every(
        (name) => message.view.players.some((player) => player.name === name) === true,
      ),
    from,
  );
  const afterLeave = host.cursor();
  // The leave arrives just before the close; it must be handled, not lost behind the close.
  one.send({ type: "leave" });
  one.close();
  two.send({ type: "leave" });
  await host.waitFor(
    (message) =>
      message.type === "room" &&
      message.view.players.length === NAMES.length &&
      message.view.players.every((player) => NAMES.includes(player.name)),
    afterLeave,
  );
}

/** Eight friends open the link at once: each gets a connection, before any of them has said hello. */
async function checkEightAtOnce(origin, code, hello) {
  const wsUrl = `${origin.replace(/^http/, "ws")}/api/rooms/${code}`;
  const clients = await Promise.all(Array.from({ length: 8 }, () => openWebSocket(wsUrl, origin, hello.pingText)));
  for (const client of clients) client.close();
}

async function checkUnknownHill(host) {
  const from = host.cursor();
  host.send({ type: "settings", hillIds: ["x".repeat(64)], doubleCup: false });
  const answer = await host.waitFor((message) => message.type === "refused" || message.type === "room", from);
  if (answer.type !== "refused" || answer.reason !== "badHill") {
    throw problem("an unknown hill was not refused with badHill");
  }
}

async function playRound1({ project, origin, code, keys, clients, hello }) {
  const { pilotJump, encodeInputs } = project;
  const round1 = await startRound(clients, clients[0], 1);
  const expected1 = NAMES.map((_name, i) => expectedJump(pilotJump, encodeInputs, round1.hillId, round1.seed, i + 1));
  const earlyFrom = clients[0].cursor();
  clients[0].send({ type: "jump", round: 1, inputs: expected1[0].inputs });
  const early = await clients[0].waitFor((message) => message.type === "refused" || message.type === "room", earlyFrom);
  if (early.type !== "refused" || early.reason !== "tooFast") {
    throw problem("a jump sent too soon was not refused with tooFast");
  }

  const dropFrom = [clients[0].cursor(), clients[1].cursor()];
  clients[2].drop();
  await Promise.all(
    [clients[0], clients[1]].map((client, i) =>
      client.waitFor(
        (message) =>
          message.type === "room" &&
          message.view.players.some((player) => player.name === NAMES[2] && player.connected === false),
        dropFrom[i],
      ),
    ),
  );
  const back = await join(origin, code, keys[2], NAMES[2], hello);
  if (back.view.phase !== "round" || back.view.round !== 1) {
    throw problem(`a client that came back in round 1 saw ${back.view.phase} round ${back.view.round}`);
  }
  const active = [...clients];
  active[2] = back.client;

  await waitUntilAllowed(
    round1.startsAtMs,
    expected1.map((jump) => jump.durationMs),
  );
  const from = active.map((client) => client.cursor());
  active.forEach((client, i) => client.send({ type: "jump", round: 1, inputs: expected1[i].inputs }));
  const views = await Promise.all(
    active.map((client, i) =>
      client.waitFor(
        (message) =>
          message.type === "room" &&
          message.view.phase === "between" &&
          message.view.round === 1 &&
          message.view.players.length === NAMES.length &&
          message.view.players.every((player) => player.scores[0] !== null),
        from[i],
      ),
    ),
  );
  const byName = new Map(NAMES.map((name, i) => [name, expected1[i]]));
  for (const i of active.keys()) {
    const own = views[i].view.players.find((player) => player.own === true);
    if (own?.name !== NAMES[i]) throw problem(`after round 1, client ${i} saw ${own?.name} as itself`);
  }
  checkPlayerScores(views[0].view, 0, byName, "after round 1");
  return { byName1: byName, clients: active };
}

async function playRound2({ project, clients, byName1 }) {
  const { pilotJump, encodeInputs } = project;
  const round2 = await startRound(clients, clients[0], 2);
  const remainingNames = NAMES.slice(1);
  const expected = remainingNames.map((_name, i) =>
    expectedJump(pilotJump, encodeInputs, round2.hillId, round2.seed, i + 2),
  );
  const leaveFrom = [clients[1].cursor(), clients[2].cursor()];
  clients[0].send({ type: "leave" });
  const afterLeave = await Promise.all(
    [clients[1], clients[2]].map((client, i) =>
      client.waitFor(
        (message) =>
          message.type === "room" &&
          message.view.phase === "round" &&
          message.view.round === 2 &&
          message.view.players.length === 2 &&
          message.view.players.some((player) => player.name === NAMES[0]) === false,
        leaveFrom[i],
      ),
    ),
  );
  const remainingView = afterLeave[0].view;
  if (remainingView.players.map((player) => player.name).join(",") !== remainingNames.join(",")) {
    throw problem(`after the host left, the room has ${remainingView.players.map((player) => player.name).join(",")}`);
  }
  const newHost = remainingView.players.find((player) => player.host === true);
  if (newHost?.name !== remainingNames[0] || remainingView.hostId !== newHost.id) {
    throw problem(`after the host left, ${newHost?.name} leads the room`);
  }

  await waitUntilAllowed(
    round2.startsAtMs,
    expected.map((jump) => jump.durationMs),
  );
  const remaining = [clients[1], clients[2]];
  const from = remaining.map((client) => client.cursor());
  remaining.forEach((client, i) => client.send({ type: "jump", round: 2, inputs: expected[i].inputs }));
  const views = await Promise.all(
    remaining.map((client, i) =>
      client.waitFor(
        (message) =>
          message.type === "room" &&
          message.view.phase === "finished" &&
          message.view.round === 2 &&
          message.view.players.length === 2 &&
          message.view.players.every((player) => player.scores[1] !== null),
        from[i],
      ),
    ),
  );
  const byName2 = new Map(remainingNames.map((name, i) => [name, expected[i]]));
  for (const i of remaining.keys()) {
    const own = views[i].view.players.find((player) => player.own === true);
    if (own?.name !== remainingNames[i]) throw problem(`after round 2, client ${i} saw ${own?.name} as itself`);
  }
  checkPlayerScores(views[0].view, 1, byName2, "after round 2");
  for (const { view } of views) {
    for (const player of view.players) {
      const previous = byName1.get(player.name);
      if (previous === undefined) throw problem(`after round 2, an unexpected player ${player.name}`);
      expectScore(player.scores[0] ?? null, previous, `after round 2, ${player.name}, round 1`);
    }
  }
  return { first: expected[0], remaining };
}

async function checkLeaderClose(remaining) {
  const [leader, other] = remaining;
  leader.send({ type: "leave" });
  const from = other.cursor();
  const view = await other.waitFor(
    (message) =>
      message.type === "room" &&
      message.view.players.some(
        (player) => player.own === true && player.host === true && player.id === message.view.hostId,
      ) === true &&
      message.view.players.length === 1,
    from,
  );
  if (view.view.phase !== "finished") throw problem("the room was not finished when its leader left");
  const rematchFrom = other.cursor();
  other.send({ type: "rematch" });
  await other.waitFor(
    (message) => message.type === "room" && message.view.phase === "lobby" && message.view.hostId !== null,
    rematchFrom,
  );
  const startFrom = other.cursor();
  other.send({ type: "start" });
  await other.waitFor(
    (message) => message.type === "room" && message.view.phase === "round" && message.view.round === 1,
    startFrom,
  );
}

async function listRooms(origin) {
  const response = await fetch(`${origin}/api/rooms`);
  const text = await response.text();
  if (!response.ok) throw problem(`listing rooms: HTTP ${response.status} ${text}`);
  const parsed = JSON.parse(text);
  if (!Array.isArray(parsed.rooms)) throw problem(`listing rooms: no rooms in ${text}`);
  return { text, rooms: parsed.rooms };
}

async function waitForRow(origin, id, present) {
  const deadline = Date.now() + 5_000;
  const shouldHave = Boolean(present);
  const step = async () => {
    const { rooms } = await listRooms(origin);
    const found = Boolean(rooms.some((row) => row.id === id));
    if (found === shouldHave) return;
    if (Date.now() > deadline) {
      throw problem(`the list ${shouldHave ? "has no" : "still has"} the row of room ${id}`);
    }
    await wait(100);
    return step();
  };
  await step();
}

async function checkRoomKinds(origin, hello) {
  const open = await makeRoom(origin, { access: "open", name: "Open room", places: 4 });
  const closed = await makeRoom(origin, { access: "closed" });
  const hidden = await makeRoom(origin);
  const keys = {
    openLeader: randomBytes(32).toString("base64url"),
    openGuest: randomBytes(32).toString("base64url"),
    closed: randomBytes(32).toString("base64url"),
  };
  const opened = await join(origin, open.id, keys.openLeader, "Ala", hello);
  await join(origin, closed.code, keys.closed, "Ola", hello);
  await join(origin, hidden.code, randomBytes(32).toString("base64url"), "Ewa", hello);
  const listed = await listRooms(origin);
  const openRow = listed.rooms.find((row) => row.id === open.id);
  const closedRow = listed.rooms.find((row) => row.id === closed.id);
  if (openRow?.access !== "open" || closedRow?.access !== "closed") {
    throw problem("the list does not have both the open and the closed room");
  }
  if (openRow?.places !== 4) throw problem("the list does not show the places the room was made with");
  if (listed.rooms.some((row) => row.id === hidden.id) === true) throw problem("the list has the hidden room");
  if (listed.text.includes(closed.code)) throw problem("the list answer holds the code of the closed room");
  await expectRefusedConnection(`${origin.replace(/^http/, "ws")}/api/rooms/${closed.id}`, origin);
  // The open room is joined from the list; a guest joins, is removed, returns and is banned.
  const guest = await join(origin, open.id, keys.openGuest, "Jan", hello);
  const guestId = guest.view.players.find((player) => player.own === true)?.id;
  if (guestId === undefined) throw problem("the open room's guest has no short id");
  const removedFrom = guest.client.messages.length;
  opened.client.send({ type: "remove", id: guestId });
  const removed = await guest.client.waitFor(
    (message) => message.type === "refused" && message.reason === "removed",
    removedFrom,
  );
  if (removed.reason !== "removed") throw problem("the removed guest was not told removed");
  const returning = await join(origin, open.id, keys.openGuest, "Jan", hello);
  if (returning.view.players.length !== 2) throw problem("the removed player did not come back");
  const returningId = returning.view.players.find((player) => player.own === true)?.id;
  if (returningId === undefined) throw problem("the returning player has no short id");
  opened.client.send({ type: "ban", id: returningId });
  await returning.client.waitFor((message) => message.type === "refused" && message.reason === "banned");
  await joinRefused(origin, open.id, keys.openGuest, "Jan", hello, "banned");
  // The row disappears when the room ends.
  opened.client.send({ type: "leave" });
  await waitForRow(origin, open.id, false);
  await join(origin, closed.code, randomBytes(32).toString("base64url"), "Iza", hello);
  const closedRowBefore = await listRooms(origin);
  if (closedRowBefore.rooms.some((row) => row.id === closed.id) !== true) {
    throw problem("the closed room left the list too early");
  }
  // End the closed room by closing its players with leave; both rows must be gone.
  for (const client of OPEN_CLIENTS) {
    if (client.ws.url.endsWith(`/${closed.code}`) === true) {
      client.send({ type: "leave" });
    }
  }
  await waitForRow(origin, closed.id, false);
  // The hidden room is still neither listed nor affected by the list.
  const hiddenList = await listRooms(origin);
  if (hiddenList.rooms.some((row) => row.id === hidden.id) === true)
    throw problem("the hidden room appeared in the list");
}

async function check(server, project) {
  const { origin } = server;
  const room = await makeRoom(origin);
  const code = room.code;
  const keys = NAMES.map(() => randomBytes(32).toString("base64url"));
  const hello = { revision: project.CHALLENGE_REVISION, protocol: project.ROOM.PROTOCOL, pingText: project.PING_TEXT };
  await checkEightAtOnce(origin, code, hello);
  const clients = await joinAll(origin, code, keys, hello);
  await checkRefusals(origin, code);
  await checkUnknownHillPost(origin);
  await checkRefusedHello(origin, code, keys[0], hello, clients[0]);
  await checkUnknownHill(clients[0]);
  await checkChatAndTools(clients);
  await checkConcurrent(origin, code, hello, clients[0]);
  const { byName1, clients: active } = await playRound1({ project, origin, code, keys, clients, hello });
  const { first, remaining } = await playRound2({ project, clients: active, byName1 });
  await checkLeaderClose(remaining);
  await checkRoomKinds(origin, hello);
  return `${code}, ${first.distanceM} m, ${first.points} points, as in the game`;
}

async function main() {
  const { pilotJump } = await loadTypeScript("src/challenge/test-support/pilot-jump.ts");
  const { encodeInputs } = await loadTypeScript("src/storage/input-codec.ts");
  const { CHALLENGE_REVISION } = await loadTypeScript("src/challenge/challenge-rules.ts");
  const { ROOM } = await loadTypeScript("src/multiplayer/room-rules.ts");
  const { PING_TEXT } = await loadTypeScript("src/server/room-session.ts");
  const server = await startServer("telemark-rooms-");
  try {
    await untilAnswers(`${server.origin}/api/challenge/today`, server.server);
    const result = await check(server, { pilotJump, encodeInputs, CHALLENGE_REVISION, ROOM, PING_TEXT });
    console.log(`check-room-server: ${result}`);
    return 0;
  } catch (error) {
    console.error(`check-room-server: ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  } finally {
    closeAllClients();
    await server.stop();
  }
}

process.exitCode = await main();
