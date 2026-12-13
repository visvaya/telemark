// Rules of the git hooks and of the pull request title check, as pure functions: each returns the problems it
// finds, an empty list when the input passes.

/** A Conventional Commits header, the same rule as the title check in CI; a pull request title becomes the squash commit, so it follows the same form. */
const HEADER = /^(feat|fix|docs|style|refactor|perf|test|build|ci|chore|revert)(\([a-z0-9.-]+\))?!?: \S.{0,71}$/u;

/** Subjects that git itself writes (a merge, a revert, an autosquash commit); let through, as commitlint does. */
const GIT_SUBJECT = /^(Merge |Revert "|fixup! |squash! |amend! )/u;

/** Attribution lines are rejected for everyone: the commit author is the only credit a commit carries. */
const ATTRIBUTION = /^(co-authored-by:|generated (with|by) )/imu;

/** The line below which `git commit --verbose` puts the diff; git drops it and everything after it. */
const SCISSORS = "# ------------------------ >8 ------------------------";

const EM_DASH = 0x2014;
const EMOJI_RANGES = [
  [0x1f300, 0x1faff],
  [0x2600, 0x27bf],
];

const TITLE_FORM = "'type(scope): subject', the subject up to 72 characters";

/** True when the text holds an em dash or an emoji, the characters the character scan rejects. */
export const hasForbiddenCharacter = (text) =>
  [...text].some((character) => {
    const code = character.codePointAt(0) ?? 0;
    return code === EM_DASH || EMOJI_RANGES.some(([low, high]) => code >= low && code <= high);
  });

/** Checks a pull request title, which becomes the squash commit on the default branch. */
export const checkTitle = (title) => (HEADER.test(title) ? [] : [`The title must look like ${TITLE_FORM}.`]);

/**
 * The message as git stores it: comment lines and everything below the scissors line removed.
 * @param {string} raw
 */
const storedMessage = (raw) => {
  const cut = raw.indexOf(SCISSORS);
  return (cut === -1 ? raw : raw.slice(0, cut))
    .split(/\r?\n/u)
    .filter((line) => !line.startsWith("#"))
    .join("\n")
    .trim();
};

/** Checks a commit message as the commit-msg hook receives it. */
export const checkMessage = (raw) => {
  const message = storedMessage(raw);
  if (message === "") return [];
  const subject = message.split("\n", 1)[0] ?? "";
  const problems = [];
  if (!GIT_SUBJECT.test(subject) && !HEADER.test(subject))
    problems.push(`The first line must look like ${TITLE_FORM}.`);
  if (ATTRIBUTION.test(message)) problems.push("Remove the Co-authored-by and Generated with/by lines.");
  if (hasForbiddenCharacter(message))
    problems.push("Use an en dash or a middle dot instead of an em dash, and no emoji.");
  return problems;
};

/** The e-mail address in an identity as `git var GIT_AUTHOR_IDENT` prints it: `Name <email> time zone`. */
export const identityEmail = (ident) => /<([^>]*)>/u.exec(ident)?.[1] ?? "";

/**
 * Checks the author and committer addresses against the one address a checkout allows
 * (`git config hooks.ownerEmail <address>`); a checkout without it, a contributor's clone among them, skips it.
 */
export const checkIdentity = ({ allowed, author, committer }) =>
  allowed !== ""
    ? [
        ["author", author],
        ["committer", committer],
      ]
        .filter(([, email]) => email !== allowed)
        .map(
          ([role, email]) =>
            `The ${role} is ${email === "" ? "not set" : email}; this checkout commits only as ${allowed}.`,
        )
    : [];
