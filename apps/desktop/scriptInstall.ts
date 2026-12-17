import type { Registry } from "@nitrogen-browser/scripts";
import { scriptLink, scriptSource } from "@nitrogen-browser/scripts/discovery.ts";
import type { Context, ExtensionHost } from "./extensions.ts";

export function activateScriptInstall(
  host: ExtensionHost,
  { db, save, sendTo }: Context,
  manager: Registry,
) {
  // Keep the reviewed text immutable and out of routine shell state broadcasts.
  const sources = new WeakMap<Electron.WebContents, string>();
  let serial = 0;
  host.watch((tab, wc) => {
    if (tab.c === "private") return;
    tab.scriptPreview = undefined;
    wc.on("did-navigate", () => {
      if (tab.v?.webContents !== wc || !tab.scriptPreview) return;
      sources.delete(wc);
      tab.scriptPreview = undefined;
      if (tab.owner.current === tab) tab.v.setVisible(true);
    });
    wc.ipc.on("userscript-found", (event, link, code) => {
      if (
        tab.v?.webContents !== wc ||
        event.senderFrame !== wc.mainFrame ||
        link !== wc.getURL() ||
        !scriptLink(link) ||
        !scriptSource(code) ||
        sources.has(wc)
      )
        return;
      sources.set(wc, code);
      tab.scriptPreview = ++serial;
      tab.find?.clear();
      tab.v.setVisible(false);
      if (tab.owner.current === tab) tab.owner.webContents.focus();
      sendTo(tab.owner);
    });
  });
  host.command("scriptPreview", (win, token, action) => {
    const tab = win.current;
    const wc = tab?.v?.webContents;
    if (
      !tab ||
      !wc ||
      !tab.scriptPreview ||
      tab.scriptPreview !== token ||
      tab.failure ||
      wc.getURL() !== tab.u
    )
      return;
    const code = sources.get(wc);
    if (!code) return;
    if (action === "source") return code;
    if (action === "install" && !db.scripts.some((s) => s.code === code)) {
      manager.store(db.scripts, { name: "", pattern: "", code });
      save();
    } else if (action === "cancel") {
      sources.delete(wc);
      tab.scriptPreview = undefined;
      tab.v!.setVisible(true);
      wc.focus();
      sendTo(win);
    }
  });
}
