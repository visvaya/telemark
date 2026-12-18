// Rules of the git hooks and of the pull request title check, as pure functions: each returns the problems it
// finds, an empty list when the input passes.

/**
 * A Conventional Commits header, the rule of the title check in CI; a pull request title becomes the squash
 * commit, so it follows the same form.
 */
const HEADER = /^(feat|fix|docs|style|refactor|perf|test|build|ci|chore|revert)(\([a-z0-9.-]+\))?!?: \S.{0,71}$/u;

/** Writes its own titles, which a grouped update makes longer than 72 characters, so only their form is checked. */
const DEPENDENCY_BOT = "dependabot[bot]";
const BOT_HEADER = new RegExp(HEADER.source.replace("{0,71}", "*"), "u");

/** Subjects that git itself writes (a merge, a revert, an autosquash commit); let through, as commitlint does. */
const GIT_SUBJECT = /^(Merge |Revert "|fixup! |squash! |amend! )/u;

/**
 * Attribution lines are rejected for everyone: the commit author is the only credit a commit carries. A
 * "Generated with/by" line counts only with a link after it, the form tools add; prose about a generated file passes.
 */
const ATTRIBUTION = /^(co-authored-by:|\W*generated (with|by) \[)/imu;

/** Code point ranges of the characters no tracked text holds: the em dash and emoji (the character scan too). */
export const FORBIDDEN_CHARACTER_RANGES = [
  [0x2014, 0x2014],
  [0x1f300, 0x1faff],
  [0x2600, 0x27bf],
];

const TITLE_FORM = "'type(scope): subject', the subject up to 72 characters";

/** True when the text holds an em dash or an emoji. */
export const hasForbiddenCharacter = (text) =>
  [...text].some((character) => {
    const code = character.codePointAt(0) ?? 0;
    return FORBIDDEN_CHARACTER_RANGES.some(([low, high]) => code >= low && code <= high);
  });

/** Checks the title of `author`'s pull request, which becomes the squash commit on the default branch. */
export const checkTitle = (title, author = "") =>
  (author === DEPENDENCY_BOT ? BOT_HEADER : HEADER).test(title) ? [] : [`The title must look like ${TITLE_FORM}.`];

/**
 * The message as git stores it after an editor: comment lines and everything below the scissors line of
 * `git commit --verbose` removed. A message given with `-m` keeps its comment lines in git; the title check in CI
 * still sees the squash commit.
 * @param {string} raw
 * @param {string} commentChar
 */
const storedMessage = (raw, commentChar) => {
  const cut = raw.indexOf(`${commentChar} ------------------------ >8 ------------------------`);
  return (cut === -1 ? raw : raw.slice(0, cut))
    .split(/\r?\n/u)
    .filter((line) => !line.startsWith(commentChar))
    .join("\n")
    .trim();
};

/** Checks a commit message as the commit-msg hook receives it; `commentChar` is git's `core.commentChar`. */
export const checkMessage = (raw, commentChar = "#") => {
  const message = storedMessage(raw, commentChar);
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
