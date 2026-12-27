import { execFile } from "node:child_process";
import { join } from "node:path";
import { DIST_DIR, PROJECT_ROOT } from "./releases/paths";
import { openMenu } from "./support/app";
import { expect, test } from "./support/fixtures";

// What the server answers does not depend on the browser, so one project checks it.
const PROJECT = "desktop-chromium";
test.skip(({ traits }) => traits.project !== PROJECT, `the answers of the server are checked on ${PROJECT}`);

/** How long after the menu is up a copy away from the published address is watched for a request to Cloudflare. */
const COUNTER_WINDOW_MS = 1000;

// The inline script of the page is allowed by its hash, which scripts/lib/headers-rules.test.mjs checks against
// the script itself; here it stands as a placeholder.
const INLINE_SCRIPT_HASH = "'sha256-<inline script>'";
const CONTENT_SECURITY_POLICY =
  `default-src 'self'; script-src 'self' ${INLINE_SCRIPT_HASH} ` +
  "https://static.cloudflareinsights.com/beacon.min.js; " +
  "style-src 'self'; img-src 'self' data:; font-src 'self' data:; " +
  "connect-src 'self' https://cloudflareinsights.com https://o4510619377270784.ingest.de.sentry.io; worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'none'; " +
  "form-action 'none'; frame-ancestors 'none'";

function runDeploymentCheck(address: string): Promise<{ code: number; output: string }> {
  return new Promise((resolve) => {
    const script = join(PROJECT_ROOT, "scripts", "check-deployment.mjs");
    execFile(
      process.execPath,
      [script, address, "--dist", DIST_DIR],
      { cwd: PROJECT_ROOT },
      (error, stdout, stderr) => {
        resolve({ code: error === null ? 0 : 1, output: `${stdout}${stderr}` });
      },
    );
  });
}

// The same check that runs against the deployed game after a release, here against the server of the tests:
// bytes, types, cache rules and security headers of every file, 404 for everything else.
test("the server of the tests passes the check made of a deployment", async ({ baseURL }) => {
  const result = await runDeploymentCheck(baseURL ?? "");
  expect(result.output).toContain("no problems");
  expect(result.code).toBe(0);
});

test("the page is served under the policy the game is written for", async ({ request }) => {
  const page = await request.get("/");
  expect(page.status()).toBe(200);
  expect(page.headers()["content-security-policy"]?.replaceAll(/'sha256-[^']+'/g, INLINE_SCRIPT_HASH)).toBe(
    CONTENT_SECURITY_POLICY,
  );
  expect(page.headers()["permissions-policy"]).toBe(
    "accelerometer=(self), gyroscope=(self), fullscreen=(self), camera=(), microphone=(), geolocation=()",
  );
  expect(page.headers()["cache-control"]).toBe("no-cache");
});

test("the worker, the manifest and the licence have the types and cache rules a browser needs", async ({ request }) => {
  const worker = await request.get("/sw.js");
  expect(worker.headers()["content-type"]).toMatch(/^text\/javascript\b/);
  expect(worker.headers()["cache-control"]).toBe("no-cache");

  const manifest = await request.get("/manifest.webmanifest");
  expect(manifest.headers()["content-type"]).toBe("application/manifest+json");
  expect(manifest.headers()["cache-control"]).toBe("no-cache");

  const licence = await request.get("/licenses/silkscreen-ofl.txt");
  expect(licence.headers()["content-type"]).toBe("text/plain; charset=utf-8");
  expect(await licence.text()).toContain("SIL OPEN FONT LICENSE");
});

test("the page allows zooming and reaches under the cut-outs of the screen", async ({ page }) => {
  await page.goto("/");
  const viewport = await page.locator('meta[name="viewport"]').getAttribute("content");
  expect(viewport).toContain("viewport-fit=cover");
  expect(viewport).not.toMatch(/user-scalable|maximum-scale/);
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute("href", "/manifest.webmanifest");
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", "#000000");
});

test("a copy of the game away from the published address never asks Cloudflare for anything", async ({ page }) => {
  const toCloudflare: string[] = [];
  page.on("request", (request) => {
    const { hostname } = new URL(request.url());
    // The counter's two hosts: static.cloudflareinsights.com for the script, cloudflareinsights.com for reports.
    if (hostname === "cloudflareinsights.com" || hostname.endsWith(".cloudflareinsights.com")) {
      toCloudflare.push(request.url());
    }
  });
  // The counter also skips automated browsers; with that guard always on here, a broken address guard would
  // pass unseen. The page sees an ordinary browser, so only the address keeps the counter away.
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, "webdriver", { get: () => false });
  });
  await openMenu(page);
  // The app adds the counter only after the save is read, which ends after the menu is up; nothing may be asked
  // for in this window either.
  // oxlint-disable-next-line playwright/no-wait-for-timeout -- the point is that nothing is asked for in this time
  await page.waitForTimeout(COUNTER_WINDOW_MS);
  expect(toCloudflare).toEqual([]);
  await expect(page.locator("script[data-cf-beacon]")).toHaveCount(0);
});

test("Chromium finds nothing that keeps the game from being installed", async ({ page }) => {
  await page.goto("/");
  const session = await page.context().newCDPSession(page);
  // The manifest and its icons are fetched after the page: until then the check reports them missing. Every context
  // of the tests is a private one, which no browser installs from, so that one reason is left out.
  await expect
    .poll(async () => {
      const { installabilityErrors } = await session.send("Page.getInstallabilityErrors");
      return installabilityErrors.map((error) => error.errorId).filter((id) => id !== "in-incognito");
    })
    .toEqual([]);
});
