import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";

import { errorReportsTag } from "./error-reports.mjs";

const HEADERS = `/*
  Content-Security-Policy: default-src 'self'; connect-src 'self' https://ingest.example
`;
const DSN = "https://public@ingest.example/123";

describe("the address of the error reports", () => {
  test("goes into the page when the policy allows its host", () => {
    assert.deepEqual(errorReportsTag(DSN, HEADERS), {
      tag: "meta",
      attrs: { name: "telemark-error-reports", content: DSN },
      injectTo: "head",
    });
  });

  test("fails the build when the policy allows another host, without repeating the key", () => {
    const other = "https://public@other.example/123";
    assert.throws(
      () => errorReportsTag(other, HEADERS),
      (error) =>
        error.message.includes("https://other.example") === true && error.message.includes("public@") === false,
    );
  });

  test("fails the build for text that is no address of a project", () => {
    for (const wrong of [
      "public",
      "http://public@ingest.example/123",
      "https://ingest.example/123",
      "https://public@ingest.example",
      // A key Sentry's library refuses, so the page would report nothing.
      "https://not-a-key@ingest.example/123",
    ]) {
      assert.throws(() => errorReportsTag(wrong, HEADERS), /SENTRY_DSN is not/);
    }
  });

  test("is checked against the policy the game is served with, which allows one such host", () => {
    const headers = readFileSync(new URL("../../public/_headers", import.meta.url), "utf8");
    const hosts = headers.match(/https:\/\/[\w.-]*sentry\.io/g) ?? [];
    assert.equal(hosts.length, 1);
    assert.doesNotThrow(() => errorReportsTag(`https://public@${new URL(hosts[0]).host}/1`, headers));
  });
});
