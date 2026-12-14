// Rules of the documentation link check: a relative Markdown link must lead to something that exists, and to a
// heading of the target document when it names one; a backticked path that starts with a directory of the
// repository must name something that exists. scripts/check-doc-links.mjs parses the documents and answers whether
// a path exists.
//
// A document is { file, tree } with a repository-relative path that uses forward slashes and the Markdown syntax
// tree of its text. A problem is a string "file:line: message".
import { posix } from "node:path";

import GithubSlugger from "github-slugger";

/** Globs and placeholders name a family of files, not one path. */
const PATTERN_CHARACTERS = /[*?<>{}[\]$]/;
/** A token that may be a path: without white space. */
const WHITE_SPACE = /\s/;
/** A URL with a scheme (https:, mailto:) or a host (//host) leaves the repository and is not checked. */
const EXTERNAL_URL = /^([a-z][a-z\d+.-]*:|\/\/)/i;
/** GitHub's anchors of source lines and columns (#L10, #L10-L20, #L5C2) are not headings. */
const LINE_ANCHOR = /^L\d/i;
/** The part of a full URL of this repository that names a file or directory: blob or tree, then a branch or tag. */
const REPOSITORY_FILE = /^(blob|tree)\/[^/]+\//;

/** The nodes of a syntax tree that a predicate accepts, in document order. */
function nodesOf(node, accept) {
  return [
    ...(accept(node) === true ? [node] : []),
    ...(node.children ?? []).flatMap((child) => nodesOf(child, accept)),
  ];
}

/** The plain text of a node, as GitHub reads a heading to make its anchor: without HTML tags and image text. */
const textOf = (node) => (node.type === "html" ? "" : (node.value ?? (node.children ?? []).map(textOf).join("")));

/** The anchors GitHub gives the headings of a document; a repeated heading gets -1, -2 and so on. */
function anchorsOf(tree) {
  const slugger = new GithubSlugger();
  return new Set(nodesOf(tree, (node) => node.type === "heading").map((heading) => slugger.slug(textOf(heading))));
}

/** Percent-encoded characters of a URL part, or the part itself when it does not decode. */
function decoded(part) {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
}

/** The repository-relative path a URL of a document leads to; a leading slash starts from the root, as on GitHub. */
function targetOf(file, pathPart) {
  if (pathPart === "") return file;
  const joined = pathPart.startsWith("/") === true ? pathPart.slice(1) : posix.join(posix.dirname(file), pathPart);
  return posix.normalize(joined).replace(/\/+$/, "");
}

/**
 * The URL to check for a link: a full URL of a file in this repository becomes a link from the root, any other
 * external URL is not checked (undefined).
 */
function checkedUrl(url, repository) {
  const base = `https://github.com/${repository}/`;
  if (url.startsWith(base) === true && REPOSITORY_FILE.test(url.slice(base.length))) {
    return `/${url.slice(base.length).replace(REPOSITORY_FILE, "")}`;
  }
  return url === "" || EXTERNAL_URL.test(url) ? undefined : url;
}

/**
 * Whether a relative URL of a document leads nowhere: a path git does not track (a link to a build output is dead
 * on GitHub), or a heading the target document does not have. A target that is not a parsed document has no
 * headings to check.
 */
function isDeadLink(file, url, { tracked, anchors }) {
  const hash = url.indexOf("#");
  const target = hash === -1 ? url : url.slice(0, hash);
  const fragment = hash === -1 ? "" : url.slice(hash + 1);
  const path = targetOf(file, decoded(target.split("?")[0] ?? ""));
  if (path !== "." && tracked(path) !== true) return true;
  if (fragment === "" || LINE_ANCHOR.test(fragment)) return false;
  const headings = anchors.get(path);
  return headings !== undefined && headings.has(decoded(fragment).toLowerCase()) !== true;
}

/** The dead links of a document: links, images and the definitions that reference links use. */
function linkProblems({ file, tree }, context) {
  return nodesOf(tree, (node) => ["link", "image", "definition"].includes(node.type))
    .filter(({ url }) => {
      const checked = checkedUrl(url, context.repository);
      return checked !== undefined && isDeadLink(file, checked, context);
    })
    .map(({ url, position }) => `${file}:${position.start.line}: link to \`${decoded(url)}\` is dead`);
}

/** The path inside a backticked token: without a line number or the punctuation of the sentence around it. */
function pathOfToken(token) {
  return token
    .replace(/[,;.)]+$/, "")
    .replace(/:\d+(-\d+)?$/, "")
    .replace(/\/+$/, "");
}

/** The dead backticked paths of a document. Fenced code blocks are another node type than inline code. */
function pathProblems({ file, tree }, { exists, roots }) {
  return nodesOf(tree, (node) => node.type === "inlineCode").flatMap(({ value, position }) => {
    if (WHITE_SPACE.test(value)) return [];
    const path = pathOfToken(value);
    const isRepositoryPath = roots.includes(path.split("/")[0]) === true && !PATTERN_CHARACTERS.test(path);
    return !isRepositoryPath || exists(path) === true
      ? []
      : [`${file}:${position.start.line}: \`${path}\` does not exist`];
  });
}

/**
 * The dead links and backticked paths of the documents, in document order. `roots` are the top-level directories
 * of the repository: a backticked token counts as a path only when it starts with one of them. Links must lead to
 * a path git tracks; backticked paths may also name what git ignores (build and test output). `repository` is the
 * owner/name on GitHub, whose full URLs of files are checked as links from the root.
 */
export function findDocLinkProblems(docs, { tracked, exists, roots, repository }) {
  const anchors = new Map(docs.map(({ file, tree }) => [file, anchorsOf(tree)]));
  return docs.flatMap((doc) => [
    ...linkProblems(doc, { tracked, anchors, repository }),
    ...pathProblems(doc, { exists, roots }),
  ]);
}
