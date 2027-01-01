import type { Page } from "@playwright/test";
import { DEFAULT_COMPETITION_SETTINGS, type JumpScore } from "../../src/game/competition";
import {
  startRun,
  withNextRound,
  withScore,
  withUnwatchedJumps,
  type CompetitionRun,
} from "../../src/game/competition-run";
import { keptOf, type SavedContest } from "../../src/game/contest-save";
import { OWN_HILLS } from "../../src/game/hill-choice";
import { reloadGame, SAVE_KEY } from "./app";

/** Players still to jump in the second round at each stage; null for one still at the board after the first. */
const PLAYERS_LEFT = { between: null, last: 1, finished: 0 } as const;

interface SharedContestOptions {
  players?: number;
  /** More than one makes a cup, whose first competition reaches the stage. */
  hills?: number;
  names?: readonly string[];
  rivals?: number;
  fell?: boolean;
  /** The points of each jump of a player; high ones put the players above the computer jumpers. */
  points?: number;
}

/**
 * A kept competition on the built-in hills, of two players unless told otherwise, with so many computer jumpers
 * scoring themselves: at the board between the rounds, before the last jump or at its finished result.
 */
export function sharedContest(
  stage: keyof typeof PLAYERS_LEFT,
  { players = 2, hills = 1, names = [], rivals = 0, fell = false, points = 100 }: SharedContestOptions = {},
): SavedContest {
  const chosen = OWN_HILLS.slice(0, hills);
  const settings = {
    ...DEFAULT_COMPETITION_SETTINGS,
    hillIds: chosen.map((hill) => hill.id),
    players: DEFAULT_COMPETITION_SETTINGS.players.map((_on, slot) => slot < players),
    cpus: DEFAULT_COMPETITION_SETTINGS.cpus.map((cpu, slot) => ({ ...cpu, on: slot < rivals })),
    playerDetails: names.map((name) => ({ name })),
  };
  let seed = 7;
  const nextSeed = () => ++seed;
  const started = startRun(chosen, settings, seed, nextSeed, "centimetre");
  if (started === null) throw new Error("no run");
  const score: JumpScore = { distanceM: 90, points, fell };
  /** A player's jump, and those of the computer jumpers after it, who score for themselves. */
  const jumped = (before: CompetitionRun) => withUnwatchedJumps(withScore(before, score), nextSeed);
  let run = started;
  while (run.roundStarted) run = jumped(run);
  const left = PLAYERS_LEFT[stage];
  if (left === null) return keptOf(run, "board");
  run = withUnwatchedJumps(withNextRound(run), nextSeed);
  for (let jump = 0; jump < players - left; jump++) run = jumped(run);
  return keptOf(run, "board");
}

/** Puts a kept competition in the stored save and loads the game anew. */
export async function keepContest(page: Page, contest: unknown): Promise<void> {
  await page.evaluate(
    ({ key, saved }) => {
      localStorage.setItem(key, JSON.stringify({ schemaVersion: 2, records: {}, settings: {}, contest: saved }));
    },
    { key: SAVE_KEY, saved: contest },
  );
  await reloadGame(page);
}

/** The name of the jumper the hand over screen waits for. */
export async function currentName(page: Page): Promise<string> {
  const text = await page.locator(".hand-over-current").innerText();
  return text.replaceAll("\u00ad", "").trim();
}
