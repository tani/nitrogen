import { createHighlighterCoreSync } from "@shikijs/core";
import { createJavaScriptRegexEngine } from "@shikijs/engine-javascript";
import javascript from "@shikijs/langs/javascript";
import theme from "@shikijs/themes/github-dark";

const highlighter = createHighlighterCoreSync({
  engine: createJavaScriptRegexEngine(),
  langs: [javascript],
  themes: [theme],
});

// CodeJar counts offsets in text nodes. Keep literal newlines and never parse user code as HTML.
export function highlight(node: HTMLElement) {
  const source = node.textContent ?? "";
  const { tokens } = highlighter.codeToTokens(source, { lang: "javascript", theme: "github-dark" });
  const fragment = document.createDocumentFragment();
  let offset = 0;
  for (const line of tokens) {
    for (const token of line) {
      if (offset < token.offset) fragment.append(source.slice(offset, token.offset));
      const span = document.createElement("span");
      span.textContent = token.content;
      if (token.color) span.style.color = token.color;
      fragment.append(span);
      offset = token.offset + token.content.length;
    }
  }
  fragment.append(source.slice(offset));
  if (fragment.textContent === source) node.replaceChildren(fragment);
  else node.textContent = source;
}
