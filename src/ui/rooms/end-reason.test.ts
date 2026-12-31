import { afterEach, describe, expect, it } from "vitest";
import type { EndReason } from "../../multiplayer/room-connection";
import { messages as en } from "../../text/locales/en";
import { messages as pl } from "../../text/locales/pl";
import { rooms as csRooms } from "../../text/rooms/cs";
import { rooms as deRooms } from "../../text/rooms/de";
import { rooms as enRooms } from "../../text/rooms/en";
import { rooms as fiRooms } from "../../text/rooms/fi";
import { rooms as frRooms } from "../../text/rooms/fr";
import { rooms as jaRooms } from "../../text/rooms/ja";
import { rooms as nbRooms } from "../../text/rooms/nb";
import { rooms as plRooms } from "../../text/rooms/pl";
import { rooms as skRooms } from "../../text/rooms/sk";
import { rooms as slRooms } from "../../text/rooms/sl";
import type { RoomsMessages } from "../../text/rooms-messages";
import { setRoomsTexts, setTexts } from "../../text/ui-text";
import { canRetryEnd, endReasonText, needsNewerRelease } from "./end-reason";

const isEndReason = (key: string): key is EndReason => Object.hasOwn(plRooms.endReasons, key);

const CATALOGS: readonly (readonly [string, RoomsMessages])[] = [
  ["pl", plRooms],
  ["en", enRooms],
  ["de", deRooms],
  ["nb", nbRooms],
  ["sl", slRooms],
  ["fi", fiRooms],
  ["fr", frRooms],
  ["ja", jaRooms],
  ["cs", csRooms],
  ["sk", skRooms],
];

describe("the end of a room connection", () => {
  afterEach(() => {
    setTexts("pl", pl);
    setRoomsTexts(plRooms);
  });

  it("has a text for every reason in all ten languages", () => {
    const keys = Object.keys(plRooms.endReasons).toSorted();
    expect(keys.length).toBeGreaterThan(30);
    for (const [id, rooms] of CATALOGS) {
      expect(Object.keys(rooms.endReasons).toSorted()).toEqual(keys);
      for (const [key, text] of Object.entries(rooms.endReasons)) {
        expect(`${id}.${key}: ${text.trim()}`).not.toBe(`${id}.${key}: `);
      }
    }
  });

  it("returns the catalog text of each reason, with no default branch", () => {
    for (const reason of Object.keys(plRooms.endReasons).filter(isEndReason)) {
      setRoomsTexts(plRooms);
      expect(endReasonText(reason)).toBe(plRooms.endReasons[reason]);
    }
    setTexts("en", en);
    setRoomsTexts(enRooms);
    expect(endReasonText("removed")).toBe(enRooms.endReasons.removed);
  });

  it("offers a new try only after the connection was given up", () => {
    expect(canRetryEnd("lost")).toBe(true);
    expect(canRetryEnd("removed")).toBe(false);
    expect(canRetryEnd("left")).toBe(false);
  });
});

it("only a release refused as too old is offered the newer one", () => {
  expect(needsNewerRelease("otherRevision")).toBe(true);
  expect(needsNewerRelease("lost")).toBe(false);
  expect(needsNewerRelease("closed")).toBe(false);
});
