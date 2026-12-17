import { dialog } from "electron";
import type { LiveTab } from "@nitrogen-browser/tabs";
import type { Context, ExtensionHost } from "./extensions.ts";

// Separate from the site's world, Electron preload and translation (1012).
export const pipWorld = 1013;

export async function togglePip(tab: LiveTab, context: boolean) {
  const wc = tab.v?.webContents;
  if (!wc || tab.owner.current !== tab || !tab.video) return;
  // Only a browser command confers the transient activation required by Chromium.
  const frame = wc.mainFrame;
  try {
    if (
      await wc.executeJavaScriptInIsolatedWorld(
        pipWorld,
        [
          {
            code: context
              ? "nitrogenBrowserVideo.toggle(true)"
              : "nitrogenBrowserVideo.toggle(false)",
          },
        ],
        true,
      )
    )
      return;
  } catch (error) {
    if (wc.isDestroyed() || frame !== wc.mainFrame || !tab.video) return;
    console.error("PiP:", error);
  }
  if (tab.owner.current === tab && !tab.owner.isDestroyed())
    await dialog.showMessageBox(tab.owner, {
      type: "error",
      message: "この動画をピクチャ・イン・ピクチャで表示できません。",
    });
}

export function activatePip(host: ExtensionHost, sendTo: Context["sendTo"]) {
  host.command("pip", (win, id) => {
    const tab = win.current;
    if (tab && tab.id === id) return togglePip(tab, false);
  });
  host.watch((tab, wc) => {
    tab.video = undefined;
    wc.on("did-navigate", () => {
      tab.video = undefined;
    });
    wc.ipc.on("video-state", (event, state) => {
      if (
        wc !== tab.v?.webContents ||
        event.senderFrame !== wc.mainFrame ||
        (state !== "ready" && state !== "pip" && state !== undefined)
      )
        return;
      if (tab.video === state) return;
      tab.video = state;
      sendTo(tab.owner);
    });
  });
}
