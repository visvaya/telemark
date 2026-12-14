// Pure rules that tie the two bundles' browser lists (bundle-choice.mjs) to browser data: the version each engine
// first shipped a built-in (@mdn/browser-compat-data) and Browserslist's "baseline widely available". The
// consistency test and the quarterly level check use them; the data comes in as parameters.
import { MODERN_YEAR } from "./bundle-choice.mjs";

// Browserslist engine -> key in @mdn/browser-compat-data.
const BCD_ENGINE = {
  chrome: "chrome",
  edge: "edge",
  firefox: "firefox",
  safari: "safari",
  ios_saf: "safari_ios",
};

// The built-ins that finished the TC39 process for the year after MODERN_YEAR ("Expected Publication Year" in
// https://github.com/tc39/proposals/blob/main/finished-proposals.md), as paths from the global object: the next
// level for the modern bundle.
export const NEXT_YEAR = {
  YEAR: MODERN_YEAR + 1,
  BUILT_INS: [
    "Error.isError",
    "Math.sumPrecise",
    "Uint8Array.fromBase64",
    "Map.prototype.getOrInsert",
    "Iterator.concat",
    "JSON.rawJSON",
    "Array.fromAsync",
  ],
};

/** The lowest version per engine in Browserslist queries such as "chrome >= 136". */
export const minimumVersions = (queries) =>
  Object.fromEntries(
    queries.map((query) => {
      const [, engine, version] = /^(\w+) >= ([0-9.]+)$/.exec(query) ?? [];
      return [engine, Number(version)];
    }),
  );

/**
 * "Iterator.prototype.map" is "Iterator.map" in the data. A language built-in is under javascript.builtins, an
 * interface of the platform (MathMLElement) under api.
 */
export const bcdNode = (bcd, builtIn) => {
  const parts = builtIn.split(".").filter((part) => part !== "prototype");
  const find = (root) => parts.reduce((node, part) => node?.[part], root);
  return find(bcd.javascript.builtins) ?? find(bcd.api);
};

/**
 * The first released version of an engine that has the built-in without a flag, prefix, partial support or later
 * removal; Infinity when there is none (also for a version that is still a beta or a preview).
 */
export const addedVersion = (bcd, builtIn, engine) => {
  const key = BCD_ENGINE[engine];
  // The data's own name for a feature's record; its shape is not typed here.
  // oxlint-disable-next-line no-underscore-dangle
  const support = bcdNode(bcd, builtIn)?.__compat?.support?.[key];
  const released = (version) => ["current", "esr", "retired"].includes(bcd.browsers[key].releases[version]?.status);
  /** @type {{ version_added?: unknown, version_removed?: unknown, flags?: unknown, prefix?: unknown, alternative_name?: unknown, partial_implementation?: unknown }[]} */
  const entries = [support].flat().filter((entry) => entry !== undefined);
  const versions = entries
    .filter(
      (entry) =>
        entry.version_removed === undefined &&
        entry.flags === undefined &&
        entry.prefix === undefined &&
        entry.alternative_name === undefined &&
        entry.partial_implementation !== true,
    )
    .map((entry) => entry.version_added)
    .filter((version) => typeof version === "string" && released(version.replace("≤", "")))
    .map((version) => Number(String(version).replace("≤", "")));
  return versions.length === 0 ? Infinity : Math.min(...versions);
};

/** The lowest version per engine that has every built-in. */
export const levelFor = (bcd, builtIns, engines) =>
  Object.fromEntries(
    engines.map((engine) => [engine, Math.max(...builtIns.map((builtIn) => addedVersion(bcd, builtIn, engine)))]),
  );

const describe = (level) =>
  Object.entries(level)
    .map(([engine, version]) => `${engine} ${version}`)
    .join(", ");

/** Whether the modern bundle can move up to the next ECMAScript year, as a freshness result. */
export const modernLevelResult = ({ bcd, targets, builtIns = NEXT_YEAR.BUILT_INS, year = NEXT_YEAR.YEAR }) => {
  const level = levelFor(bcd, builtIns, Object.keys(minimumVersions(targets)));
  const missing = Object.entries(level)
    .filter(([, version]) => version === Infinity)
    .map(([engine]) => engine);
  return missing.length === 0
    ? {
        status: "outdated",
        text:
          `ES${year} built-ins are in every engine (${describe(level)}); the modern bundle can move up: ` +
          "replace MODERN_YEAR, MODERN_BUILT_INS and BUNDLE_TARGETS.MODERN in scripts/lib/bundle-choice.mjs, index.html and the service worker's list, then NEXT_YEAR.BUILT_INS in scripts/lib/bundle-levels.mjs",
      }
    : { status: "ok", text: `ES${year} built-ins are not yet in ${missing.join(", ")}` };
};

/**
 * Whether Browserslist's "baseline widely available" (a list such as "chrome 120") starts above the compatibility
 * bundle's floor for every engine. Only a note, never a failure: the floor stays low on purpose so that older
 * browsers can still play, and raising it would turn them away.
 */
export const compatFloorResult = ({ targets, baseline }) => {
  const floors = minimumVersions(targets);
  const widely = Object.fromEntries(
    Object.keys(floors).map((engine) => [
      engine,
      Math.min(
        ...baseline
          .filter((entry) => entry.startsWith(`${engine} `))
          .map((entry) => Number(entry.slice(engine.length + 1).split("-")[0])),
      ),
    ]),
  );
  return Object.keys(floors).every((engine) => widely[engine] > floors[engine])
    ? {
        status: "note",
        text: `baseline widely available starts at ${describe(widely)}, above ${describe(floors)}; raising BUNDLE_TARGETS.COMPAT would turn the older browsers away`,
      }
    : { status: "ok", text: `compatibility floor ${describe(floors)}, baseline widely available ${describe(widely)}` };
};

// The compatibility bundle gets the built-ins of MODERN_YEAR from core-js, so the type declarations of the source
// may reach that year (lib ES2025 also declares Atomics.waitAsync, which Firefox has only from 145, above the
// modern bundle's Firefox 134: use it only behind a feature test).
/** Whether the language level of tsconfig.json (compilerOptions: target and the ES entry of lib) is below the bundles' year. */
export const tsconfigLevelResult = ({ compilerOptions, year = MODERN_YEAR }) => {
  const levels = [compilerOptions.target, ...(compilerOptions.lib ?? [])]
    .map((name) => /^ES([0-9]{4})$/i.exec(name ?? "")?.[1])
    .filter((level) => level !== undefined)
    .map(Number);
  const current = Math.min(...levels);
  return current < year
    ? {
        status: "outdated",
        text: `tsconfig lib ES${current} can move up to ES${year}: raise target and lib in tsconfig.json`,
      }
    : { status: "ok", text: `tsconfig lib is ES${current}` };
};
