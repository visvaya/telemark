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
  ...listed("zjeb, zajeb, pojeb, wyjeb, rozjeb, dojeb, odjeb"),
  // Czech, Slovak and Slovenian
  ...listed("zmrd, skurv, kurvysyn, buzerant"),
  // German
  ...listed("fotze, hurensohn, arschloch, wichser, schwuchtel, missgeburt"),
  // French
  ...listed("connard, connasse"),
  // Finnish and Norwegian
  ...listed("neekeri, kusipaa, runkkari, drittsekk"),
];

/** Refused only as whole words, as they are part of harmless ones or of names. */
export const BLOCKED_WORDS: ReadonlySet<string> = new Set([
  // English
  ...listed("cunt, cunts, shit, asshole, wank, wanker, paki, nazi, nazis, penis, porn, porno, rapist"),
  // Polish
  ...listed("huj, huja, huje, cwel, cwele, ciota, cioty, cipa, cipy, fiut, fiuty, kutas, kutasy"),
  ...listed("jebac, jebany, jebana, jebane, jebani, jebaniec, jebie, jebal, pedal, pedaly, ruchac"),
  // Czech, Slovak and Slovenian
  ...listed("kurva, kurvy, kurvo, kurba, jebat, jebem, jebi, jebote"),
  ...listed("mrdat, mrdka, hovno, kurac"),
  // German
  ...listed("kanake, neger, nutte, hure, ficken, scheisse, schlampe"),
  // French
  ...listed("pute, putes, putain, merde, salope, salopes, encule, encules, enculer"),
  // Finnish and Norwegian
  ...listed("vittu, vitun, huora, kyrpa, mulkku, fitte, pikk"),
]);

/** Real names that hold a blocked part. */
export const ALLOWED_NAMES: ReadonlySet<string> = new Set(["chujo"]);
