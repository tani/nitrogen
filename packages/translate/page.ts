import type { WebContents } from "electron";

type PageArgs = ["scan", number] | ["undo", number] | ["apply", number, number, string];

interface Entry {
  node: Text;
  raw: string;
  applied?: string;
}

// Runs in a separate isolated world. Only return strings, never DOM nodes.
function page(...[action, id, index, value]: PageArgs) {
  const world = globalThis as typeof globalThis & {
    __nitrogenBrowserTranslation?: { id: number; groups: Entry[][] };
  };
  if (action === "scan") {
    const groups = new Map<string, Entry[]>();
    const items: string[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let count = 0,
      total = 0;
    for (let n; (n = walker.nextNode() as Text | null) && count++ < 50000;) {
      const el = n.parentElement,
        raw = n.data,
        text = raw.trim();
      if (
        raw.length > 12000 ||
        !el ||
        !text ||
        text.includes("<|plamo:") ||
        !/[\p{L}]/u.test(text) ||
        (/^[^\p{L}]*$/u.test(
          text.replace(/[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/gu, ""),
        ) &&
          !/^zh/i.test(el.closest<HTMLElement>("[lang]")?.lang || ""))
      )
        continue;
      if (
        el.isContentEditable ||
        el.closest(
          "script,style,noscript,template,svg,math,pre,code,kbd,samp,textarea,select,option,input,button,[translate=no],.notranslate,[hidden],[aria-hidden=true],[role=textbox],.katex,.MathJax,mjx-container",
        ) ||
        !el.checkVisibility({ visibilityProperty: true, opacityProperty: true })
      )
        continue;
      if (text.length > 12000 || total + text.length > 60000 || items.length >= 600) continue;
      let group = groups.get(text);
      if (!group) {
        group = [];
        groups.set(text, group);
        items.push(text);
      }
      group.push({ node: n, raw });
      total += text.length;
    }
    world.__nitrogenBrowserTranslation = { id, groups: [...groups.values()] };
    return items;
  }
  const state = world.__nitrogenBrowserTranslation;
  if (!state || state.id !== id) return false;
  if (action === "undo") {
    for (const group of state.groups)
      for (const entry of group) {
        if (entry.applied !== undefined && entry.node.data === entry.applied)
          entry.node.data = entry.raw;
      }
    delete world.__nitrogenBrowserTranslation;
  } else {
    for (const entry of state.groups[index]) {
      const { node, raw } = entry;
      if (!node.isConnected || node.data !== raw || node.parentElement?.isContentEditable) continue;
      entry.applied = raw.replace(raw.trim(), () => value);
      node.data = entry.applied;
    }
  }
  return true;
}
export default function execute<Args extends PageArgs>(
  wc: WebContents,
  ...args: Args
): Promise<Args[0] extends "scan" ? string[] : boolean> {
  return wc.executeJavaScriptInIsolatedWorld(1012, [
    {
      code: "(" + page.toString() + ")(..." + JSON.stringify(args) + ")",
    },
  ]);
}
