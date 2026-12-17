import { app, dialog, ipcMain, session } from "electron";
import path from "node:path";
import * as books from "@nitrogen-browser/bookmarks";
import * as rss from "@nitrogen-browser/rss";
import { activateFeeds } from "./feeds.ts";
import { activateScriptInstall } from "./scriptInstall.ts";
import type { Wallet } from "@nitrogen-browser/nostr";
import type { Registry } from "@nitrogen-browser/scripts";
import type { Context, ExtensionHost } from "./extensions.ts";

export async function activateLibrary(host: ExtensionHost, ctx: Context) {
  const { enabled, db, save } = ctx;
  const removals = new Map<string, (index: number) => void>();
  if (enabled.bookmarks) {
    host.command("book", ({ current }) => {
      if (!current) return;
      db.books = books.toggle(db.books, current.u);
      save();
    });
    removals.set("books", (i) => db.books.splice(i, 1));
  }
  if (enabled.rss) {
    activateFeeds(host, ctx);
    host.command("read", (_, value) =>
      ctx.smoke
        ? "<rss><channel><item><title>Demo</title><link>https://example.org/</link></item></channel></rss>"
        : rss.read(value),
    );
    removals.set("feeds", (i) => db.feeds.splice(i, 1));
  }
  let scripts: Registry | undefined;
  if (enabled.userscripts) {
    const { registry } = await import("@nitrogen-browser/scripts");
    const targets = [session.fromPartition("persist:personal").extensions];
    if (enabled.containers) targets.push(session.fromPartition("persist:work").extensions);
    const manager = registry(path.join(app.getPath("userData"), "sumi-script-extensions"), targets);
    scripts = manager;
    await manager.restore(db.scripts, save);
    activateScriptInstall(host, ctx, manager);
    host.command("dirty", (win, dirty) => {
      win.scriptDirty = dirty;
    });
    host.command("script", (_, draft, original) => {
      manager.store(db.scripts, draft, original);
      save();
    });
    host.command("toggle", async (_, index) => {
      await manager.toggle(db.scripts[index]);
      save();
    });
    removals.set("scripts", (index) => {
      manager.remove(db.scripts[index]);
      db.scripts.splice(index, 1);
    });
  }
  if (removals.size)
    host.command("remove", (_, name, index) => {
      const remove = removals.get(name);
      if (!remove || !Number.isInteger(index) || index < 0 || index >= db[name].length)
        throw Error("Unavailable list item");
      remove(index);
      save();
    });
  if (enabled.nostr) await activateNostr(host, ctx, scripts);
}

async function activateNostr(
  host: ExtensionHost,
  { tabs, db, enabled, save, send, windows, installBindings, replaceSavedTabs }: Context,
  scripts?: Registry,
) {
  const { wallet, sync } = await import("@nitrogen-browser/nostr");
  let current: Wallet | undefined;
  host.command("key", (_, key) => {
    current = wallet(key);
    host.pub = current.pub;
    send();
    return current.secret;
  });
  if (scripts && enabled.bookmarks) {
    host.command("push", async (_, relay) => {
      if (!current) throw Error("鍵が必要です");
      const savedTabs = enabled["tab-policies"] ? (db.savedTabs ?? []) : undefined;
      await sync(current, relay, {
        books: db.books,
        scripts: db.scripts,
        feeds: enabled.rss ? db.feeds : undefined,
        savedTabs: enabled.containers ? savedTabs : savedTabs?.filter((t) => t.c === "personal"),
        bindings: db.bindings ?? {},
      });
    });
    host.command("pull", async (win, relay) => {
      if (!current) throw Error("鍵が必要です");
      const signer = current;
      const data = await sync(signer, relay, null);
      if (current !== signer || !windows.has(win)) throw Error("同期を中止しました。");
      db.scripts.forEach(scripts.remove);
      db.books = data.books;
      db.scripts = data.scripts;
      if (enabled.rss && data.feeds) db.feeds = data.feeds;
      if (enabled["tab-policies"] && data.savedTabs) replaceSavedTabs(win, data.savedTabs);
      if (data.bindings) {
        db.bindings = data.bindings;
        for (const shell of windows) {
          shell.recording = undefined;
          shell.shortcutError = undefined;
        }
        installBindings();
      }
      save();
    });
  }
  ipcMain.handle("nostr", (e, raw) => {
    const t = tabs.find((t) => t.v?.webContents === e.sender);
    if (
      !current ||
      !t ||
      t !== t.owner.current ||
      t.c === "private" ||
      e.senderFrame !== e.sender.mainFrame
    )
      throw Error("Unavailable");
    const origin = new URL(e.senderFrame.url).origin;
    if (!origin.startsWith("https://")) throw Error("HTTPS required");
    const event = raw && JSON.parse(raw);
    if (
      raw &&
      (!event || !Number.isInteger(event.kind) || event.kind === 30078 || raw.length > 1800)
    )
      throw Error("Unsupported event");
    const signer = current;
    const result = dialog.showMessageBoxSync(t.owner, {
      buttons: ["拒否", "許可"],
      defaultId: 0,
      cancelId: 0,
      message: origin,
      detail: raw ? "この内容に署名しますか？\n" + raw : "公開鍵を共有しますか？",
    });
    if (result !== 1) throw Error("Denied");
    return raw ? signer.sign(event) : signer.pub;
  });
}
