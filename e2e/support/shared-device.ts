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

/** Jumps of the players in the second round already made at each stage; null for one still at the board. */
const SECOND_ROUND_JUMPS = { between: null, last: 1, finished: 2 } as const;

interface SharedContestOptions {
  names?: readonly string[];
  rivals?: number;
  fell?: boolean;
}

/**
 * A kept competition of two players on the built-in hill, with so many computer jumpers scoring themselves: at the
 * board between the rounds, before the last jump or at its finished result.
 */
export function sharedContest(
  stage: keyof typeof SECOND_ROUND_JUMPS,
  { names = [], rivals = 0, fell = false }: SharedContestOptions = {},
): SavedContest {
  const hill = OWN_HILLS[0];
  if (hill === undefined) throw new Error("no own hill");
  const settings = {
    ...DEFAULT_COMPETITION_SETTINGS,
    hillIds: [hill.id],
    players: DEFAULT_COMPETITION_SETTINGS.players.map((_on, slot) => slot < 2),
    cpus: DEFAULT_COMPETITION_SETTINGS.cpus.map((cpu, slot) => ({ ...cpu, on: slot < rivals })),
    playerDetails: names.map((name) => ({ name })),
  };
  let seed = 7;
  const nextSeed = () => ++seed;
  const started = startRun([hill], settings, seed, nextSeed, "centimetre");
  if (started === null) throw new Error("no run");
  const score: JumpScore = { distanceM: 90, points: 100, fell };
  /** A player's jump, and those of the computer jumpers after it, who score for themselves. */
  const jumped = (before: CompetitionRun) => withUnwatchedJumps(withScore(before, score), nextSeed);
  let run = started;
  while (run.roundStarted) run = jumped(run);
  const made = SECOND_ROUND_JUMPS[stage];
  if (made === null) return keptOf(run, "board");
  run = withUnwatchedJumps(withNextRound(run), nextSeed);
  for (let jump = 0; jump < made; jump++) run = jumped(run);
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
