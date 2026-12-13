// What search engines and link previews read from the built page, as pure functions: the title, the
// description, the language, the link preview tags, and nothing that keeps crawlers out (a robots meta tag, the
// X-Robots-Tag header of the host's headers file, robots.txt). Each returns the problems it finds, an empty list
// when the page passes.

/** The value of an attribute in a tag (double, single or no quotes, any case), or null. */
const attribute = (tag, name) => {
  const match = new RegExp(String.raw`\s${name}\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))`, "iu").exec(tag);
  // Only the group of the quoting the value used is set.
  const groups = /** @type {Array<string | undefined>} */ (match?.slice(1) ?? []);
  return groups.find((value) => value !== undefined) ?? null;
};

/** The meta tags of the page; a quoted value may hold ">". */
const metaTags = (html) => html.match(/<meta\b(?:[^>"']|"[^"]*"|'[^']*')*>/giu) ?? [];

/** The content of the first meta tag whose `key` attribute (name or property) is `value`, or null. */
const metaContent = (html, key, value) => {
  const tag = metaTags(html).find((candidate) => attribute(candidate, key)?.toLowerCase() === value);
  return tag === undefined ? null : attribute(tag, "content");
};

/** Robots directives that keep a page out of search; compared whole, so "max-image-preview:none" passes. */
const BLOCKING = new Set(["noindex", "nofollow", "none"]);
/** @param {string} directives */
const blocks = (directives) =>
  directives
    .split(",")
    .map((directive) => directive.trim().toLowerCase())
    .some((directive) => BLOCKING.has(directive));

/** Meta tags addressed to all crawlers or to one by name. */
const ROBOTS_NAME = /^(robots|googlebot|bingbot)$/iu;

/** The page without its HTML comments; an unclosed comment runs to the end, as in a browser. */
const withoutComments = (html) =>
  html
    .split("<!--")
    .map((part, index) => {
      if (index === 0) return part;
      const end = part.indexOf("-->");
      return end === -1 ? "" : part.slice(end + 3);
    })
    .join("");

const filled = (text) => text !== null && text.trim() !== "";
const absoluteHttps = (text) => text !== null && URL.canParse(text) && new URL(text).protocol === "https:";

/** Problems of the page head, the headers file and robots.txt (null when a file is missing). */
export const findSeoProblems = ({ indexHtml, headersTxt, robotsTxt }) => {
  const html = withoutComments(indexHtml);
  const title = /<title\b[^>]*>([^<]*)<\/title>/iu.exec(html)?.[1] ?? null;
  const lang = attribute(/<html\b[^>]*>/iu.exec(html)?.[0] ?? "", "lang");
  const robotsMeta = metaTags(html).filter((tag) => ROBOTS_NAME.test(attribute(tag, "name") ?? ""));
  const robotsHeaders = (headersTxt ?? "").match(/^\s*x-robots-tag\s*:.*$/gimu) ?? [];
  const checks = [
    [filled(title), "index.html: the <title> is missing or empty"],
    [filled(metaContent(html, "name", "description")), "index.html: the meta description is missing or empty"],
    [filled(lang), "index.html: <html> has no lang"],
    [filled(metaContent(html, "property", "og:title")), "index.html: og:title is missing or empty"],
    [filled(metaContent(html, "property", "og:description")), "index.html: og:description is missing or empty"],
    [absoluteHttps(metaContent(html, "property", "og:url")), "index.html: og:url is not an absolute https address"],
    [absoluteHttps(metaContent(html, "property", "og:image")), "index.html: og:image is not an absolute https address"],
    [
      robotsMeta.some((tag) => blocks(attribute(tag, "content") ?? "")) === false,
      "index.html: a robots meta tag keeps search engines out",
    ],
    [
      // The value may name one crawler first ("googlebot: noindex").
      robotsHeaders.some((line) =>
        blocks(line.slice(line.indexOf(":") + 1).replace(/^\s*(?:robots|googlebot|bingbot)\s*:/iu, "")),
      ) === false,
      "_headers: an X-Robots-Tag header keeps search engines out",
    ],
    [robotsTxt !== null, "robots.txt is missing"],
    [!/^\s*disallow\s*:\s*\/\*?\s*(#.*)?$/imu.test(robotsTxt ?? ""), "robots.txt: Disallow: / keeps every crawler out"],
  ];
  return checks.filter(([passes]) => passes !== true).map(([, problem]) => problem);
};
