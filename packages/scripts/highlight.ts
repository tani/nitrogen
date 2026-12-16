import { codeToTokensWithThemes, createShikiPrimitive } from "@shikijs/primitive";
import { createJavaScriptRegexEngine } from "@shikijs/engine-javascript";
import javascript from "@shikijs/langs/javascript";
import light from "@shikijs/themes/github-light";
import dark from "@shikijs/themes/github-dark";

const highlighter = createShikiPrimitive({
  engine: createJavaScriptRegexEngine(),
  langs: [javascript],
  themes: [light, dark],
});

// CodeJar counts offsets in text nodes. Keep literal newlines and never parse user code as HTML.
export function highlight(node: HTMLElement) {
  const source = node.textContent ?? "";
  const tokens = codeToTokensWithThemes(highlighter, source, {
    lang: "javascript",
    themes: { light: "github-light", dark: "github-dark" },
  });
  const fragment = document.createDocumentFragment();
  let offset = 0;
  for (const line of tokens) {
    for (const token of line) {
      if (offset < token.offset) fragment.append(source.slice(offset, token.offset));
      const span = document.createElement("span");
      span.textContent = token.content;
      const { light, dark } = token.variants;
      span.style.color = `light-dark(${light.color ?? "currentColor"}, ${dark.color ?? "currentColor"})`;
      fragment.append(span);
      offset = token.offset + token.content.length;
    }
  }
  fragment.append(source.slice(offset));
  if (fragment.textContent === source) node.replaceChildren(fragment);
  else node.textContent = source;
}
