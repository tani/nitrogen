import { app, ipcMain } from "electron";
import path from "node:path";
import * as idle from "@nitrogen-browser/tabs/rest.ts";
import * as favicon from "@nitrogen-browser/tabs/iconLoader";
import { loadContent, type Content } from "./content.ts";
import { activateLibrary } from "./library.ts";
import { activateFind } from "./find.ts";
import { activateHistory } from "./history.ts";
import { activateShare } from "./share.ts";
import { activatePip } from "./pip.ts";
import type { Context, ExtensionHost } from "./extensions.ts";

export async function activate(host: ExtensionHost, ctx: Context) {
  const { enabled, send, sendTo, tabs } = ctx;
  if (enabled["find-in-page"]) activateFind(host, sendTo);
  if (enabled.history) activateHistory(host, ctx);
  if (enabled.share) activateShare(host);
  if (enabled.pip) activatePip(host, sendTo);
  if (enabled.zoom) {
    const levels = [25, 33, 50, 67, 75, 80, 90, 100, 110, 125, 150, 175, 200, 250, 300, 400, 500];
    function zoom(tab: Context["tabs"][number] | undefined, direction: number) {
      const wc = tab?.v?.webContents;
      if (!wc) return;
      const current = Math.round(wc.getZoomFactor() * 100);
      const next =
        direction > 0
          ? levels.find((n) => n > current)
          : direction < 0
            ? levels.findLast((n) => n < current)
            : 100;
      if (next) wc.setZoomFactor(next / 100);
      send();
    }
    host.command("zoomIn", (win) => zoom(win.current, 1));
    host.command("zoomOut", (win) => zoom(win.current, -1));
    host.command("zoomReset", (win) => zoom(win.current, 0));
    host.watch((tab, wc) =>
      wc.on("zoom-changed", (_, direction) => zoom(tab, direction === "in" ? 1 : -1)),
    );
  }
  if (enabled["tab-sleep"]) {
    ipcMain.on("page-edited", (event) => {
      const tab = tabs.find((t) => t.v?.webContents === event.sender);
      if (tab) tab.dirty = true;
    });
    host.watch((tab, wc) => {
      tab.dirty = false;
      wc.on("did-navigate", () => {
        tab.dirty = false;
      });
    });
    host.afterLayout = () => {
      for (const tab of tabs) idle.updateIdle(tab);
    };
    host.command("rest", (win) => {
      for (const tab of tabs) if (tab.owner === win) idle.rest(tab);
      send();
    });
    setInterval(() => {
      if (idle.sweep(tabs)) send();
    }, 60_000).unref();
  }
  if (enabled.favicon) {
    host.watch((tab) => favicon.watch(tab, () => sendTo(tab.owner)));
    host.command(
      "favicon",
      (win, id, version) =>
        tabs.find((t) => t.owner === win && t.id === id && t.iconVersion === version)?.favicon,
    );
  }
  if (enabled.translate) {
    const translator = await import("@nitrogen-browser/translate");
    host.watch((tab, wc) => translator.watch(tab, wc, send));
    host.command("translate", async ({ current }, id) => {
      const wc = current?.v?.webContents;
      if (current?.id === id && wc && /^https?:/.test(wc.getURL()))
        await translator.toggle(current, send, path.join(import.meta.dirname, "worker.mjs"));
    });
  }
  const source = app.commandLine.getSwitchValue("nitrogen-browser-chrome-extension");
  if (enabled["chrome-extensions"] && source) {
    const { loadChrome } = await import("./chrome.ts");
    await loadChrome(source);
  }
  const content = await loadContent(enabled);
  if (enabled.containers && (enabled.scrollbars || enabled["ad-hiding"]))
    host.watch((tab, wc) => content.watch(wc, tab.c));
  if (enabled.adblock) await activateAds(host, ctx, content);
  await activateLibrary(host, ctx);
}

async function activateAds(host: ExtensionHost, { send, windows }: Context, content: Content) {
  const ads = await import("@nitrogen-browser/ads");
  host.shield = true;
  host.filter = (details, reply) => {
    if (!host.shield) return reply({});
    ads.engine.onBeforeRequest(details, (result) => {
      if (result.cancel || result.redirectURL) {
        host.blocked++;
        for (const win of windows) win.webContents.send("count", host.blocked);
      }
      reply(result);
    });
  };
  host.command("shield", async (win) => {
    host.shield = !host.shield;
    await content.setShield(host.shield);
    win.current?.v?.webContents.reload();
    send();
  });
  host.afterStartup = () =>
    ads.update(path.join(app.getPath("userData"), "full.bin"), () => {
      host.mode = "Full";
      send();
    });
}
