import { app, BrowserWindow, ipcMain, Menu, dialog, session, systemPreferences } from "electron";
import fs from "node:fs";
import path from "node:path";
import { tmpdir } from "node:os";
import { url } from "@sumi/shared";
import { stack, type LiveTab, type ShellWindow } from "@sumi/tabs";
import { registry, type Registry } from "@sumi/scripts";
import * as ads from "@sumi/ads";
import * as rss from "@sumi/rss";
import * as books from "@sumi/bookmarks";
import * as translator from "@sumi/translate";
import * as policy from "@sumi/tabs/policy.ts";
import { rest, updateIdle, sweep } from "@sumi/tabs/rest.ts";
import { wallet, sync, type Wallet } from "@sumi/nostr";
import windowGroup from "./windows.ts";
import createPages from "./pages.ts";
import runBench from "../../tools/bench.ts";
import runSmoke from "./smoke.ts";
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
let scripts: Registry, w: Wallet | undefined;
let mode = "Basic";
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
setInterval(() => {
  if (sweep(tabs)) send();
}, 60_000).unref();
const group = windowGroup(tabs);
const pages = createPages({ tabs, group, send, sendTo, saveTabs });
const { open, create, visit, block, layout } = pages;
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
  if (process.platform === "darwin") updateMenu(win, db.books);
  const history = win.current?.v?.webContents.navigationHistory;
  win.webContents.send("state", {
    books: db.books,
    feeds: db.feeds,
    scripts: db.scripts,
    pub: w?.pub,
    blocked: pages.blocked,
    mode,
    shield: pages.shield,
    windowCount: group.windows.size,
    sidebarHidden: !!win.sidebarHidden,
    canGoBack: history?.canGoBack() ?? false,
    canGoForward: history?.canGoForward() ?? false,
    active: win.current?.id,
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
          group: stack(u),
        }),
      ),
  });
}
function saveTabs() {
  const next = policy.snapshot(tabs);
  if (JSON.stringify(db.savedTabs || []) === JSON.stringify(next)) return send();
  db.savedTabs = next;
  save();
}
function save() {
  fs.writeFileSync(file + ".tmp", JSON.stringify(db));
  fs.renameSync(file + ".tmp", file);
  send();
}
ipcMain.on("page-edited", (e) => {
  const t = tabs.find((t) => t.v?.webContents === e.sender);
  if (t) t.dirty = true;
});
ipcMain.handle("nostr", async (e, raw) => {
  const t = tabs.find((t) => t.v?.webContents === e.sender);
  if (
    !w ||
    !t ||
    t !== t.owner.current ||
    t.c === "private" ||
    e.senderFrame !== e.sender.mainFrame
  )
    throw Error("Unavailable");
  const origin = new URL(e.senderFrame.url).origin;
  if (!origin.startsWith("https://")) throw Error("HTTPS required");
  const event = raw && JSON.parse(raw);
  if (raw && (!event || !Number.isInteger(event.kind) || event.kind === 30078 || raw.length > 1800))
    throw Error("Unsupported event");
  const current = w;
  const result = dialog.showMessageBoxSync(t.owner, {
    buttons: ["拒否", "許可"],
    defaultId: 0,
    cancelId: 0,
    message: origin,
    detail: raw ? "この内容に署名しますか？\n" + raw : "公開鍵を共有しますか？",
  });
  if (result !== 1) throw Error("Denied");
  return raw ? current.sign(event) : current.pub;
});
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
    case "translate":
      if (active && active.id === x && wc && /^https?:/.test(wc.getURL()))
        await translator.toggle(active, send, path.join(import.meta.dirname, "worker.mjs"));
      return;
    case "rest":
      for (const t of group.local(win)) rest(t);
      break;
    case "dirty":
      win.scriptDirty = !!x;
      return;
    case "container":
      win.selectedContainer = x;
      updateMenu(win, db.books);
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
    case "favicon":
      return group.local(win).find((t) => t.id === x && t.iconVersion === y)?.favicon;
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
        if (!t.locked && (key === "locked" || key === "app")) t.v?.webContents.stop();
        policy.toggle(tabs, t, key);
        if (t.persistent || t.protected || !t.sleepEnabled) t.wake();
        updateIdle(t);
        t.notice = "";
        saveTabs();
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
        dest.current = t;
        group.focus(dest);
        layout();
      };
      if (op === "detach") return detach();
      if (op === "policy") return change(y);
      return showTabMenu(t, y, change, detach);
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
      win.current = group.local(win).find((t) => t.id === x);
      break;
    case "close": {
      const i = tabs.findIndex((t) => t.id === x);
      if (i < 0 || tabs[i].owner !== win || tabs[i].protected) return;
      const [t] = tabs.splice(i, 1);
      if (t.v) {
        win.contentView.removeChildView(t.v);
        t.v.webContents.close();
      }
      if (active === t) win.current = group.local(win).at(-1);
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
    case "shield":
      pages.toggleShield();
      wc?.reload();
      break;
    case "book":
      if (active) {
        const u = active.u;
        db.books = books.toggle(db.books, u);
        save();
      }
      break;
    case "script":
      scripts.store(db.scripts, x, y);
      save();
      break;
    case "toggle":
      await scripts.toggle(db.scripts[x]);
      save();
      break;
    case "remove":
      if (!["scripts", "books", "feeds"].includes(x)) throw Error("list");
      if (x === "scripts") scripts.remove(db.scripts[y]);
      db[x as "scripts" | "books" | "feeds"].splice(y, 1);
      save();
      break;
    case "feed":
      db.feeds = [...new Set([...db.feeds, url(x)])];
      save();
      break;
    case "read": {
      if (smoke)
        return "<rss><channel><item><title>Demo</title><link>https://example.org/</link></item></channel></rss>";
      return rss.read(x);
    }
    case "key":
      w = wallet(x);
      send();
      return w.secret;
    case "push":
    case "pull": {
      if (!w) throw Error("鍵が必要です");
      const data = await sync(
        w,
        x,
        op === "push" ? { books: db.books, scripts: db.scripts } : null,
      );
      if (op === "pull") {
        db.scripts.forEach(scripts.remove);
        Object.assign(db, data);
        save();
      }
      break;
    }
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
      updateMenu(win, db.books);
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
  app.whenReady().then(async () => {
    if (process.platform === "darwin") installMenu(newWindow);
    else Menu.setApplicationMenu(null);
    scripts = registry(path.join(app.getPath("userData"), "sumi-script-extensions"), session);
    await scripts.restore(db.scripts, save);
    app.on("second-instance", () => newWindow());
    const win = await newWindow();
    policy.restore(db.savedTabs, create.bind(null, win));
    send();
    if (smoke)
      return (bench ? runBench : runSmoke)(win, open.bind(null, win), tabs, db, ads.engine)
        .then(() => app.exit(0))
        .catch((e) => {
          console.error(e);
          app.exit(1);
        });
    const cache = path.join(app.getPath("userData"), "full.bin");
    await ads.update(cache, () => {
      mode = "Full";
      send();
    });
  });
