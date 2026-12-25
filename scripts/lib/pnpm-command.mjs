/**
 * The command that runs pnpm through the entry it names in npm_execpath: a JavaScript file, which Node runs, or
 * pnpm's own native executable (what Corepack installs since pnpm 12), which runs by itself.
 */
export function pnpmCommand(entry, args) {
  return /[.][cm]?js$/.test(entry) ? [process.execPath, [entry, ...args]] : [entry, args];
}
