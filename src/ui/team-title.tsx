import type { TeamSettings } from "../game/team-competition";
import { teamCountry, teamName } from "./competition-names";
import { FlagIcon } from "./flag-icon";

/**
 * A team's flag and name. Under its default name the flag is for the eye alone, as the name says the country; a
 * renamed team's flag is the only thing that says it.
 */
export function TeamTitle({
  slot,
  teams,
  withFlag = true,
}: {
  slot: number;
  teams?: TeamSettings["teams"];
  /** Whether the flag stands before the name; a screen with the name only leaves it out. */
  withFlag?: boolean;
}) {
  const country = teamCountry(slot, teams);
  return (
    <>
      {withFlag && country !== null && (
        <span aria-hidden={teams?.[slot]?.name === undefined ? true : undefined}>
          <FlagIcon country={country} />{" "}
        </span>
      )}
      {teamName(slot, teams)}
    </>
  );
}
