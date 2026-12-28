import type { RemoteDay } from "./challenge-api";
import type { RemoteAllowance, RemoteRoom } from "./room-api";
import type { RemoteRoomList } from "./room-list-types";

interface RateLimit {
  limit: (options: { key: string }) => Promise<{ success: boolean }>;
}

interface AllowanceNamespace {
  getByName: (name: string) => RemoteAllowance;
}

export interface Env {
  CHALLENGE_DAYS: { getByName: (day: string) => RemoteDay };
  ROOMS: { getByName: (roomId: string) => RemoteRoom };
  ROOM_LIST: { getByName: (name: string) => RemoteRoomList };
  ROOM_ALLOWANCE: AllowanceNamespace;
  API_LIMIT: RateLimit;
  START_LIMIT: RateLimit;
  ROOM_LIMIT: RateLimit;
  JOIN_LIMIT: RateLimit;
  LIST_LIMIT: RateLimit;
}

export interface RoomEnv {
  ROOM_ALLOWANCE: AllowanceNamespace;
  ROOM_LIST: { getByName: (name: string) => RemoteRoomList };
}
