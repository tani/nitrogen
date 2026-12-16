import { app, type WebContents } from "electron";
import { positionPage, type LiveTab, type ShellWindow } from "@sumi/tabs";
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

  // Handle shortcuts before a focused web page can consume them.
  function shortcuts(wc: WebContents, current: () => LiveTab | undefined) {
    wc.on("before-input-event", (event, input) => {
      if (input.type !== "keyDown" || input.isComposing) return;
      const tab = current();
      if (!tab) return;
      if (input.key === "Escape" && tab.find && wc === tab.v?.webContents) {
        event.preventDefault();
        close(tab);
        return;
      }
      const primary =
        process.platform === "darwin" ? input.meta && !input.control : input.control && !input.meta;
      if (!primary || input.alt) return;
      const key = input.key.toLowerCase();
      if (key !== "g" && (key !== "f" || input.shift)) return;
      event.preventDefault();
      const action = key === "f" ? "find" : input.shift ? "findPrevious" : "findNext";
      tab.owner.webContents.send("menu", action);
    });
  }
  app.on("browser-window-created", (_, win: ShellWindow) =>
    shortcuts(win.webContents, () => win.current),
  );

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
    shortcuts(wc, () => (tab.owner.current === tab ? tab : undefined));
  });
}
