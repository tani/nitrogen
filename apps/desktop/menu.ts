import { BrowserWindow, Menu, type MenuItemConstructorOptions } from "electron";
import { containerNames, panelNames } from "@sumi/shared/chrome.ts";
import type { MenuAction } from "@sumi/shared/model";
import type { ShellWindow } from "@sumi/tabs";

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

export function installMenu(newWindow: () => Promise<BrowserWindow>) {
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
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
      { role: "editMenu" },
      {
        label: "表示",
        submenu: [
          item("sidebar", "サイドバーを隠す", "Cmd+Ctrl+S"),
          ...panelNames.map((name) => item(name, name)),
          { type: "separator" },
          item("reload", "ページを再読み込み", "Cmd+R"),
          { ...item("translate", "ページ翻訳"), type: "checkbox" },
          { type: "separator" },
          { role: "togglefullscreen" },
        ],
      },
      {
        label: "移動",
        submenu: [
          item("back", "戻る", "Cmd+["),
          item("forward", "進む", "Cmd+]"),
          item("address", "アドレスバーを選択", "Cmd+L"),
          {
            label: "コンテナ",
            submenu: (Object.keys(containerNames) as (keyof typeof containerNames)[]).map(
              (key) => ({
                ...item(key, containerNames[key]),
                type: "radio" as const,
              }),
            ),
          },
          { type: "separator" },
          { ...item("book", "ブックマークを切り替える", "Cmd+D"), type: "checkbox" },
        ],
      },
      { role: "windowMenu" },
    ]),
  );
}

// macOS shares one application menu between all windows.
export function updateMenu(win: ShellWindow, books: string[]) {
  const menu = Menu.getApplicationMenu();
  if (!menu || !win.isFocused()) return;
  const tab = win.current;
  const history = tab?.v?.webContents.navigationHistory;
  const command = (id: MenuAction) => menu.getMenuItemById(id)!;
  command("sidebar").label = win.sidebarHidden ? "サイドバーを表示" : "サイドバーを隠す";
  command("closeTab").enabled = !tab?.protected;
  command("back").enabled = history?.canGoBack() ?? false;
  command("forward").enabled = history?.canGoForward() ?? false;
  command("reload").enabled = !!tab;
  command("translate").enabled = !!tab;
  command("translate").checked = !!tab?.translation;
  command("book").enabled = !!tab;
  command("book").checked = !!tab && books.includes(tab.u);
  command(win.selectedContainer ?? "personal").checked = true;
}
