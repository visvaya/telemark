import type { ChatContent, ChatLineMessage } from "../multiplayer/room-protocol";
import { ROOM } from "../multiplayer/room-rules";

/** What the room keeps in memory only of the chat: the last lines, each player's rate and the last activity. */
export interface ChatMemory {
  /** A new line for this player, or null when they passed the rate limit; a line is kept in memory only. */
  accept: (player: string, content: ChatContent, nowMs: number) => ChatLineMessage | null;
  /** The last lines in order, for a player who says hello. */
  history: () => readonly ChatLineMessage[];
  /** Drops the kept lines, as when the leader turns chat off. */
  drop: () => void;
  /** When a chat line was last accepted, for the idle end; null before one in this object's memory. */
  lastActivityMs: () => number | null;
}

export function createChatMemory(): ChatMemory {
  let lines: ChatLineMessage[] = [];
  let number = 0;
  let lastAt: number | null = null;
  const recent = new Map<string, number[]>();
  const prune = (nowMs: number): void => {
    for (const [player, times] of recent) {
      const kept = times.filter((at) => nowMs - at < ROOM.CHAT_RATE_WINDOW_MS);
      if (kept.length === 0) recent.delete(player);
      else if (kept.length !== times.length) recent.set(player, kept);
    }
  };
  return {
    accept: (player, content, nowMs) => {
      prune(nowMs);
      const times = recent.get(player) ?? [];
      if (times.length >= ROOM.CHAT_RATE_LIMIT) return null;
      number += 1;
      const line: ChatLineMessage = {
        type: "chat",
        id: content.id,
        name: content.name,
        number,
        nowMs,
        text: content.text,
      };
      recent.set(player, [...times, nowMs]);
      lines = [...lines, line].slice(-ROOM.CHAT_HISTORY);
      lastAt = nowMs;
      return line;
    },
    history: () => lines,
    drop: () => {
      lines = [];
    },
    lastActivityMs: () => lastAt,
  };
}
