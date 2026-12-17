import { app, BrowserWindow, ipcMain, Menu, dialog, systemPreferences } from "electron";
import fs from "node:fs";
import path from "node:path";
import { tmpdir } from "node:os";
import { url } from "@nitrogen-browser/shared";
import { stack, type LiveTab, type ShellWindow } from "@nitrogen-browser/tabs";
import { extensionSet } from "@nitrogen-browser/shared/extensions.ts";
import * as policy from "@nitrogen-browser/tabs/policy.ts";
import { activate } from "./builtins.ts";
import { ExtensionHost, type Context } from "./extensions.ts";
import { tabFeatures } from "./tabFeatures.ts";
import windowGroup from "./windows.ts";
import createPages from "./pages.ts";
import type { Library } from "./types.ts";
import { showTabMenu } from "./tabMenu.ts";
import { updateMenu } from "./menu.ts";
import { shortcuts } from "./shortcuts.ts";
import { pageMenu } from "./pageMenu.ts";
import { tabActions } from "./tabActions.ts";
import { privacy } from "./privacy.ts";
import { activateDownloads } from "./downloads.ts";
import { setupDocuments } from "./documents.ts";
import type { Flag } from "@nitrogen-browser/shared/model";
const appIcon = path.join(import.meta.dirname, "icon.png");
const bench = process.argv.includes("--bench");
const smoke = bench || process.argv.includes("--smoke");

if (smoke) app.setPath("userData", fs.mkdtempSync(path.join(tmpdir(), "nitrogen-browser-")));
else if (!app.commandLine.hasSwitch("user-data-dir") && !fs.existsSync(app.getPath("userData"))) {
  const previous = path.join(app.getPath("appData"), "sumi-browser");
  if (fs.existsSync(previous)) app.setPath("userData", previous);
}
const file = path.join(app.getPath("userData"), "library.json");
const db: Library = fs.existsSync(file)
  ? JSON.parse(fs.readFileSync(file, "utf8"))
  : { books: [], scripts: [], feeds: [] };
const disable = "disable-nitrogen-browser-extensions";
const enabled = extensionSet(
  app.commandLine.hasSwitch(disable) ? app.commandLine.getSwitchValue(disable) || "*" : "",
);
const shellFeatures = `--nitrogen-browser-features=${JSON.stringify(enabled)}`;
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
const context: Context = {
  enabled,
  db,
  tabs,
  windows: group.windows,
  smoke,
  send,
  sendTo,
  save,
  installBindings: () => keys.install(),
  replaceSavedTabs: (win, records) => featuresForTabs.replace(records, add.bind(null, win)),
};
const keys = shortcuts(context);
let sites: ReturnType<typeof privacy>;
let downloads: ReturnType<typeof activateDownloads> | undefined;
const featuresForTabs = tabFeatures(context);
const { saveTabs } = featuresForTabs;
const { open, add, create, visit, inPlace, navigateHistory, layout } = createPages({
  tabs,
  group,
  send,
  host,
  enabled,
  saveTabs,
  keys,
  setup(session, c) {
    sites.setup(session, c);
    setupDocuments(session, enabled.rss, enabled.userscripts && c !== "private");
    if (downloads) downloads.setup(session, c);
    else session.on("will-download", (e) => e.preventDefault());
  },
});
const actions = tabActions(context, group, create, layout, saveTabs);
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
    ...sites.state(win),
    ...downloads?.state(win),
    historyVersion: host.historyVersion,
    bindings: db.bindings,
    recording: win.recording,
    shortcutError: win.shortcutError,
    settingsTab: win.settingsTab,
    zoom:
      enabled.zoom && win.current?.v
        ? Math.round(win.current.v.webContents.getZoomFactor() * 100)
        : undefined,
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
          loading,
          failure,
          muted,
          video,
          feed,
          translation,
          sleepEnabled,
          iconVersion,
          locked,
          protected: guard,
          persistent,
          recycle,
        }) => ({
          sleeping: !v,
          audible: v?.webContents.isCurrentlyAudible(),
          video,
          feed: win.current?.id === id && !failure ? feed : undefined,
          scriptPreview: win.current?.id === id && !failure ? win.current.scriptPreview : undefined,
          muted,
          loading,
          failure,
          translation,
          sleepEnabled,
          iconVersion,
          locked,
          protected: guard,
          persistent,
          recycle,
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
    case "binding":
      return keys.configure(win, x, y);
    case "settings":
      if (x !== null && x !== 0 && !group.local(win).some((t) => t.id === x)) return;
      win.settingsTab = x ?? undefined;
      win.recording = undefined;
      win.shortcutError = undefined;
      sendTo(win);
      return;
    case "reopen":
    case "nextTab":
    case "previousTab":
      return actions.run(win, op);
    case "duplicate":
    case "mute":
    case "closeOthers":
    case "closeRight":
      return x === undefined ? actions.run(win, op) : actions.run(win, op, x);
    case "tabNumber":
      return actions.run(win, op, x);
    case "moveTab":
      return actions.run(win, op, x, y);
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
      return showTabMenu(t, y, change, detach, enabled, (...args) => {
        if (owned()) actions.run(win, ...args);
      });
    }
    case "new":
      open(win, x, y);
      break;
    case "go":
      if (active && active.c === y) {
        const u = url(x);
        if (!inPlace(active, u)) return;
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
      const tab = group.local(win).find((t) => t.id === x);
      if (tab) actions.close(tab);
      break;
    }
    case "back":
    case "forward":
      return navigateHistory(win, op);
    case "stop":
      return wc?.stop();
    case "hardReload":
      return wc?.reloadIgnoringCache();
    case "retry":
      if (active?.failure) await wc?.loadURL(active.u).catch(() => {});
      return;
    case "reload":
      return wc?.reload();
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
    ...(process.platform === "darwin"
      ? {
          titleBarStyle: "hiddenInset" as const,
          trafficLightPosition: { x: 23, y: 24 },
          vibrancy: "sidebar" as const,
          backgroundColor: "#00000000",
        }
      : { icon: appIcon }),
    webPreferences: {
      preload: path.join(import.meta.dirname, "preload.js"),
      additionalArguments: [shellFeatures],
      spellcheck: false,
      v8CacheOptions: "bypassHeatCheck",
      sandbox: true,
    },
  });
  keys.watch(win.webContents, () => win);
  pageMenu(win.webContents, () => win, keys);
  win.webContents.on("will-navigate", (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  if (process.platform === "darwin") {
    win.on("swipe", (_, direction) => {
      if (direction === "left") navigateHistory(win, "back");
      if (direction === "right") navigateHistory(win, "forward");
    });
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
      if (process.platform === "darwin") {
        app.dock?.setIcon(appIcon);
        systemPreferences.registerDefaults({ AppleEnableSwipeNavigateWithScrolls: true });
      }
      sites = privacy(host, context);
      if (enabled.downloads) downloads = activateDownloads(host, context);
      await activate(host, context);
      if (process.platform !== "darwin") Menu.setApplicationMenu(null);
      keys.install();
      app.on("second-instance", () => newWindow());
      const win = await newWindow();
      featuresForTabs.restore(create.bind(null, win));
      send();
      if (smoke) {
        const run = bench ? await import("../../tools/bench.ts") : await import("./smoke.ts");
        await run.default(
          win,
          open.bind(null, win),
          tabs,
          db,
          (await import("@nitrogen-browser/ads")).engine,
        );
        app.exit(0);
      } else host.afterStartup?.();
    })
    .catch((error) => {
      console.error(error);
      app.exit(1);
    });
