import assert from "node:assert/strict";
import { test } from "node:test";

import {
  bumpOfTitle,
  compareVersions,
  findPublishProblems,
  findVersionProblems,
  nextVersion,
  parseVersion,
  withVersion,
} from "./version-rules.mjs";

test("the version of a package.json is replaced in place, and a missing field is an error", () => {
  const text = '{\n  "name": "telemark",\n  "version": "0.3.1",\n  "type": "module"\n}\n';
  assert.equal(withVersion(text, "0.0.0"), text.replace("0.3.1", "0.0.0"));
  assert.throws(() => withVersion('{ "name": "telemark" }', "0.0.0"), /no "version"/);
});

test("a version is three numbers and nothing else", () => {
  assert.deepEqual(parseVersion("0.12.3"), { major: 0, minor: 12, patch: 3 });
  for (const wrong of ["1.2", "1.2.3.4", "v1.2.3", "1.2.3-beta", "01.2.3", "", " 1.2.3"]) {
    assert.throws(() => parseVersion(wrong), /not a version/, wrong);
  }
});

test("versions are compared number by number, not as text", () => {
  assert.equal(compareVersions("0.10.0", "0.9.9"), 1);
  assert.equal(compareVersions("0.2.0", "0.2.0"), 0);
  assert.equal(compareVersions("1.0.0", "1.0.1"), -1);
});

test("the title of a pull request says how far the version moves", () => {
  assert.equal(bumpOfTitle("feat(ui): show the version"), "minor");
  assert.equal(bumpOfTitle("feat: a feature without a scope"), "minor");
  assert.equal(bumpOfTitle("fix(audio): create the context earlier"), "patch");
  assert.equal(bumpOfTitle("perf(render): draw less"), "patch");
  assert.equal(bumpOfTitle("build(deps): bump vite"), "patch");
  assert.equal(bumpOfTitle("refactor!: change the save format"), "major");
  assert.equal(bumpOfTitle("feat(storage)!: drop old saves"), "major");
  assert.throws(() => bumpOfTitle("Update things"), /Conventional Commits/);
});

test("before 1.0 a breaking change moves the middle number, after it the first", () => {
  assert.equal(nextVersion("0.4.2", "minor"), "0.5.0");
  assert.equal(nextVersion("0.4.2", "patch"), "0.4.3");
  assert.equal(nextVersion("0.4.2", "major"), "0.5.0");
  assert.equal(nextVersion("1.4.2", "major"), "2.0.0");
  assert.equal(nextVersion("0.0.0", "minor"), "0.1.0");
  assert.equal(nextVersion("0.9.0", "minor"), "0.10.0");
});

test("a pull request that changes the game moves the version by the step its title names", () => {
  const base = { name: "telemark", version: "0.3.1" };
  const check = (title, changesGame, headVersion) =>
    findVersionProblems({
      title,
      changesGame,
      basePackage: base,
      headPackage: { ...base, version: headVersion },
    });
  assert.deepEqual(check("feat(ui): x", true, "0.4.0"), []);
  assert.deepEqual(check("fix(ui): x", true, "0.3.2"), []);
  assert.deepEqual(check("docs: x", false, "0.3.1"), []);
  assert.deepEqual(check("feat(ui): x", true, "0.3.1"), [
    "the pull request changes the game, so package.json must say 0.4.0 (feat after 0.3.1), not 0.3.1: run `pnpm version:bump`",
  ]);
  assert.deepEqual(check("fix(ui): x", true, "0.4.0"), [
    "the pull request changes the game, so package.json must say 0.3.2 (fix after 0.3.1), not 0.4.0: run `pnpm version:bump`",
  ]);
  assert.deepEqual(check("docs: x", false, "0.3.2"), [
    "the pull request does not change the game, so package.json must keep 0.3.1, not 0.3.2",
  ]);
  assert.deepEqual(check("feat(ui): x", true, "0.4"), ['package.json: not a version: "0.4"']);
});

test("a changed game is published only under a version above the deployed one", () => {
  assert.deepEqual(findPublishProblems({ localVersion: "0.4.0", servedVersion: "0.3.2", sameContent: false }), []);
  assert.deepEqual(findPublishProblems({ localVersion: "0.4.0", servedVersion: "0.4.0", sameContent: true }), []);
  // A release from before the versions, or nothing served yet.
  assert.deepEqual(findPublishProblems({ localVersion: "0.1.0", servedVersion: undefined, sameContent: false }), []);
  assert.deepEqual(findPublishProblems({ localVersion: "0.4.0", servedVersion: "0.4.0", sameContent: false }), [
    "the game changed but its version 0.4.0 is not above the deployed 0.4.0; nothing is published",
  ]);
  assert.deepEqual(findPublishProblems({ localVersion: "0.4.0", servedVersion: "0.5.0", sameContent: false }), [
    "the game changed but its version 0.4.0 is not above the deployed 0.5.0; nothing is published",
  ]);
});
