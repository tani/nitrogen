import { BrowserWindow, Menu, MenuItem, type MenuItemConstructorOptions } from "electron";
import { containerNames, hasPreview } from "@nitrogen-browser/shared/chrome.ts";
import { commands, available, type Action } from "@nitrogen-browser/shared/commands.ts";
import type { Extensions } from "@nitrogen-browser/shared/extensions";
import type { MenuAction } from "@nitrogen-browser/shared/model";
import type { ShellWindow } from "@nitrogen-browser/tabs";

const containerKeys = Object.keys(containerNames) as (keyof typeof containerNames)[];

export function installMenu(
  extensions: Extensions,
  key: (id: Action) => string,
  invoke: (win: ShellWindow, id: MenuAction) => void,
) {
  function item(id: Action): MenuItemConstructorOptions {
    return {
      id,
      label: commands[id].label,
      accelerator: key(id).replace("+Arrow", "+") || undefined,
      click(_, win) {
        if (win instanceof BrowserWindow) invoke(win, id);
      },
    };
  }
  const items = (...ids: Action[]) => ids.filter((id) => available(id, extensions)).map(item);
  const separator = { type: "separator" } as const;
  const navigation = items("back", "forward", "address", "site");
  if (extensions.containers) {
    navigation.push({
      label: "コンテナ",
      submenu: containerKeys.map((id) => ({
        ...item(id),
        label: containerNames[id],
        type: "radio" as const,
      })),
    });
  }
  if (extensions.bookmarks) navigation.push(separator, { ...item("book"), type: "checkbox" });
  navigation.push(...items("subscribeFeed"));
  const edit = [
    ...items("undo", "redo"),
    separator,
    ...items("cut", "copy", "paste", "pasteAndMatchStyle", "selectAll"),
  ];
  if (extensions["find-in-page"])
    edit.push(separator, ...items("find", "findNext", "findPrevious"));
  const menu = Menu.buildFromTemplate([
    { role: "appMenu" },
    {
      label: "ファイル",
      submenu: [
        ...items("newTab", "window", "reopen"),
        separator,
        ...items("closeTab", "closeWindow"),
        ...items("share"),
        ...(extensions.downloads ? [separator, ...items("savePage", "pdf", "print")] : []),
      ],
    },
    { label: "編集", submenu: edit },
    {
      label: "表示",
      submenu: [
        ...items("sidebar", "bookmarks", "rss", "userscripts", "nostr", "history", "downloads"),
        separator,
        ...items("reload", "hardReload"),
        key("stop") === "Escape" ? { ...item("stop"), accelerator: undefined } : item("stop"),
        ...(extensions.translate ? [{ ...item("translate"), type: "checkbox" as const }] : []),
        separator,
        ...items("zoomIn", "zoomOut", "zoomReset", "pip", "fullscreen"),
      ],
    },
    { label: "移動", submenu: navigation },
    {
      label: "タブ",
      submenu: [
        ...items("previousTab", "nextTab"),
        {
          label: "タブを選択",
          submenu: items("tab1", "tab2", "tab3", "tab4", "tab5", "tab6", "tab7", "tab8", "tab9"),
        },
        separator,
        ...items("duplicate", "mute", "closeOthers", "closeRight", "merge"),
      ],
    },
    { role: "windowMenu" },
  ]);
  menu.items[0].submenu!.insert(2, new MenuItem(item("settings")));
  Menu.setApplicationMenu(menu);
}

// macOS shares one application menu between all windows.
export function updateMenu(win: ShellWindow, books: string[], extensions: Extensions) {
  const menu = Menu.getApplicationMenu();
  // A single window owns the menu even before macOS delivers its first focus event.
  if (!menu || (!win.isFocused() && BrowserWindow.getAllWindows().length !== 1)) return;
  const tab = win.current;
  const history = tab?.v?.webContents.navigationHistory;
  const command = (id: MenuAction) => menu.getMenuItemById(id)!;
  command("sidebar").label = win.sidebarHidden ? "サイドバーを表示" : "サイドバーを隠す";
  command("closeTab").enabled = !extensions["tab-policies"] || !tab?.protected;
  command("back").enabled = history?.canGoBack() ?? false;
  command("forward").enabled = history?.canGoForward() ?? false;
  command("reload").enabled = !!tab;
  for (const id of [
    "hardReload",
    "site",
    "duplicate",
    "mute",
    "closeOthers",
    "closeRight",
    "print",
    "pdf",
    "savePage",
    "zoomIn",
    "zoomOut",
    "zoomReset",
  ] as const) {
    if (available(id, extensions)) command(id).enabled = !!tab;
  }
  command("stop").enabled = !!tab?.loading;
  if (extensions.share) command("share").enabled = !!tab && !tab.failure;
  if (extensions.rss) command("subscribeFeed").enabled = !!tab?.feed && !tab.failure;
  if (extensions.pip) {
    command("pip").enabled = !!tab?.video;
    command("pip").label =
      tab?.video === "pip" ? "ピクチャ・イン・ピクチャを終了" : commands.pip.label;
  }
  if (extensions["find-in-page"]) {
    command("find").enabled = !!tab && !hasPreview(tab);
    command("findNext").enabled = !!tab?.find;
    command("findPrevious").enabled = !!tab?.find;
  }
  if (extensions.translate) {
    command("translate").enabled = !!tab && !hasPreview(tab);
    command("translate").checked = !!tab?.translation;
  }
  if (extensions.bookmarks) {
    command("book").enabled = !!tab;
    command("book").checked = !!tab && books.includes(tab.u);
  }
  if (!extensions.containers) return;
  const selected = tab?.c ?? win.selectedContainer ?? "personal";
  for (const key of containerKeys) {
    const label = containerNames[key] + (tab && key !== selected ? "で開く" : "");
    if (command(key).label !== label) command(key).label = label;
  }
  command(selected).checked = true;
}
