import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { RENEW_BEFORE_DAYS, findSecurityTxtProblems, parseSecurityTxt } from "./security-txt-rules.mjs";

const NOW_MS = Date.parse("2026-12-12T00:00:00.000Z");
const DAY_MS = 24 * 60 * 60 * 1000;
const fileWith = (expires) =>
  `# comment\nContact: https://example.org/report\n\nExpires: ${expires}\nPreferred-Languages: en\n`;

test("fields are read by lowercase name, comments and blank lines skipped", () => {
  const fields = parseSecurityTxt(
    "# Contact: https://not.this\nContact: https://a.example\ncontact: https://b.example\n",
  );
  assert.deepEqual(fields.get("contact"), ["https://a.example", "https://b.example"]);
});

test("a file with an https contact and an Expires some months ahead passes", () => {
  assert.deepEqual(findSecurityTxtProblems(fileWith("2027-06-01T00:00:00.000Z"), NOW_MS), []);
});

test("an Expires closer than the renewal margin fails and names the file to change", () => {
  const expires = new Date(NOW_MS + (RENEW_BEFORE_DAYS - 1) * DAY_MS).toISOString();
  const problems = findSecurityTxtProblems(fileWith(expires), NOW_MS);
  assert.equal(problems.length, 1);
  assert.match(problems[0], /public\/\.well-known\/security\.txt/);
});

test("an Expires already past fails", () => {
  assert.equal(findSecurityTxtProblems(fileWith("2026-01-01T00:00:00.000Z"), NOW_MS).length, 1);
});

test("an Expires more than a year ahead fails", () => {
  assert.match(findSecurityTxtProblems(fileWith("2028-06-01T00:00:00.000Z"), NOW_MS)[0], /more than a year/);
});

test("a missing or unreadable Expires and a missing or plain-http contact fail", () => {
  assert.equal(findSecurityTxtProblems("Contact: https://a.example\n", NOW_MS).length, 1);
  assert.equal(findSecurityTxtProblems(fileWith("next year"), NOW_MS).length, 1);
  // Date.parse takes these, RFC 3339 does not: a bare date, and a time without a zone.
  assert.equal(findSecurityTxtProblems(fileWith("2027-06-01"), NOW_MS).length, 1);
  assert.equal(findSecurityTxtProblems(fileWith("2027-06-01T00:00:00"), NOW_MS).length, 1);
  assert.deepEqual(findSecurityTxtProblems(fileWith("2027-06-01T00:00:00+02:00"), NOW_MS), []);
  // Date.parse rolls these over to a real time; RFC 3339 refuses them.
  assert.equal(findSecurityTxtProblems(fileWith("2027-02-30T00:00:00Z"), NOW_MS).length, 1);
  assert.equal(findSecurityTxtProblems(fileWith("2027-06-01T24:00:00Z"), NOW_MS).length, 1);
  // A contact must be an address a report can go to, not only its scheme.
  const valid = fileWith("2027-06-01T00:00:00Z");
  assert.equal(findSecurityTxtProblems(valid.replace("https://example.org/report", "https://"), NOW_MS).length, 1);
  assert.equal(findSecurityTxtProblems("Expires: 2027-06-01T00:00:00.000Z\n", NOW_MS).length, 1);
  assert.equal(
    findSecurityTxtProblems(fileWith("2027-06-01T00:00:00.000Z").replace("https:", "http:"), NOW_MS).length,
    1,
  );
});

// The one test that reads the clock: the published file must not run out. It fails RENEW_BEFORE_DAYS ahead, so
// renewing it is an ordinary pull request.
test("the site's security.txt is valid today", () => {
  const text = readFileSync(new URL("../../public/.well-known/security.txt", import.meta.url), "utf8");
  assert.deepEqual(findSecurityTxtProblems(text, Date.now()), []);
});
