import { app, BrowserWindow, ipcMain, Menu, dialog, systemPreferences } from "electron";
import fs from "node:fs";
import path from "node:path";
import { tmpdir } from "node:os";
import { url } from "@sumi/shared";
import { stack, type LiveTab, type ShellWindow } from "@sumi/tabs";
import { extensionSet } from "@sumi/shared/extensions.ts";
import * as policy from "@sumi/tabs/policy.ts";
import { activate } from "./builtins.ts";
import { ExtensionHost } from "./extensions.ts";
import { tabFeatures } from "./tabFeatures.ts";
import windowGroup from "./windows.ts";
import createPages from "./pages.ts";
import type { Library } from "./types.ts";
import { showTabMenu } from "./tabMenu.ts";
import { installMenu, updateMenu } from "./menu.ts";
import type { Flag } from "@sumi/shared/model";
const bench = process.argv.includes("--bench");
const smoke = bench || process.argv.includes("--smoke");

if (smoke) app.setPath("userData", fs.mkdtempSync(path.join(tmpdir(), "sumi-")));
const file = path.join(app.getPath("userData"), "library.json");
const db: Library = fs.existsSync(file)
  ? JSON.parse(fs.readFileSync(file, "utf8"))
  : { books: [], scripts: [], feeds: [] };
const disable = "disable-sumi-extensions";
const enabled = extensionSet(
  app.commandLine.hasSwitch(disable) ? app.commandLine.getSwitchValue(disable) || "*" : "",
);
const shellFeatures = `--sumi-features=${JSON.stringify(enabled)}`;
// See microsoft/vscode src/mainImpl.ts. Keep command-line overrides.
const features = app.commandLine.getSwitchValue("enable-features").split(",").filter(Boolean);
for (const feature of [
  "NetAdapterMaxBufSizeFeature:NetAdapterMaxBufSize/8192",
  "UpdateCompositorMemoryPolicyOnScreenChange",
]) {
  if (!features.some((f) => f.split(":")[0] === feature.split(":")[0])) features.push(feature);
}
app.commandLine.appendSwitch("enable-features", features.join(","));
const tabs: LiveTab[] = [];
const group = windowGroup(tabs);
const host = new ExtensionHost();
const context = { enabled, db, tabs, windows: group.windows, smoke, send, sendTo, save };
const featuresForTabs = tabFeatures(context);
const { saveTabs } = featuresForTabs;
const { open, create, visit, block, layout } = createPages({
  tabs,
  group,
  send,
  host,
  enabled,
  saveTabs,
});
let scheduled = false;
function send() {
  if (scheduled) return;
  scheduled = true;
  setImmediate(() => {
    scheduled = false;
    for (const win of group.windows) sendTo(win);
  });
}
function sendTo(win: ShellWindow) {
  if (win.isDestroyed()) return;
  if (process.platform === "darwin") updateMenu(win, db.books, enabled);
  const history = win.current?.v?.webContents.navigationHistory;
  win.webContents.send("state", {
    books: enabled.bookmarks ? db.books : [],
    feeds: enabled.rss ? db.feeds : [],
    scripts: enabled.userscripts ? db.scripts : [],
    pub: host.pub,
    blocked: host.blocked,
    mode: host.mode,
    shield: host.shield,
    windowCount: group.windows.size,
    sidebarHidden: !!win.sidebarHidden,
    canGoBack: history?.canGoBack() ?? false,
    canGoForward: history?.canGoForward() ?? false,
    active: win.current?.id,
    findFocus: win.current?.find?.focus,
    tabs: group
      .local(win)
      .map(
        ({
          id,
          title,
          u,
          c,
          v,
          translation,
          sleepEnabled,
          iconVersion,
          locked,
          protected: guard,
          persistent,
          recycle,
          notice,
        }) => ({
          sleeping: !v,
          translation,
          sleepEnabled,
          iconVersion,
          locked,
          protected: guard,
          persistent,
          recycle,
          notice,
          id,
          title,
          u,
          c,
          group: enabled["tab-stacks"] ? stack(u) : "",
        }),
      ),
  });
}
function save() {
  fs.writeFileSync(file + ".tmp", JSON.stringify(db));
  fs.renameSync(file + ".tmp", file);
  send();
}
ipcMain.handle("run", async (e, op, x, y) => {
  const win = [...group.windows].find((win) => win.webContents === e.sender);
  // A favicon request can arrive while the old window is being torn down.
  if (!win || e.senderFrame !== win.webContents.mainFrame) {
    if (op === "favicon") return;
    throw Error("Denied");
  }
  const active = win.current,
    wc = active?.v?.webContents;
  switch (op) {
    case "container":
      if (!enabled.containers || !["personal", "work", "private"].includes(x))
        throw Error("Unavailable container");
      win.selectedContainer = x;
      updateMenu(win, db.books, enabled);
      return;
    case "sidebar":
      win.sidebarHidden = !win.sidebarHidden;
      break;
    case "window":
      await newWindow();
      break;
    case "merge":
      if (
        [...group.windows].some((src) => src !== win && src.scriptDirty) &&
        dialog.showMessageBoxSync(win, {
          type: "warning",
          message: "別ウィンドウに未保存のスクリプトがあります。",
          detail:
            "集めると、その編集内容は破棄されます。残す場合はキャンセルして保存してください。",
          buttons: ["キャンセル", "破棄して集める"],
          defaultId: 0,
          cancelId: 0,
        }) !== 1
      )
        return;
      group.merge(win);
      break;
    case "init":
      send();
      return;
    case "detach":
    case "policy":
    case "tabMenu": {
      const t = group.local(win).find((a) => a.id === x);
      if (!t) return;
      const owned = () => t.owner === win && tabs.includes(t);
      const change = (key: Flag | "app") => {
        if (!owned()) return;
        featuresForTabs.change(t, key);
      };
      const detach = async () => {
        if (!owned()) return;
        const dest = await newWindow();
        if (!group.windows.has(dest)) return;
        if (!owned()) {
          dest.destroy();
          return;
        }
        group.move(t, dest);
        group.select(dest, t);
        group.focus(dest);
        layout();
      };
      if (op === "detach") return detach();
      if (op === "policy") return change(y);
      return showTabMenu(t, y, change, detach, enabled);
    }
    case "new":
      open(win, x, y);
      break;
    case "go":
      if (active && active.c === y) {
        const u = url(x);
        if (!policy.allowed(active, u)) {
          block(active, u);
          return;
        }
        const reuse = policy.target(tabs, y, u);
        if (reuse) visit(reuse, u);
        else wc?.loadURL(u).catch(() => {});
      } else open(win, x, y);
      break;
    case "show":
      group.select(
        win,
        x === "recent" ? group.recent(win) : tabs.find((t) => t.owner === win && t.id === x),
      );
      break;
    case "close": {
      const i = tabs.findIndex((t) => t.id === x);
      if (i < 0 || tabs[i].owner !== win || tabs[i].protected) return;
      const [t] = tabs.splice(i, 1);
      if (t.v) {
        win.contentView.removeChildView(t.v);
        t.v.webContents.close();
      }
      if (active === t) group.select(win, group.recent(win));
      saveTabs();
      break;
    }
    case "back":
    case "forward": {
      if (!active || !wc) return;
      const h = wc.navigationHistory,
        step = op === "back" ? -1 : 1;
      if (!h.canGoToOffset(step)) return;
      const dest = h.getEntryAtIndex(h.getActiveIndex() + step)?.url;
      if (!dest || !policy.allowed(active, dest)) return block(active, dest ?? "");
      h.goToOffset(step);
      break;
    }
    case "reload":
      wc?.reload();
      break;
    default:
      return host.run(win, op, x, y);
  }
  layout();
});
async function newWindow() {
  const win: ShellWindow = new BrowserWindow({
    width: 1230,
    height: 810,
    minWidth: 850,
    minHeight: 550,
    ...(process.platform === "darwin" && {
      titleBarStyle: "hiddenInset" as const,
      trafficLightPosition: { x: 23, y: 24 },
      vibrancy: "sidebar" as const,
      backgroundColor: "#00000000",
    }),
    webPreferences: {
      preload: path.join(import.meta.dirname, "preload.js"),
      additionalArguments: [shellFeatures],
      spellcheck: false,
      v8CacheOptions: "bypassHeatCheck",
      sandbox: true,
    },
  });
  win.webContents.on("will-navigate", (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  if (process.platform === "darwin") {
    const appearance = () => {
      win.webContents.send("appearance", win.isFocused(), systemPreferences.getAccentColor());
      updateMenu(win, db.books, enabled);
    };
    win.on("focus", appearance);
    win.on("blur", appearance);
    win.webContents.on("did-finish-load", appearance);
  }
  win.on("close", (event) => {
    if (
      win.scriptDirty &&
      dialog.showMessageBoxSync(win, {
        type: "warning",
        message: "スクリプトの変更を破棄しますか？",
        detail: "このウィンドウを閉じると、保存していない変更は失われます。",
        buttons: ["キャンセル", "変更を破棄"],
        defaultId: 0,
        cancelId: 0,
      }) !== 1
    )
      event.preventDefault();
  });
  group.register(win, send);
  try {
    await win.loadFile(path.join(import.meta.dirname, "../apps/ui/dist/index.html"));
  } catch (e) {
    if (!win.isDestroyed()) win.destroy();
    throw e;
  }
  send();
  return win;
}
app.on("window-all-closed", () => app.quit());
if (!smoke && !app.requestSingleInstanceLock()) app.quit();
else
  app
    .whenReady()
    .then(async () => {
      await activate(host, context);
      if (process.platform === "darwin") installMenu(newWindow, enabled);
      else Menu.setApplicationMenu(null);
      app.on("second-instance", () => newWindow());
      const win = await newWindow();
      featuresForTabs.restore(create.bind(null, win));
      send();
      if (smoke) {
        const run = bench ? await import("../../tools/bench.ts") : await import("./smoke.ts");
        await run.default(win, open.bind(null, win), tabs, db, (await import("@sumi/ads")).engine);
        app.exit(0);
      } else host.afterStartup?.();
    })
    .catch((error) => {
      console.error(error);
      app.exit(1);
    });
