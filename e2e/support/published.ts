import type { Page } from "@playwright/test";
import { VISIT_COUNTER } from "../../src/pwa/visit-counter";

/** The published game, the one address where questions about data are asked and anything about a player is sent. */
export const PUBLISHED = `https://${VISIT_COUNTER.PUBLISHED_HOSTNAME}`;

/**
 * The published address, served from the test's own build, in a browser that passes for a player's. A service worker
 * would get round the served address: the test blocks them (`test.use`), and this hides them from the page, which
 * otherwise meets a registration that gives nothing. Nothing leaves the machine: Cloudflare's script is stood in for.
 */
export async function standInForPublished(page: Page, baseURL: string | undefined): Promise<void> {
  await page.route(`${PUBLISHED}/**`, async (route) => {
    const url = route
      .request()
      .url()
      .replace(PUBLISHED, baseURL ?? "");
    await route.fulfill({ response: await route.fetch({ url }) });
  });
  await page.route(VISIT_COUNTER.SCRIPT_URL, (route) =>
    route.fulfill({ contentType: "text/javascript", headers: { "access-control-allow-origin": "*" }, body: "" }),
  );
  // The game skips automated browsers, which say so in these two places.
  await page.addInitScript(() => {
    Reflect.deleteProperty(Navigator.prototype, "serviceWorker");
    Object.defineProperty(Navigator.prototype, "webdriver", { get: () => false });
    Object.defineProperty(Navigator.prototype, "userAgent", { get: () => "Mozilla/5.0 (a player)" });
  });
}
