import assert from "node:assert/strict";
import { test } from "node:test";
import { checkIdentity, checkMessage, checkTitle, hasForbiddenCharacter, identityEmail } from "./commit-rules.mjs";

const EM_DASH = String.fromCodePoint(0x2014);
const EMOJI = String.fromCodePoint(0x1f600);
const OWNER = "owner@example.com";

test("a title passes in the Conventional Commits form, with a subject up to 72 characters", () => {
  assert.deepEqual(checkTitle("fix(ui): keep the focus on the menu"), []);
  assert.deepEqual(checkTitle("feat!: drop the old save format"), []);
  assert.deepEqual(checkTitle(`docs: ${"a".repeat(72)}`), []);
  assert.equal(checkTitle(`docs: ${"a".repeat(73)}`).length, 1);
  assert.equal(checkTitle("Fix the menu").length, 1);
  assert.equal(checkTitle("fix(UI): keep the focus").length, 1);
  assert.equal(checkTitle("fix:  two spaces").length, 1);
});

test("a message passes with a valid first line and a body", () => {
  assert.deepEqual(checkMessage("fix(ui): keep the focus\n\nThe menu lost it after a reload.\n"), []);
});

test("subjects that git writes itself pass", () => {
  for (const subject of [
    "Merge branch 'master' into fix",
    'Revert "fix(ui): keep the focus"',
    "fixup! fix(ui): x",
    "squash! x",
    "amend! x",
  ]) {
    assert.deepEqual(checkMessage(`${subject}\n`), [], subject);
  }
});

test("comment lines and the diff below the scissors line are not part of the message", () => {
  const raw = [
    "fix(ui): keep the focus",
    "# Please enter the commit message",
    "# ------------------------ >8 ------------------------",
    `+ a line of the diff with an ${EM_DASH}`,
  ].join("\n");
  assert.deepEqual(checkMessage(raw), []);
  assert.deepEqual(checkMessage("# only comments\n"), []);
});

test("a wrong first line, attribution lines and forbidden characters are each reported", () => {
  assert.equal(checkMessage("Fixed the menu\n").length, 1);
  assert.equal(checkMessage("fix: x\n\nCo-authored-by: Someone <a@b.c>\n").length, 1);
  assert.equal(checkMessage("fix: x\n\ngenerated with a tool\n").length, 1);
  assert.equal(checkMessage(`fix: x ${EM_DASH} y\n`).length, 1);
  assert.equal(checkMessage(`Fixed ${EMOJI}\n\nCo-authored-by: a\n`).length, 3);
});

test("forbidden characters are the em dash and emoji, not the en dash or the middle dot", () => {
  assert.equal(hasForbiddenCharacter(`a ${EM_DASH} b`), true);
  assert.equal(hasForbiddenCharacter(EMOJI), true);
  assert.equal(hasForbiddenCharacter(`a ${String.fromCodePoint(0x2013)} b ${String.fromCodePoint(0xb7)} c`), false);
});

test("the identity check runs only where the checkout asks for it", () => {
  assert.equal(identityEmail("Name <me@example.com> 1700000000 +0100"), "me@example.com");
  assert.equal(identityEmail("no address"), "");
  const other = { author: "someone@example.com", committer: OWNER };
  assert.deepEqual(checkIdentity({ ...other, allowed: "" }), []);
  assert.equal(checkIdentity({ ...other, allowed: OWNER }).length, 1);
  assert.deepEqual(checkIdentity({ allowed: OWNER, author: OWNER, committer: OWNER }), []);
  assert.match(checkIdentity({ allowed: OWNER, author: "", committer: OWNER })[0] ?? "", /not set/);
});
