import { UI_TEXT } from "../text/ui-text";
import type { Screen } from "./app-screen";
import { SOFT_HYPHEN } from "./typeset";

const T = () => UI_TEXT.pageTitle;
/** A tab and a screen reader need no places where a long word may be divided. */
const withApp = (screen: string): string => T().withApp(screen.replaceAll(SOFT_HYPHEN, ""), UI_TEXT.appName);

/** What the title needs to know about the screen shown; a hill may come with only its name and K point. */
export type TitledScreen =
  | Screen
  | { kind: "contest" | "contest-jump" | "hill" | "jump"; hill: { name: string; kPointM: number } }
  | { kind: "contest-setup" };

/** The title of a screen of a competition, a cup or an editor; null for another screen. */
function contestTitleOf(screen: Exclude<TitledScreen, { kind: "rooms" }>): string | null {
  const kinds = UI_TEXT.competition.kinds;
  if (screen.kind === "contest-setup") {
    return withApp("competitionKind" in screen ? kinds[screen.competitionKind] : T().competitionSetup);
  }
  if (screen.kind === "contest-resume" || screen.kind === "contest-replace") {
    return withApp(screen.turns === true ? UI_TEXT.menu.multiplayer : kinds[screen.competitionKind]);
  }
  if (screen.kind === "contest-leave") {
    return withApp(screen.turns === true ? UI_TEXT.menu.multiplayer : T().competitionSetup);
  }
  if (screen.kind === "turns-setup" || screen.kind === "turns") return withApp(UI_TEXT.menu.multiplayer);
  if (screen.kind === "rival-edit") return withApp(UI_TEXT.competition.rivalTitle);
  if (screen.kind === "rival-outfit") return withApp(T().outfit);
  if (screen.kind === "team-edit") return withApp(UI_TEXT.competition.teamTitle);
  if (screen.kind === "cup-standings") return withApp(screen.teams ? T().teamCupStandings : T().cupStandings);
  if (screen.kind === "cup-end") return withApp(screen.teams ? T().teamCupEnd : T().cupEnd);
  if (screen.kind === "contest" || screen.kind === "contest-jump") {
    return withApp(T().competition(UI_TEXT.hillLabel(screen.hill.name, screen.hill.kPointM)));
  }
  return null;
}

/**
 * Title of the page for a screen. Each screen has its own, so a browser tab, the history and a screen reader say
 * where the player is; the name of the game comes last, after what changes.
 */
function baseTitle(screen: Exclude<TitledScreen, { kind: "rooms" }>): string {
  const contest = contestTitleOf(screen);
  if (contest !== null) return contest;
  if (screen.kind === "hill") return withApp(UI_TEXT.hillLabel(screen.hill.name, screen.hill.kPointM));
  if (screen.kind === "jump") {
    return withApp(T().jump(UI_TEXT.hillLabel(screen.hill.name, screen.hill.kPointM)));
  }
  const titles: Readonly<Record<string, string | undefined>> = {
    menu: UI_TEXT.appName,
    hills: withApp(T().hills),
    outfit: withApp(T().outfit),
    howto: withApp(T().howTo),
    install: withApp(T().install),
    about: withApp(T().about),
    privacy: withApp(T().privacy),
    more: withApp(T().more),
    settings: withApp(T().settings),
    replays: withApp(T().replays),
    "replay-full": withApp(T().replays),
    challenge: withApp(UI_TEXT.challenge.title),
    "challenge-jump": withApp(UI_TEXT.challenge.title),
  };
  return titles[screen.kind] ?? withApp(T().competitionSetup);
}

/** Title of the page for a screen; each screen has its own, with the game's name last. */
export function screenTitle(screen: TitledScreen): string {
  if (screen.kind === "rooms") return withApp(UI_TEXT.menu.multiplayer);
  return baseTitle(screen);
}
