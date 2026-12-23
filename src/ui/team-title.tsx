import type { TeamSettings } from "../game/team-competition";
import { teamCountry, teamName } from "./competition-names";
import { FlagIcon } from "./flag-icon";

/** A team's flag and name; the flag is for the eye alone, as the name says the country. */
export function TeamTitle({ slot, teams }: { slot: number; teams?: TeamSettings["teams"] }) {
  const country = teamCountry(slot);
  return (
    <>
      {country !== null && (
        <span aria-hidden="true">
          <FlagIcon country={country} />{" "}
        </span>
      )}
      {teamName(slot, teams)}
    </>
  );
}
