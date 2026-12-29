import type { Send } from "../challenge/challenge-client";

/** A request sender whose every answer has this body and status. */
export const answering =
  (body: string, status = 200): Send =>
  async () =>
    Promise.resolve(new Response(body, { status }));

/** A request sender with no network at all. */
export const failing: Send = async () => Promise.reject(new TypeError("no network"));

/** A request sender that never answers; only giving up ends the request. */
export const silent: Send = async (_url, init) =>
  new Promise((_resolve, reject) => {
    init.signal?.addEventListener("abort", () => reject(new Error("aborted")));
  });
