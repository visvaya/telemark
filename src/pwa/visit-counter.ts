/**
 * Cloudflare Web Analytics on the published game (README, "Privacy"; the about screen says the same to the player).
 * The token names the site and is public by design. Only the published address counts, so the tests, the
 * development server, the single-file page and any copy elsewhere never report, nor does an automated browser; the player can turn it off.
 * @internal Exported for tests and tools; the game does not import it.
 */
export const VISIT_COUNTER = {
  PUBLISHED_HOSTNAME: "telemark.visvaya.workers.dev",
  SCRIPT_URL: "https://static.cloudflareinsights.com/beacon.min.js",
  SITE_TOKEN: "a4ffe9422e08431d883abd2b2c99cfd1",
} as const;

/** What the browser says about itself: an automated browser (tests, crawlers that run scripts) is not a player. */
export interface Visitor {
  hostname: string;
  userAgent: string;
  /** `navigator.webdriver`: true in a browser driven by Playwright, Puppeteer, Selenium and the like. */
  webdriver: boolean;
}

// Not after "cu": the CUBOT phones put their model name in the user agent of in-app browsers.
const AUTOMATED_USER_AGENT = /(?<!cu)bot|crawl|spider|slurp|headless|lighthouse|pagespeed|preview/i;

/** Whether this visit is counted: a person on the published address, while the player's setting allows it. */
export function countsVisits(visitor: Visitor, countVisitsSetting: boolean): boolean {
  return (
    countVisitsSetting &&
    visitor.hostname === VISIT_COUNTER.PUBLISHED_HOSTNAME &&
    !visitor.webdriver &&
    !AUTOMATED_USER_AGENT.test(visitor.userAgent)
  );
}

/** The part of the page the counter needs, so a test can stand in for it. */
interface CounterScript {
  type: string;
  src: string;
  setAttribute(name: string, value: string): void;
}
interface CounterPage<Script extends CounterScript> {
  createElement(tagName: "script"): Script;
  body: { appendChild(element: Script): unknown };
}

/**
 * Adds Cloudflare's script, which reports this page load and later ones of the same visit. Called once, after the
 * save is read. The service worker leaves requests to other origins alone, so offline the script just fails.
 */
export function addVisitCounter<Script extends CounterScript>(page: CounterPage<Script>): void {
  const script = page.createElement("script");
  script.type = "module";
  script.src = VISIT_COUNTER.SCRIPT_URL;
  // The script finds its settings through this attribute (script[data-cf-beacon]).
  script.setAttribute("data-cf-beacon", JSON.stringify({ token: VISIT_COUNTER.SITE_TOKEN }));
  page.body.appendChild(script);
}
