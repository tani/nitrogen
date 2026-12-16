import { clipboard, Menu, type MenuItemConstructorOptions, type WebContents } from "electron";
import { commands, type Action } from "@sumi/shared/commands.ts";
import type { LiveTab, ShellWindow } from "@sumi/tabs";
import type { shortcuts } from "./shortcuts.ts";

export function pageMenu(
  wc: WebContents,
  owner: () => ShellWindow,
  keys: ReturnType<typeof shortcuts>,
  tab?: LiveTab,
  openLink?: (link: string) => void,
  downloads = false,
) {
  wc.on("context-menu", (_, p) => {
    const win = owner();
    const valid = () =>
      !win.isDestroyed() &&
      !wc.isDestroyed() &&
      (!tab || (win.current === tab && tab.owner === win && tab.v?.webContents === wc));
    if (!valid()) return;
    const items: MenuItemConstructorOptions[] = [];
    function add(label: string, fn: () => void, enabled = true) {
      items.push({
        label,
        enabled,
        click() {
          if (valid()) fn();
        },
      });
    }
    function action(id: Action, enabled = true) {
      add(commands[id].label, () => keys.invoke(win, id, wc), enabled);
    }
    if (tab && p.linkURL) {
      if (/^https?:\/\//i.test(p.linkURL) && openLink)
        add("リンクを新しいタブで開く", () => openLink(p.linkURL));
      add("リンクをコピー", () => clipboard.writeText(p.linkURL));
    }
    if (tab && p.hasImageContents) {
      add("画像をコピー", () => wc.copyImageAt(p.x, p.y));
      if (p.srcURL) add("画像のアドレスをコピー", () => clipboard.writeText(p.srcURL));
      if (downloads && /^(https?:|blob:|data:image\/)/i.test(p.srcURL))
        add("画像を保存…", () => wc.downloadURL(p.srcURL));
    }
    const flags = p.editFlags;
    if (p.isEditable || p.selectionText) {
      if (items.length) items.push({ type: "separator" });
      if (p.isEditable) {
        action("undo", flags.canUndo);
        action("redo", flags.canRedo);
        items.push({ type: "separator" });
        action("cut", flags.canCut);
      }
      action("copy", flags.canCopy);
      if (p.isEditable) {
        action("paste", flags.canPaste);
        action("pasteAndMatchStyle", flags.canPaste);
      }
      action("selectAll", flags.canSelectAll);
    } else if (tab && !items.length) {
      action("back", wc.navigationHistory.canGoBack());
      action("forward", wc.navigationHistory.canGoForward());
      action(tab.loading ? "stop" : "reload");
      add("ページのアドレスをコピー", () => clipboard.writeText(wc.getURL()));
      action("selectAll");
      if (downloads) {
        items.push({ type: "separator" });
        action("savePage");
        action("pdf");
        action("print");
      }
    }
    if (items.length) Menu.buildFromTemplate(items).popup({ window: win });
  });
}
