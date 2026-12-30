/**
 * A sign of the game's pixels, each row a string of `#` and `.`, drawn as one path of unit squares. The colour is
 * the text colour of the place it stands in, so a sign follows the role of the text beside it.
 */
export function PixelIcon({
  rows,
  width,
  height,
  className,
}: {
  rows: readonly string[];
  width: number;
  height: number;
  className?: string | undefined;
}) {
  const columns = rows[0]?.length ?? 1;
  const path = rows
    .flatMap((row, y) => Array.from(row).flatMap((cell, x) => (cell === "#" ? [`M${x} ${y}h1v1h-1z`] : [])))
    .join("");
  return (
    <svg
      className={className}
      viewBox={`0 0 ${columns} ${rows.length}`}
      width={width}
      height={height}
      shapeRendering="crispEdges"
      aria-hidden="true"
      focusable="false"
    >
      <path d={path} fill="currentColor" />
    </svg>
  );
}

/** Looking for a new release: a circle of pixels with a head turning clockwise. */
export const REFRESH_ROWS = [
  "....####...#",
  "..##....##.#",
  ".#........##",
  ".#......####",
  "#...........#",
  "#...........#",
  "#..........#",
  "#..........#",
  ".#........#.",
  ".#........#.",
  "..##....##..",
  "....####....",
] as const;

/** The globe beside the language code. */
export const GLOBE_ROWS = [
  "......######......",
  "....##.#..#.##....",
  "...#...#..#...#...",
  "..#...#....#...#..",
  ".#....#....#....#.",
  ".#....#....#....#.",
  "#................#",
  "#................#",
  "##################",
  "#................#",
  "#................#",
  "#................#",
  ".#....#....#....#.",
  ".#....#....#....#.",
  "..#...#....#...#..",
  "...#...#..#...#...",
  "....##.#..#.##....",
  "......######......",
] as const;

/** The game is the newest release. */
export const CHECK_ROWS = [
  "........#",
  ".......##",
  "......##.",
  "#....##..",
  "##..##...",
  ".####....",
  "..##.....",
] as const;

/** Closing a dialog. */
export const CLOSE_ROWS = ["#.....#", "##...##", ".##.##.", "..###..", ".##.##.", "##...##", "#.....#"] as const;
