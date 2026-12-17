import { clipboard, dialog, Menu, ShareMenu, shell } from "electron";
import type { ShellWindow } from "@nitrogen-browser/tabs";
import type { ExtensionHost } from "./extensions.ts";

export function shareableURL(value: string) {
  const url = URL.parse(value);
  if (!url || url.username || url.password || !["https:", "http:"].includes(url.protocol)) return;
  return url.href;
}

// Only the main process constructs the payload. Do not forward paths or a renderer-supplied URL.
export function share(
  win: ShellWindow,
  item: { url: string } | { text: string },
  point?: Electron.Point,
) {
  const menu =
    process.platform === "darwin"
      ? new ShareMenu("url" in item ? { urls: [item.url] } : { texts: [item.text] })
      : sharingOptions(win, item);
  const dismiss = () => menu.closePopup(win);
  win.once("hide", dismiss);
  win.once("close", dismiss);
  menu.popup({
    window: win,
    ...point,
    callback() {
      win.off("hide", dismiss);
      win.off("close", dismiss);
    },
  });
}

function sharingOptions(win: ShellWindow, item: { url: string } | { text: string }) {
  const content = "url" in item ? item.url : item.text;
  const mail = `mailto:?body=${encodeURIComponent(content.toWellFormed())}`;
  return Menu.buildFromTemplate([
    {
      label: "url" in item ? "リンクをコピー" : "テキストをコピー",
      click: () => clipboard.writeText(content),
    },
    {
      label: "メールで送信…",
      enabled: mail.length <= 2048,
      async click() {
        try {
          await shell.openExternal(mail);
        } catch {
          if (!win.isDestroyed())
            await dialog.showMessageBox(win, {
              type: "error",
              message: "メールアプリを開けませんでした。",
            });
        }
      },
    },
  ]);
}

export function activateShare(host: ExtensionHost) {
  host.command("share", (win, id, point) => {
    const tab = win.current;
    const wc = tab?.v?.webContents;
    if (!tab || tab.id !== id || tab.failure || !wc) return;
    if (!Number.isSafeInteger(point?.x) || !Number.isSafeInteger(point?.y))
      throw Error("Invalid share position");
    const url = shareableURL(wc.getURL());
    if (!url) throw Error("このページは共有できません。");
    const zoom = win.webContents.getZoomFactor();
    share(win, { url }, { x: Math.round(point.x * zoom), y: Math.round(point.y * zoom) });
  });
}
