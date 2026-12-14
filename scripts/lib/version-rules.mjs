// The version of the game, as pure functions. One number, `version` in package.json, says which game this is:
// the build writes it into the game and into release.json, and publishing tags the commit with it. A pull
// request that changes the game moves the number by the step its title names (Conventional Commits): a new
// feature the middle number, anything else the last one, a breaking change the first one (the middle one
// before 1.0). A pull request that leaves the game as it was leaves the number alone; whether it does is decided by
// building the base and the head (scripts/lib/game-builds.mjs).

const VERSION_PATTERN = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const TITLE_PATTERN = /^([a-z]+)(\([a-z0-9.-]+\))?(!)?: /;
const VERSION_FIELD = /"version": "[^"]*"/;

// The text of a package.json with another version; a file without the field in that form is an error, never a
// silent no-op.
export function withVersion(packageText, version) {
  if (!VERSION_FIELD.test(packageText)) throw new Error('package.json has no "version": "<x>" line');
  return packageText.replace(VERSION_FIELD, `"version": "${version}"`);
}

export function parseVersion(text) {
  const match = VERSION_PATTERN.exec(text);
  if (match === null) throw new Error(`not a version: "${text}"`);
  return { major: Number(match[1]), minor: Number(match[2]), patch: Number(match[3]) };
}

export function compareVersions(a, b) {
  const x = parseVersion(a);
  const y = parseVersion(b);
  for (const part of ["major", "minor", "patch"]) {
    if (x[part] !== y[part]) return x[part] > y[part] ? 1 : -1;
  }
  return 0;
}

// "major", "minor" or "patch", from a title such as "feat(ui): show the version".
export function bumpOfTitle(title) {
  const match = TITLE_PATTERN.exec(title);
  if (match === null) throw new Error(`the title does not follow Conventional Commits: "${title}"`);
  if (match[3] === "!") return "major";
  return match[1] === "feat" ? "minor" : "patch";
}

// Before 1.0 the first number stays at 0: a breaking change moves the middle one.
export function nextVersion(version, bump) {
  const { major, minor, patch } = parseVersion(version);
  if (bump === "major" && major > 0) return `${major + 1}.0.0`;
  if (bump === "major" || bump === "minor") return `${major}.${minor + 1}.0`;
  return `${major}.${minor}.${patch + 1}`;
}

// What is wrong with the version of a pull request, as messages; none when it is right.
export function findVersionProblems({ title, changesGame, basePackage, headPackage }) {
  const base = basePackage.version;
  const head = headPackage.version;
  try {
    parseVersion(head);
  } catch {
    return [`package.json: not a version: "${head}"`];
  }
  if (changesGame !== true) {
    return head === base
      ? []
      : [`the pull request does not change the game, so package.json must keep ${base}, not ${head}`];
  }
  const expected = nextVersion(base, bumpOfTitle(title));
  if (head === expected) return [];
  const type = TITLE_PATTERN.exec(title)?.[1] ?? "change";
  return [
    `the pull request changes the game, so package.json must say ${expected} (${type} after ${base}), not ${head}: run \`pnpm version:bump\``,
  ];
}

// Whether a package may be published over the deployed one. A changed game under a number that is not above
// the deployed one would show players an old number for a new game. Nothing deployed with a number (a release
// from before the versions) puts no limit.
export function findPublishProblems({ localVersion, servedVersion, sameContent }) {
  if (sameContent === true || servedVersion === undefined) return [];
  if (compareVersions(localVersion, servedVersion) > 0) return [];
  return [
    `the game changed but its version ${localVersion} is not above the deployed ${servedVersion}; nothing is published`,
  ];
}
