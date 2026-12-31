import type { Send } from "../challenge/challenge-client";

/** The browser's fetch, which the daily challenge and the rooms send their requests through. */
export const send: Send = async (url, init) => fetch(url, init);
