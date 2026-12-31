import type { Page } from "@playwright/test";
import { DEFAULT_COMPETITION_SETTINGS, type JumpScore } from "../../src/game/competition";
import { startRun, withNextRound, withScore } from "../../src/game/competition-run";
import { keptOf, type SavedContest } from "../../src/game/contest-save";
import { OWN_HILLS } from "../../src/game/hill-choice";
import { DEFAULT_TURNS_SETUP, turnsCompetitionSettings } from "../../src/game/turns";
import { press, reloadGame, SAVE_KEY } from "./app";
import { CATALOGS, type Catalog } from "./catalogs";
import { expect, type DeviceTraits } from "./fixtures";

const PL = CATALOGS.pl;

/** Jumps of two players already made at each stage a saved game of turns is put at. */
const JUMPS_MADE = { between: 2, last: 3, finished: 4 } as const;

/**
 * A saved game of turns of two players on the built-in hill: at the board between the rounds, before the last jump
 * or at its finished result. Games of different `seed` are different games, though they may look the same.
 */
export function turnsContest(
  stage: keyof typeof JUMPS_MADE,
  { names = [], fell = false, seed = 7 }: { names?: readonly string[]; fell?: boolean; seed?: number } = {},
): SavedContest {
  const hill = OWN_HILLS[0];
  if (hill === undefined) throw new Error("no own hill");
  const base = { ...DEFAULT_COMPETITION_SETTINGS, playerDetails: names.map((name) => ({ name })) };
  const settings = turnsCompetitionSettings(base, DEFAULT_TURNS_SETUP.players, hill.id);
  let run = startRun([hill], settings, seed, () => 1, "centimetre");
  if (run === null) throw new Error("no run");
  const score: JumpScore = { distanceM: 90, points: 100, fell };
  for (let jump = 0; jump < JUMPS_MADE[stage]; jump++) {
    if (jump === 2) run = withNextRound(run);
    run = withScore(run, score);
  }
  return keptOf(run, "board");
}

/** Puts a saved game of turns in the stored save and loads the game anew. */
export async function keepTurnsContest(page: Page, contest: SavedContest): Promise<void> {
  await page.evaluate(
    ({ key, saved }) => {
      localStorage.setItem(key, JSON.stringify({ schemaVersion: 2, records: {}, settings: {}, contest: saved }));
    },
    { key: SAVE_KEY, saved: contest },
  );
  await reloadGame(page);
}

/** Opens the choice of multiplayer from the menu. */
export async function openMultiplayer(page: Page, traits: DeviceTraits, t: Catalog = PL): Promise<void> {
  await press(page.getByRole("button", { name: t.menu.multiplayer, exact: true }), traits);
  await expect(page.getByRole("heading", { name: t.rooms.mode.turnsTitle, level: 2 })).toBeVisible();
}

/** The name of the jumper the hand over screen waits for. */
export async function currentTurnsName(page: Page): Promise<string> {
  const text = await page.locator(".turns-current").innerText();
  return text.replaceAll("\u00ad", "").trim();
}
