import { clipboard, Menu, type MenuItemConstructorOptions, type WebContents } from "electron";
import { commands, type Action } from "@nitrogen-browser/shared/commands.ts";
import type { LiveTab, ShellWindow } from "@nitrogen-browser/tabs";
import type { shortcuts } from "./shortcuts.ts";
import type { Extensions } from "@nitrogen-browser/shared/extensions.ts";
import { shareableURL } from "@nitrogen-browser/shared";
import { share } from "./share.ts";
import { togglePip } from "./pip.ts";

export function pageMenu(
  wc: WebContents,
  owner: () => ShellWindow,
  keys: ReturnType<typeof shortcuts>,
  tab?: LiveTab,
  openLink?: (link: string) => void,
  enabled?: Extensions,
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
      const url = enabled?.share && shareableURL(p.linkURL);
      if (url) add("リンクを共有…", () => share(win, { url }));
    }
    if (
      tab?.video &&
      enabled?.pip &&
      p.mediaType === "video" &&
      p.frame === wc.mainFrame &&
      (p.mediaFlags.canShowPictureInPicture || p.mediaFlags.isShowingPictureInPicture)
    ) {
      const label = p.mediaFlags.isShowingPictureInPicture
        ? "ピクチャ・イン・ピクチャを終了"
        : commands.pip.label;
      add(label, () => togglePip(tab, true));
    }
    if (tab && p.hasImageContents) {
      add("画像をコピー", () => wc.copyImageAt(p.x, p.y));
      if (p.srcURL) add("画像のアドレスをコピー", () => clipboard.writeText(p.srcURL));
      if (enabled?.downloads && /^(https?:|blob:|data:image\/)/i.test(p.srcURL))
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
      if (enabled?.share && !p.isEditable && p.selectionText && flags.canCopy)
        add("選択したテキストを共有…", () => share(win, { text: p.selectionText }));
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
      if (enabled?.share) action("share");
      action("selectAll");
      if (enabled?.downloads) {
        items.push({ type: "separator" });
        action("savePage");
        action("pdf");
        action("print");
      }
    }
    if (items.length) Menu.buildFromTemplate(items).popup({ window: win });
  });
}
