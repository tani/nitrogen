import { Menu, type MenuItemConstructorOptions } from "electron";
import type { LiveTab, ShellWindow } from "@sumi/tabs";
import type { Extensions } from "@sumi/shared/extensions";
import type { Flag } from "@sumi/shared/model";

const options = [
  ["locked", "別ドメインへの移動禁止"],
  ["protected", "閉じる操作を禁止"],
  ["persistent", "起動時に復元"],
  ["recycle", "同じホストで再利用"],
  ["sleepEnabled", "自動休止（30分）"],
] as const;

export const openMenus = new WeakMap<ShellWindow, Menu>();

export function showTabMenu(
  tab: LiveTab,
  point: Electron.Point,
  change: (key: Flag | "app") => void,
  detach: () => void,
  extensions: Extensions,
) {
  const win = tab.owner;
  const items: MenuItemConstructorOptions[] = [
    { label: new URL(tab.u).hostname, enabled: false },
    { type: "separator" },
  ];
  if (extensions["tab-policies"] && tab.c !== "private") {
    items.push(
      {
        id: "app",
        label: tab.locked && tab.protected && tab.persistent ? "常駐を解除" : "常駐にする",
        click: () => change("app"),
      },
      { type: "separator" },
    );
  }
  for (const [key, label] of options) {
    if (!extensions[key === "sleepEnabled" ? "tab-sleep" : "tab-policies"]) continue;
    items.push({
      id: key,
      type: "checkbox",
      label,
      checked: tab[key],
      enabled: key !== "persistent" || tab.c !== "private",
      click: () => change(key),
    });
  }
  if (extensions["tab-policies"] || extensions["tab-sleep"]) items.push({ type: "separator" });
  items.push({ id: "detach", label: "別ウィンドウに移動", click: detach });
  openMenus.get(win)?.closePopup(win);
  const menu = Menu.buildFromTemplate(items);
  openMenus.set(win, menu);
  const zoom = win.webContents.getZoomFactor();
  menu.popup({
    window: win,
    x: Math.round(point.x * zoom),
    y: Math.round(point.y * zoom),
    callback: () => {
      if (openMenus.get(win) === menu) openMenus.delete(win);
    },
  });
}
