import { hyphenateName } from "../name-hyphens";
import { SOFT_HYPHEN } from "../typeset";

/**
 * A name as the rooms show it, with places where its words may be divided. The server also lets in a name that is
 * one long number, which gets such places too: a narrow column then shows it on two lines with a hyphen.
 */
export function roomName(name: string): string {
  return hyphenateName(name).replaceAll(/\p{N}{9,}/gu, (digits) =>
    digits.replaceAll(/\p{N}{3}(?=\p{N})/gu, `$&${SOFT_HYPHEN}`),
  );
}
