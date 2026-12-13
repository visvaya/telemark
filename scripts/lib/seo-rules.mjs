// What search engines and link previews read from the built page, as pure functions: the title, the
// description, the language, the link preview tags, and nothing that keeps crawlers out. Each returns the problems
// it finds, an empty list when the page passes.

/** The value of an attribute in a tag, or null; tags and attributes may span lines. */
const attribute = (tag, name) => new RegExp(`\\s${name}\\s*=\\s*"([^"]*)"`, "u").exec(tag)?.[1] ?? null;

/** The content of the meta tag whose `key` attribute (name or property) is `value`, or null. */
const metaContent = (html, key, value) => {
  const tag = (html.match(/<meta\b[^>]*>/gu) ?? []).find((candidate) => attribute(candidate, key) === value);
  return tag === undefined ? null : attribute(tag, "content");
};

const filled = (text) => text !== null && text.trim() !== "";
const absoluteHttps = (text) => text !== null && /^https:\/\/[^/\s]+\//u.test(text);

/** Problems of the page head and robots.txt (null when the file is missing). */
export const findSeoProblems = ({ indexHtml, robotsTxt }) => {
  const title = /<title>([^<]*)<\/title>/u.exec(indexHtml)?.[1] ?? null;
  const lang = attribute(/<html\b[^>]*>/u.exec(indexHtml)?.[0] ?? "", "lang");
  const robots = metaContent(indexHtml, "name", "robots") ?? "";
  const checks = [
    [filled(title), "index.html: the <title> is missing or empty"],
    [filled(metaContent(indexHtml, "name", "description")), "index.html: the meta description is missing or empty"],
    [filled(lang), "index.html: <html> has no lang"],
    [filled(metaContent(indexHtml, "property", "og:title")), "index.html: og:title is missing or empty"],
    [filled(metaContent(indexHtml, "property", "og:description")), "index.html: og:description is missing or empty"],
    [
      absoluteHttps(metaContent(indexHtml, "property", "og:url")),
      "index.html: og:url is not an absolute https address",
    ],
    [
      absoluteHttps(metaContent(indexHtml, "property", "og:image")),
      "index.html: og:image is not an absolute https address",
    ],
    [!/\b(noindex|nofollow|none)\b/iu.test(robots), "index.html: a robots meta tag keeps search engines out"],
    [robotsTxt !== null, "robots.txt is missing"],
    [!/^\s*disallow\s*:\s*\/\s*$/imu.test(robotsTxt ?? ""), "robots.txt: Disallow: / keeps every crawler out"],
  ];
  return checks.filter(([passes]) => passes !== true).map(([, problem]) => problem);
};
