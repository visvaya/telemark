#!/usr/bin/env node
// Gate canaries: plants one known violation per gate in the checkout, runs that gate's own command as CI runs
// it, and requires the gate to fail and to name the planted file. A gate that has never failed proves nothing:
// it passes just as well when a config change, a scope cut or a loose threshold has left it checking nothing.
// When a canary passes, the gate is blind: fix the gate, never the canary.
//
// Usage: pnpm gate:canaries  (needs a clean working tree; Python canaries need uv on the PATH)
//
// Every planted file is removed and every changed file restored before the next canary runs, and the script
// ends by checking that the tree is clean again. It refuses to start on a dirty tree, so it cannot lose work.
//
// Gates without a canary: the secret scan (gitleaks) runs from the composite action in .github/actions/gitleaks,
// which installs its own pinned binary, so no command here runs it as CI does; the browser tests and the
// golden tests check behaviour, not a rule, and fail on their own when the game changes.
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { parseArgs } from "node:util";

const USAGE = "Usage: pnpm gate:canaries";
const MARK = "gate_canary";
const EM_DASH = String.fromCodePoint(0x2014);
const DUPLICATED_TS = Array.from({ length: 16 }, (_, index) => `  total += values[${index}] * ${index + 3} - offset;`);
const DUPLICATED_PY = Array.from({ length: 14 }, (_, index) => `    total += values[${index}] * ${index + 3} - offset`);

/**
 * The command of a package script, run by the pnpm that runs this script: its entry is a JavaScript file for
 * Node, or a native executable (pnpm's own binary, as Corepack installs it on Windows).
 */
const pnpm = (...args) => {
  const entry = process.env.npm_execpath ?? "";
  return /[.][cm]?js$/.test(entry) ? [process.execPath, [entry, ...args]] : [entry, args];
};
const uv = (...args) => ["uv", ["run", "--locked", ...args]];

const tsBlock = (name) =>
  [
    `export const ${name} = (values: number[], offset: number): number => {`,
    "  let total = 0;",
    ...DUPLICATED_TS,
    "  return total;",
    "};",
    "",
  ].join("\n");
const pyBlock = (name) =>
  [
    `def ${name}(values: list[int], offset: int) -> int:`,
    "    total = 0",
    ...DUPLICATED_PY,
    "    return total",
    "",
  ].join("\n");

/**
 * Each canary: the files it writes (new files, or tracked files it appends to), whether they must be staged
 * (gates that read files through git), the gate's command, and the texts its output must hold.
 */
const CANARIES = [
  {
    name: "typecheck",
    files: { [`src/${MARK}.ts`]: 'export const gateCanary: number = "x";\n' },
    command: pnpm("typecheck"),
    expect: [`${MARK}.ts`],
  },
  {
    name: "lint, type-aware rules",
    files: {
      [`src/${MARK}.ts`]:
        "const load = async (): Promise<number> => 1;\nexport const gateCanary = (value: any): void => {\n  load();\n  console.info(value);\n};\n",
    },
    command: pnpm("lint"),
    expect: [`${MARK}.ts`, "no-floating-promises", "no-explicit-any"],
  },
  {
    name: "lint, simulation boundaries",
    files: {
      [`src/sim/${MARK}.ts`]:
        'import { useState } from "react";\nexport const gateCanary = (): number => Date.now() + Math.random() + Number(useState);\n',
    },
    command: pnpm("lint"),
    expect: [`${MARK}.ts`, "no-restricted-globals", "no-restricted-properties", "no-restricted-imports"],
  },
  ...["scripts", "e2e"].map((dir) => ({
    name: `lint in ${dir}/`,
    files: {
      [`${dir}/${MARK}.${dir === "scripts" ? "mjs" : "ts"}`]: "export const gateCanary = () => {\n  debugger;\n};\n",
    },
    command: pnpm("lint"),
    expect: [MARK, "no-debugger"],
  })),
  ...["src", "scripts", "e2e"].map((dir) => ({
    name: `comment language in ${dir}/`,
    files: {
      [`${dir}/${MARK}.${dir === "scripts" ? "mjs" : "ts"}`]:
        "// To jest komentarz, ktory nie powinien przejsc.\nexport const gateCanary = 1;\n",
    },
    stage: true,
    command: pnpm("lint:comment-language"),
    expect: [MARK],
  })),
  {
    name: "Markdown lint",
    files: { [`docs/${MARK}.md`]: ["# Gate canary", "", "See https://example.com for details.", ""].join("\n") },
    command: pnpm("lint:markdown"),
    expect: [`${MARK}.md`, "MD034"],
  },
  {
    name: "unused files",
    files: { [`src/game/${MARK}.ts`]: "export const gateCanary = (): number => 1;\n" },
    command: pnpm("check:unused"),
    expect: [`${MARK}.ts`],
  },
  {
    // Used by a test only: the default run counts the test as a user, the production run must not.
    name: "unused production code",
    files: {
      [`src/game/${MARK}.ts`]: "export const gateCanary = (): number => 1;\n",
      [`src/game/${MARK}.test.ts`]: [
        'import { expect, it } from "vitest";',
        `import { gateCanary } from "./${MARK}";`,
        "",
        'it("counts", () => expect(gateCanary()).toBe(1));',
        "",
      ].join("\n"),
    },
    command: pnpm("check:unused:production"),
    expect: [`${MARK}.ts`],
  },
  {
    name: "duplicated code",
    files: { [`src/${MARK}_a.ts`]: tsBlock("gateCanaryA"), [`src/${MARK}_b.ts`]: tsBlock("gateCanaryB") },
    command: pnpm("check:duplicates"),
    expect: [`${MARK}_a.ts`],
  },
  ...["src", "scripts", "e2e"].map((dir) => ({
    name: `format in ${dir}/`,
    files: { [`${dir}/${MARK}.${dir === "scripts" ? "mjs" : "ts"}`]: "export const gateCanary   =   [1,2,  3];\n" },
    command: pnpm("format:check"),
    expect: [MARK],
  })),
  {
    name: "em dash and emoji scan",
    files: { [`docs/${MARK}.md`]: `A sentence ${EM_DASH} with an em dash.\n` },
    stage: true,
    command: [process.execPath, ["scripts/check-characters.mjs"]],
    expect: [`${MARK}.md`],
  },
  {
    name: "Python lint",
    files: { [`tools/re/${MARK}.py`]: "def gate_canary(value: int) -> int:\n    assert value\n    return value\n" },
    command: uv("ruff", "check"),
    expect: [`${MARK}.py`, "S101"],
  },
  {
    name: "Python format",
    files: { [`tools/re/${MARK}.py`]: "def gate_canary( value:int )->int :\n    return value\n" },
    command: uv("ruff", "format", "--check"),
    expect: [`${MARK}.py`],
  },
  {
    name: "Python types",
    files: { [`tools/re/${MARK}.py`]: "def gate_canary(value):\n    return value\n" },
    command: uv("mypy"),
    expect: [`${MARK}.py`],
  },
  {
    name: "Python unused code",
    files: { [`tools/re/${MARK}.py`]: "def gate_canary(value: int) -> int:\n    return value\n" },
    command: uv("vulture"),
    expect: [`${MARK}.py`],
  },
  {
    name: "Python duplicated code",
    files: { [`tools/re/${MARK}_a.py`]: pyBlock("gate_canary_a"), [`tools/re/${MARK}_b.py`]: pyBlock("gate_canary_b") },
    command: uv("pylint", "tools", ".github/actions"),
    expect: [`${MARK}_a`],
  },
  {
    name: "Python import boundaries",
    append: { "tools/re/mz_image.py": "\nimport unicorn  # noqa: E402,F401\n" },
    files: {},
    command: uv("lint-imports"),
    expect: ["tools.re.mz_image"],
  },
];

/** Runs git and returns its output; a failed git call stops the script, so a broken repository never passes. */
const git = (...args) => {
  const result = spawnSync("git", args, { encoding: "utf8" });
  if (result.status !== 0)
    throw new Error(`git ${args.join(" ")} failed: ${String(result.stderr ?? "")}${String(result.error ?? "")}`);
  return result.stdout;
};

const dirtyTree = () => git("status", "--porcelain", "--untracked-files=all").trim();

/**
 * Runs a gate as a child process. It is asynchronous on purpose: while the gate runs, the event loop stays free,
 * so a Ctrl+C reaches the listener in main and no further canary starts.
 */
const runGate = ([command, args]) =>
  new Promise((resolve) => {
    const chunks = [];
    const child = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"] });
    child.stdout.on("data", (chunk) => chunks.push(chunk));
    child.stderr.on("data", (chunk) => chunks.push(chunk));
    child.on("error", (error) => resolve({ status: null, output: "", error }));
    child.on("close", (status) => resolve({ status, output: Buffer.concat(chunks).toString("utf8") }));
  });

/** Writes a canary's files and appends its lines; whatever it managed to write, `unplant` removes. */
const plant = (canary) => {
  for (const [path, text] of Object.entries(canary.files)) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
  }
  for (const [path, text] of Object.entries(canary.append ?? {}))
    writeFileSync(path, readFileSync(path, "utf8") + text);
  if (canary.stage === true) git("add", "--", ...Object.keys(canary.files));
};

/** Removes a canary's files and restores what it changed; safe after a plant that stopped halfway. */
const unplant = (canary) => {
  const written = Object.keys(canary.files);
  // Files first, so a failing git call below cannot leave one behind; `git reset` then drops the paths from the
  // index whether or not they were added.
  for (const path of written) rmSync(path, { force: true });
  if (canary.stage === true) git("reset", "-q", "--", ...written);
  const appended = Object.keys(canary.append ?? {});
  if (appended.length > 0) git("checkout", "--", ...appended);
};

/** Runs one canary: a failure message, or null when the gate failed on the planted violation as it should. */
const check = async (canary) => {
  try {
    plant(canary);
    const result = await runGate(canary.command);
    if (result.error !== undefined) return `could not run ${canary.command[0]}: ${result.error.message}`;
    if (result.status === 0) return "the gate passed with the violation planted: it is blind";
    const missing = canary.expect.filter((text) => result.output.includes(text) === false);
    if (missing.length > 0) {
      return `the gate failed (exit ${String(result.status)}) but its output lacks ${missing.join(", ")}:\n${result.output.slice(-2000)}`;
    }
    return null;
  } finally {
    unplant(canary);
  }
};

const main = async () => {
  try {
    const { values } = parseArgs({ options: { help: { type: "boolean", short: "h" } } });
    if (values.help === true) {
      console.log(USAGE);
      return 0;
    }
  } catch (error) {
    console.error(`${error instanceof Error ? error.message : String(error)}\n${USAGE}`);
    return 2;
  }
  if (process.env.npm_execpath === undefined) {
    console.error(`Run it through pnpm, so the gates run with the project's pnpm.\n${USAGE}`);
    return 2;
  }
  if (dirtyTree() !== "") {
    console.error("The working tree is not clean; commit or set aside the changes first, so no work can be lost.");
    return 1;
  }
  // Ctrl+C stops the running gate, which is a child process, but not this script: the canary is then cleaned up
  // and no further canary starts.
  const stop = { requested: false };
  process.on("SIGINT", () => {
    stop.requested = true;
  });
  let failures = 0;
  let ran = 0;
  for (const canary of CANARIES) {
    if (stop.requested) break;
    // One gate at a time: they share the checkout and its planted files.
    // oxlint-disable-next-line no-await-in-loop
    const problem = await check(canary);
    ran += 1;
    console.log(`${problem === null ? "ok  " : "FAIL"} ${canary.name}${problem === null ? "" : `: ${problem}`}`);
    if (problem !== null) failures += 1;
  }
  const left = dirtyTree();
  if (left !== "") {
    console.error(`The tree is not clean after the canaries:\n${left}`);
    return 1;
  }
  if (stop.requested) {
    console.error(`Interrupted after ${String(ran)} of ${String(CANARIES.length)} canaries; the tree is clean.`);
    return 1;
  }
  console.log(`${String(ran - failures)} of ${String(ran)} gates failed on their canary, as they should.`);
  return failures === 0 ? 0 : 1;
};

process.exitCode = await main();
