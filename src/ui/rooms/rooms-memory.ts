import { OWN_HILLS } from "../../game/hill-choice";

/** What the multiplayer screens remember while the game stays open: one page session. */
export type RoomFold = "players" | "chat" | "banned" | "hills" | "roomHills" | "hillResults" | "cup";

let folds: Partial<Record<RoomFold, boolean>> = {};
let rulesSeen = false;
let lastHillId: string | null = null;

export const isRoomFold = (section: RoomFold): boolean => folds[section] === true;
export const setRoomFold = (section: RoomFold, folded: boolean): void => {
  folds = { ...folds, [section]: folded };
};

export const areChatRulesSeen = (): boolean => rulesSeen;
export const markChatRulesSeen = (): void => {
  rulesSeen = true;
};

/** The last own hill used in a room this page session, else the first own hill. */
export const lastRoomHillId = (): string => lastHillId ?? OWN_HILLS[0]?.id ?? "";

export const rememberRoomHill = (hillId: string): void => {
  if (OWN_HILLS.some((hill) => hill.id === hillId)) lastHillId = hillId;
};
