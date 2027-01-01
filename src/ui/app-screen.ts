import type { CompetitionKind } from "../game/competition";
import type { HillChoice } from "../game/hill-choice";
import type { ChallengeRouteScreen } from "./challenge-route";
import type { Place } from "./competitor-edit-model";
import type { ReplaySource } from "./jump-replay";
import type { RoomJoinLink } from "./rooms/room-join";

/** Every screen of the application. */
export type Screen =
  | { kind: "menu" }
  | { kind: "hills" }
  /** The details of one hill, on a phone. */
  | { kind: "hill"; hill: HillChoice }
  | { kind: "outfit" }
  | { kind: "howto" }
  | { kind: "install" }
  | { kind: "about" }
  | { kind: "privacy" }
  | { kind: "more" }
  | { kind: "settings" }
  | { kind: "replays" }
  /** The replays screen when a jump asked to be kept found no room for it. */
  | { kind: "replay-full" }
  /** A jump screen; with a replay of the original, it plays that first and says what is to be known of it. */
  | {
      kind: "jump";
      hill: HillChoice;
      replay?: ReplaySource;
      replayNote?: string | undefined;
      fromChallenge?: true;
    }
  | ChallengeRouteScreen
  /** A competition's setup, with the part the focus goes to when opened from a finished competition. */
  | { kind: "contest-setup"; competitionKind: CompetitionKind; focus?: "players" | "hills" }
  /** The saved competition's screen: resume it, start a new one, or go back. */
  | { kind: "contest-resume"; competitionKind: CompetitionKind }
  /** The question before a new competition replaces the saved one. */
  | { kind: "contest-replace"; competitionKind: CompetitionKind }
  /** The question before leaving a competition. */
  | { kind: "contest-leave" }
  /** The editor of a rival or a player. */
  | { kind: "rival-edit"; place: Place }
  /** The colours of a rival or a player. */
  | { kind: "rival-outfit"; place: Place }
  /** The editor of a team. */
  | { kind: "team-edit"; slot: number }
  /** A competition between its jumps: its board, or the hand over or result where players share the device. */
  | { kind: "contest"; hill: HillChoice }
  /** The board opened from a hand over screen during a round. */
  | { kind: "contest-table"; hill: HillChoice }
  /** A jump of the competition. */
  | { kind: "contest-jump"; hill: HillChoice }
  /** The cup standings between two competitions of a world cup. */
  | { kind: "cup-standings"; teams: boolean }
  /** The end of a world cup: the podium and the final standings. */
  | { kind: "cup-end"; teams: boolean }
  /** The screens of multiplayer rooms, with a join request from a link when the page had one. */
  | { kind: "rooms"; join?: RoomJoinLink };
