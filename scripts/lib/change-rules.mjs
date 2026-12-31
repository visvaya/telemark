// Which parts of CI a change needs, decided from the files it changes. scripts/classify-changes.mjs reads the
// change from git and hands it here; .github/workflows/ci.yml runs the parts these rules ask for.

// Files that reach the browser or the tests of it, the server of the room tests among them.
const BROWSER_RELEVANT =
  /^(src\/|e2e\/|public\/|deploy\/|scripts\/|\.github\/workflows\/|\.github\/actions\/|index\.html$|package\.json$|pnpm-lock\.yaml$|pnpm-workspace\.yaml$|tsconfig\.json$|vite\.config\.ts$|vite\.server\.config\.ts$|playwright\.config\.ts$|lighthouserc\.yml$)/;
// Unit tests and their support files, which the browser never gets.
const BROWSER_IRRELEVANT = /(\.test\.ts$|\.snap$|^src\/sim\/test-support\/|^src\/original\/test-support\/)/;
// The deployment tool, its configuration and the way it is run, and what makes the server that it publishes.
const DEPLOY_TOOL =
  /^(deploy\/|src\/(server|challenge|multiplayer|sim|hills|game|storage|render|text)\/|pnpm-lock\.yaml$|vite\.server\.config\.ts$|scripts\/(check-(challenge|room)-server|lib\/check-server)\.mjs$|\.github\/workflows\/|\.github\/actions\/|scripts\/run-wrangler\.mjs$)/;
// What the verdicts of the own hills depend on: the hills, the simulation, the game and the way the check runs.
const HILL_RELEVANT = /^(src\/hills\/|src\/sim\/|src\/game\/|\.github\/workflows\/|package\.json$|vite\.config\.ts$)/;

/**
 * Whether a unified diff of package.json changes nothing but the version line. A pull request that changes the
 * game raises the version, which alone does not touch the hills. A diff without changed lines (a mode change)
 * is not version-only, so the check runs.
 */
export const onlyVersionChanged = (packageJsonDiff) => {
  const changedLines = packageJsonDiff.split("\n").filter((line) => /^[-+] /.test(line));
  return changedLines.length > 0 && changedLines.every((line) => /^[-+] {2}"version": /.test(line));
};

/**
 * The parts of CI a change needs. `changed` is the list of changed files, or null when git could not list them;
 * then every part that depends on it runs. Only a pull request narrows the browser tests (the default branch
 * always runs them) and tries the deployment tool; a push narrows the hill stability check as well.
 * @param {{ event: string, changed: string[] | null, versionOnlyInPackageJson: boolean }} change
 */
export const classifyChanges = ({ event, changed, versionOnlyInPackageJson }) => {
  const isPullRequest = event === "pull_request";
  const narrowsHills = isPullRequest || event === "push";
  if (changed === null) {
    return {
      browserTests: true,
      deployTool: isPullRequest,
      hillStability: true,
      warnings: narrowsHills ? ["The changed files could not be listed; every check that depends on them runs."] : [],
    };
  }
  const hillFiles = versionOnlyInPackageJson ? changed.filter((path) => path !== "package.json") : changed;
  return {
    browserTests:
      !isPullRequest || changed.some((path) => BROWSER_RELEVANT.test(path) && !BROWSER_IRRELEVANT.test(path)),
    deployTool: isPullRequest && changed.some((path) => DEPLOY_TOOL.test(path)),
    hillStability: !narrowsHills || hillFiles.some((path) => HILL_RELEVANT.test(path)),
    warnings: [],
  };
};
