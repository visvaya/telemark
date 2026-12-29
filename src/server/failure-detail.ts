/** Builds the log fields of a failed event; with `placesOnly`, only its name and stack places, never its content. */
export function failureDetail(error: unknown, placesOnly = false): unknown[] {
  if (!placesOnly) return [error];
  return [
    "multiplayer room: handling failed",
    error instanceof Error ? error.name : typeof error,
    error instanceof Error ? placesOf(error) : "",
  ];
}

/** The stack after the message, which may hold lines that look like places; nothing when the message is not found. */
function placesOf(error: Error): string {
  const stack = error.stack ?? "";
  const messageAt = stack.indexOf(error.message);
  if (messageAt < 0) return "";
  return stack
    .slice(messageAt + error.message.length)
    .split("\n")
    .filter((line) => line.trimStart().startsWith("at "))
    .join("\n");
}
