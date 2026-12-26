/**
 * Words a name in the public table may not have: vulgar and hateful ones of the game's languages. The list is short on
 * purpose and leaves out words that are also real names or harmless in another language, because a refused real name is
 * worse than a missed insult. They are written as `foldName` (name-check.ts) gives them, so without diacritics.
 */

const listed = (words: string): readonly string[] => words.split(", ");

/** Refused wherever they stand, also inside a longer word. A space also stands for none. */
export const BLOCKED_PARTS: readonly string[] = [
  // English, and names of hate known everywhere
  ...listed("fuck, nigger, nigga, faggot, bitch, whore, hitler, sieg heil"),
  // Polish
  ...listed("kurw, chuj, pierdol, pierdal, spierd, pizd, dziwk"),
  ...listed("zajeb, pojeb, wyjeb, rozjeb, dojeb, odjeb"),
  // Czech, Slovak and Slovenian
  ...listed("zmrd, skurv, kurvysyn, buzerant"),
  // German
  ...listed("fotze, hurensohn, arschloch, wichser, schwuchtel, missgeburt"),
  // French
  ...listed("encul, connard, connasse, salope"),
  // Finnish and Norwegian
  ...listed("neekeri, kusipaa, runkkari, drittsekk"),
  // Japanese
  ...listed("ちんこ, チンコ, ちんぽ, チンポ, 死ね, くたばれ"),
];

/** Refused only as whole words, as they are part of harmless ones or of names. */
export const BLOCKED_WORDS: ReadonlySet<string> = new Set([
  // English
  ...listed("cunt, cunts, wank, wanker, paki, nazi, nazis, penis, porn, porno, rapist"),
  // Polish
  ...listed("huj, huja, huje, cwel, cwele, ciota, cioty, cipa, cipy, fiut, fiuty, kutas, kutasy"),
  ...listed("jebac, jebany, jebana, jebane, jebani, jebie, jebal, pedal, pedaly, ruchac"),
  // Czech, Slovak and Slovenian
  ...listed("kurva, kurvy, kurvo, kurba, kokot, kokoti, curak, curaci, jebat, jebem, jebi, jebote"),
  ...listed("mrdat, mrdka, picus, hovno, kurac, peder"),
  // German
  ...listed("kanake, neger, nutte, fick, ficken, schlampe"),
  // French
  ...listed("pute, putain, negre, pede"),
  // Finnish and Norwegian
  ...listed("vittu, vitun, huora, kyrpa, mulkku, fitte, hore, kuk, pikk"),
  // Japanese
  ...listed("まんこ, マンコ"),
]);
