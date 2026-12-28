/** Builds the log fields of a failed event; with `placesOnly`, only its name and stack places, never its content. */
export function failureDetail(error: unknown, placesOnly = false): unknown[] {
  if (!placesOnly) return [error];
  return [
    "multiplayer room: handling failed",
    error instanceof Error ? error.name : typeof error,
    error instanceof Error
      ? (error.stack ?? "")
          .split("\n")
          .filter((line) => line.trimStart().startsWith("at "))
          .join("\n")
      : "",
  ];
}
