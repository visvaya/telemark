// The inline classic scripts of the game's own page (index.html), as the page writes them: the attribute-less
// `<script>` tags only, in order. The page is ours, so this reads it, it does not filter foreign HTML.
const OPEN = "<script>";
const CLOSE = "</script>";

export function inlineScriptTexts(html) {
  const texts = [];
  let start = html.indexOf(OPEN);
  while (start !== -1) {
    const end = html.indexOf(CLOSE, start + OPEN.length);
    if (end === -1) throw new Error("an inline script of the page is not closed");
    texts.push(html.slice(start + OPEN.length, end));
    start = html.indexOf(OPEN, end + CLOSE.length);
  }
  return texts;
}
