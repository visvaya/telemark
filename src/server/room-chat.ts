import type { ChatContent, ChatLineMessage } from "../multiplayer/room-protocol";
import { ROOM } from "../multiplayer/room-rules";

/** What the room keeps in memory only of the chat: the last lines and each player's rate. */
export interface ChatMemory {
  /** A new line for this player, or null when they passed the rate limit; a line is kept in memory only. */
  accept: (player: string, content: ChatContent, nowMs: number) => ChatLineMessage | null;
  /** The last lines in order, for a player who says hello. */
  history: () => readonly ChatLineMessage[];
  /** Drops the kept lines, as when the leader turns chat off. */
  drop: () => void;
  /** Drops the kept lines of one player, as when the leader bans them. */
  dropOf: (player: string) => void;
}

export function createChatMemory(): ChatMemory {
  let lines: { readonly player: string; readonly line: ChatLineMessage }[] = [];
  let number = 0;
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
      lines = [...lines, { player, line }].slice(-ROOM.CHAT_HISTORY);
      return line;
    },
    history: () => lines.map((one) => one.line),
    drop: () => {
      lines = [];
    },
    dropOf: (player) => {
      lines = lines.filter((one) => one.player !== player);
    },
  };
}
