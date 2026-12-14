// Own rule of the documentation link check: a backticked path that starts with a directory of the repository must
// name something that exists. Relative Markdown links are checked by remark-validate-links in
// scripts/check-doc-links.mjs, which also parses the documents and answers whether a path exists.
//
// A document is { file, tree } with a repository-relative path that uses forward slashes and the Markdown syntax
// tree of its text. A problem is a string "file:line: message".

/** Globs and placeholders name a family of files, not one path. */
const PATTERN_CHARACTERS = /[*?<>{}[\]$]/;
/** A token that may be a path: without white space. */
const WHITE_SPACE = /\s/;

/** The path inside a backticked token: without a line number or the punctuation of the sentence around it. */
function pathOfToken(token) {
  return token
    .replace(/[,;.)]+$/, "")
    .replace(/:\d+(-\d+)?$/, "")
    .replace(/\/+$/, "");
}

/** The inline code nodes of a syntax tree, in document order. Fenced code blocks are another node type. */
function inlineCodes(node) {
  if (node.type === "inlineCode") return [node];
  return (node.children ?? []).flatMap(inlineCodes);
}

/**
 * The dead backticked paths of the documents, in document and line order. `roots` are the top-level directories
 * of the repository: a backticked token counts as a path only when it starts with one of them.
 */
export function findDocLinkProblems(docs, { exists, roots }) {
  return docs.flatMap(({ file, tree }) =>
    inlineCodes(tree).flatMap(({ value, position }) => {
      if (WHITE_SPACE.test(value)) return [];
      const path = pathOfToken(value);
      const isRepositoryPath = roots.includes(path.split("/")[0]) === true && !PATTERN_CHARACTERS.test(path);
      return !isRepositoryPath || exists(path) === true
        ? []
        : [`${file}:${position.start.line}: \`${path}\` does not exist`];
    }),
  );
}
