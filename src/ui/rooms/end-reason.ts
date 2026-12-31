import type { EndReason } from "../../multiplayer/room-connection";
import { ROOMS_TEXT } from "../../text/ui-text";

/** Every reason a connection can end, each with the text its screen shows. */
const END_REASON_TEXTS: Readonly<Record<EndReason, () => string>> = {
  ended: () => ROOMS_TEXT.endReasons.ended,
  badName: () => ROOMS_TEXT.endReasons.badName,
  otherRevision: () => ROOMS_TEXT.endReasons.otherRevision,
  badHill: () => ROOMS_TEXT.endReasons.badHill,
  full: () => ROOMS_TEXT.endReasons.full,
  notInRoom: () => ROOMS_TEXT.endReasons.notInRoom,
  notHost: () => ROOMS_TEXT.endReasons.notHost,
  wrongPhase: () => ROOMS_TEXT.endReasons.wrongPhase,
  wrongRound: () => ROOMS_TEXT.endReasons.wrongRound,
  phaseBackwards: () => ROOMS_TEXT.endReasons.phaseBackwards,
  notParticipant: () => ROOMS_TEXT.endReasons.notParticipant,
  alreadyJumped: () => ROOMS_TEXT.endReasons.alreadyJumped,
  tooFast: () => ROOMS_TEXT.endReasons.tooFast,
  late: () => ROOMS_TEXT.endReasons.late,
  badInputs: () => ROOMS_TEXT.endReasons.badInputs,
  removed: () => ROOMS_TEXT.endReasons.removed,
  banned: () => ROOMS_TEXT.endReasons.banned,
  listFull: () => ROOMS_TEXT.endReasons.listFull,
  notSelf: () => ROOMS_TEXT.endReasons.notSelf,
  failed: () => ROOMS_TEXT.endReasons.failed,
  notFound: () => ROOMS_TEXT.endReasons.notFound,
  tooOften: () => ROOMS_TEXT.endReasons.tooOften,
  chatTooFast: () => ROOMS_TEXT.endReasons.chatTooFast,
  silenced: () => ROOMS_TEXT.endReasons.silenced,
  chatOff: () => ROOMS_TEXT.endReasons.chatOff,
  badText: () => ROOMS_TEXT.endReasons.badText,
  badPlaces: () => ROOMS_TEXT.endReasons.badPlaces,
  replaced: () => ROOMS_TEXT.endReasons.replaced,
  refused: () => ROOMS_TEXT.endReasons.refused,
  lobby: () => ROOMS_TEXT.endReasons.lobby,
  tooLarge: () => ROOMS_TEXT.endReasons.tooLarge,
  badMessage: () => ROOMS_TEXT.endReasons.badMessage,
  tooMany: () => ROOMS_TEXT.endReasons.tooMany,
  lost: () => ROOMS_TEXT.endReasons.lost,
  left: () => ROOMS_TEXT.endReasons.left,
  closed: () => ROOMS_TEXT.endReasons.closed,
  unknown: () => ROOMS_TEXT.endReasons.unknown,
};

/** What is said after the connection ended for good, whichever reason ended it. */
export const endReasonText = (reason: EndReason): string => END_REASON_TEXTS[reason]();

/** Whether the room refused this release as too old, so the way to the newer one is offered. */
export const needsNewerRelease = (reason: EndReason): boolean => reason === "otherRevision";

/** Whether trying the connection again makes sense after this end. */
export const canRetryEnd = (reason: EndReason): boolean => reason === "lost";
