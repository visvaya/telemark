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

/**
 * Title of the page for a screen. Each screen has its own, so a browser tab, the history and a screen reader say
 * where the player is; the name of the game comes last, after what changes.
 */
export function screenTitle(screen: TitledScreen): string {
  switch (screen.kind) {
    case "menu":
      return UI_TEXT.appName;
    case "hills":
      return withApp(T().hills);
    case "hill":
      return withApp(UI_TEXT.hillLabel(screen.hill.name, screen.hill.kPointM));
    case "outfit":
      return withApp(T().outfit);
    case "howto":
      return withApp(T().howTo);
    case "install":
      return withApp(T().install);
    case "about":
      return withApp(T().about);
    case "privacy":
      return withApp(T().privacy);
    case "more":
      return withApp(T().more);
    case "settings":
      return withApp(T().settings);
    case "replays":
    case "replay-full":
      return withApp(T().replays);
    case "challenge":
    case "challenge-jump":
      return withApp(UI_TEXT.challenge.title);
    case "contest-setup":
      return withApp(
        "competitionKind" in screen ? UI_TEXT.competition.kinds[screen.competitionKind] : T().competitionSetup,
      );
    case "contest-resume":
    case "contest-replace":
      return withApp(UI_TEXT.competition.kinds[screen.competitionKind]);
    case "contest-leave":
      return withApp(T().competitionSetup);
    case "rival-edit":
      return withApp(UI_TEXT.competition.rivalTitle);
    case "rival-outfit":
      return withApp(T().outfit);
    case "team-edit":
      return withApp(UI_TEXT.competition.teamTitle);
    case "cup-standings":
      return withApp(screen.teams ? T().teamCupStandings : T().cupStandings);
    case "cup-end":
      return withApp(screen.teams ? T().teamCupEnd : T().cupEnd);
    case "contest":
    case "contest-jump":
      return withApp(T().competition(UI_TEXT.hillLabel(screen.hill.name, screen.hill.kPointM)));
    case "jump":
      return withApp(T().jump(UI_TEXT.hillLabel(screen.hill.name, screen.hill.kPointM)));
    default:
      return withApp(T().competitionSetup);
  }
}
