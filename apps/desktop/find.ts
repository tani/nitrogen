import { positionPage, type LiveTab } from "@nitrogen-browser/tabs";
import type { Context, ExtensionHost } from "./extensions.ts";

export function activateFind(host: ExtensionHost, sendTo: Context["sendTo"]) {
  function close(tab: LiveTab) {
    if (!tab.find) return;
    tab.find.clear();
    positionPage(tab.owner, tab);
    sendTo(tab.owner);
  }

  host.command("find", (win, id, action) => {
    const tab = win.current;
    const wc = tab?.v?.webContents;
    if (!tab || tab.id !== id || !wc) return;
    if (action === "open") {
      if (!tab.find) {
        tab.find = {
          focus: 0,
          text: "",
          clear() {
            delete tab.find;
            if (this.text && !wc.isDestroyed()) wc.stopFindInPage("clearSelection");
          },
        };
        positionPage(win, tab);
      }
      tab.find.focus++;
      win.webContents.focus();
      sendTo(win);
      return;
    }
    const find = tab.find;
    if (!find) return;
    if (action === "close") {
      close(tab);
      wc.focus();
      return;
    }
    const step = action === "next" || action === "previous";
    if (!step) {
      if (typeof action?.text !== "string") throw Error("Invalid find text");
      find.text = action.text;
      if (!find.text) {
        delete find.request;
        wc.stopFindInPage("clearSelection");
        return;
      }
    }
    if (find.text) {
      // Electron's findNext starts a new session; stepping continues the existing one.
      find.request = wc.findInPage(find.text, { findNext: !step, forward: action !== "previous" });
    }
  });

  host.watch((tab, wc) => {
    wc.on("found-in-page", (_, result) => {
      if (
        !result.finalUpdate ||
        tab.find?.request !== result.requestId ||
        tab.owner.current !== tab
      )
        return;
      tab.owner.webContents.send("find-result", tab.id, result.activeMatchOrdinal, result.matches);
    });
    wc.on("did-navigate", () => close(tab));
  });
}
