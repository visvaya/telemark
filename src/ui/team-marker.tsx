/** The arrow that marks the chosen team in a table and the chosen part of the outfit. */
export function TeamMarker() {
  return (
    <svg
      className="contest-team-marker"
      aria-hidden="true"
      width="14"
      height="8"
      viewBox="0 0 7 4"
      shapeRendering="crispEdges"
    >
      <path fill="currentColor" d="M0 0h7v1H0zM1 1h5v1H1zM2 2h3v1H2zM3 3h1v1H3z" />
    </svg>
  );
}
