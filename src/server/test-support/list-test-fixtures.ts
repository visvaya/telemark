import { field } from "../../game/field";
import { ROOM } from "../../multiplayer/room-rules";

export const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

export const codeOfIndex = (index: number): string => {
  let n = index;
  return Array.from({ length: ROOM.CODE_CHARS }, () => {
    const ch = ROOM.CODE_ALPHABET.charAt(n % ROOM.CODE_ALPHABET.length);
    n = Math.floor(n / ROOM.CODE_ALPHABET.length);
    return ch;
  }).join("");
};

export const listedRowAt = (id: string, at: number) => ({
  id,
  access: "open" as const,
  name: "R",
  hostName: "H",
  hillId: "own-15",
  hillCount: 1,
  players: 1,
  connected: 1,
  places: 8,
  state: "waiting" as const,
  createdAtMs: at,
  updatedAtMs: at,
  revision: 1,
});

export const listMetaOf = (ctx: { database: { prepare: (query: string) => { get: () => unknown } } }) => {
  const row = ctx.database.prepare("SELECT content FROM list_meta WHERE id = 1").get();
  const content = field(row, "content");
  if (typeof content !== "string") throw new TypeError("no list meta");
  const parsed: unknown = JSON.parse(content);
  if (!isRecord(parsed)) throw new TypeError("bad list meta");
  return parsed;
};
