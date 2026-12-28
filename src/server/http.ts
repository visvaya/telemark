import { CHALLENGE_ERRORS, isPlayerKey, type ChallengeError } from "../challenge/protocol";

/** Headers of every answer of the server: never cached, no other site reading it. */
export const HEADERS = {
  "Cache-Control": "no-store",
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
  "Cross-Origin-Resource-Policy": "same-origin",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
};

export const answer = (body: unknown): Response => Response.json(body, { headers: HEADERS });

export const refusal = (error: ChallengeError): Response =>
  Response.json({ error }, { status: CHALLENGE_ERRORS[error], headers: HEADERS });

/** What requests are counted under: an IPv4 address, or the first `groups` groups of an IPv6 one. */
export function networkOf(address: string, groups = 4): string {
  if (!address.includes(":")) return address;
  const [head = [], tail] = address.split("::").map((part) => part.split(":").filter((group) => group !== ""));
  if (tail === undefined) return address.split(":").slice(0, groups).join(":");
  const zeros = Array.from({ length: 8 - head.length - tail.length }, () => "0");
  return [...head, ...zeros, ...tail].slice(0, groups).join(":");
}

/** What the allowance counts an address under: a /48 of IPv6, because one customer often has many /64s. */
export const allowanceNetworkOf = (address: string): string => networkOf(address, 3);

/** The SHA-256 hash of a player's key, as hex: the server keeps and logs this, never the key. */
export async function hashPlayerKey(key: string): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Who asks: the key hashed, so that what the server keeps cannot be used to jump as the player. */
export async function playerOf(request: Request): Promise<string | null> {
  const key = /^Bearer (.+)$/.exec(request.headers.get("Authorization") ?? "")?.[1];
  if (!isPlayerKey(key)) return null;
  return hashPlayerKey(key);
}

export type BoundedText = { ok: true; text: string } | { ok: false; error: "tooLarge" };

/** The text of a request body, read no further than `maxBytes` however it is sent. */
export function boundedText(request: Request, maxBytes: number): Promise<BoundedText> {
  if (request.body === null) return Promise.resolve({ ok: true, text: "" });
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let text = "";
  let sizeBytes = 0;
  const next = (): Promise<BoundedText> =>
    reader.read().then(({ done, value }) => {
      if (done) return { ok: true, text: text + decoder.decode() };
      sizeBytes += value.byteLength;
      if (sizeBytes > maxBytes) return { ok: false, error: "tooLarge" };
      text += decoder.decode(value, { stream: true });
      return next();
    });
  return next();
}

export type JsonBody = { ok: true; value: unknown } | { ok: false; error: "badRequest" | "tooLarge" };

/** The JSON body of a request declared as JSON, read no further than `maxBytes`. */
export async function jsonBody(request: Request, maxBytes: number): Promise<JsonBody> {
  if (request.headers.get("Content-Type") !== "application/json" || request.body === null) {
    return { ok: false, error: "badRequest" };
  }
  const read = await boundedText(request, maxBytes);
  if (!read.ok) return { ok: false, error: "tooLarge" };
  try {
    return { ok: true, value: JSON.parse(read.text) as unknown };
  } catch {
    return { ok: false, error: "badRequest" };
  }
}
