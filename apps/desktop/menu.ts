import { BrowserWindow, Menu, MenuItem, type MenuItemConstructorOptions } from "electron";
import { containerNames, panelNames } from "@sumi/shared/chrome.ts";
import type { Extensions } from "@sumi/shared/extensions";
import type { MenuAction } from "@sumi/shared/model";
import type { ShellWindow } from "@sumi/tabs";

const containerKeys = Object.keys(containerNames) as (keyof typeof containerNames)[];

function item(action: MenuAction, label: string, accelerator?: string): MenuItemConstructorOptions {
  return {
    id: action,
    label,
    accelerator,
    click(_, win) {
      if (!(win instanceof BrowserWindow)) return;
      if (action === "address" || action === "newTab") win.webContents.focus();
      win.webContents.send("menu", action);
    },
  };
}

export function installMenu(newWindow: () => Promise<BrowserWindow>, extensions: Extensions) {
  const panels = (Object.keys(panelNames) as (keyof typeof panelNames)[])
    .filter((id) => extensions[id])
    .map((id) => item(panelNames[id], panelNames[id]));
  const navigation: MenuItemConstructorOptions[] = [
    item("back", "戻る", "Cmd+["),
    item("forward", "進む", "Cmd+]"),
    item("address", "アドレスバーを選択", "Cmd+L"),
  ];
  if (extensions.containers) {
    navigation.push({
      label: "コンテナ",
      submenu: containerKeys.map((key) => ({
        ...item(key, containerNames[key]),
        type: "radio" as const,
      })),
    });
  }
  if (extensions.bookmarks) {
    navigation.push(
      { type: "separator" },
      { ...item("book", "ブックマークを切り替える", "Cmd+D"), type: "checkbox" },
    );
  }
  const menu = Menu.buildFromTemplate([
    { role: "appMenu" },
    {
      label: "ファイル",
      submenu: [
        item("newTab", "新しいタブ", "Cmd+T"),
        { label: "新しいウィンドウ", accelerator: "Cmd+N", click: newWindow },
        { type: "separator" },
        item("closeTab", "タブを閉じる", "Cmd+W"),
        { role: "close", label: "ウィンドウを閉じる", accelerator: "Cmd+Shift+W" },
      ],
    },
    { role: "editMenu", id: "edit" },
    {
      label: "表示",
      submenu: [
        item("sidebar", "サイドバーを隠す", "Cmd+Ctrl+S"),
        ...panels,
        { type: "separator" },
        item("reload", "ページを再読み込み", "Cmd+R"),
        ...(extensions.translate
          ? [{ ...item("translate", "ページ翻訳"), type: "checkbox" as const }]
          : []),
        { type: "separator" },
        { role: "togglefullscreen" },
      ],
    },
    { label: "移動", submenu: navigation },
    { role: "windowMenu" },
  ]);
  if (extensions["find-in-page"]) {
    const edit = menu.getMenuItemById("edit")!.submenu!;
    edit.append(new MenuItem({ type: "separator" }));
    edit.append(new MenuItem(item("find", "ページ内を検索…", "Cmd+F")));
    edit.append(new MenuItem(item("findNext", "次を検索", "Cmd+G")));
    edit.append(new MenuItem(item("findPrevious", "前を検索", "Cmd+Shift+G")));
  }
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
  if (extensions["find-in-page"]) {
    command("find").enabled = !!tab;
    command("findNext").enabled = !!tab?.find;
    command("findPrevious").enabled = !!tab?.find;
  }
  if (extensions.translate) {
    command("translate").enabled = !!tab;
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
