import { WebContentsView, session } from "electron";
import fs from "node:fs";
import path from "node:path";
import { url } from "@sumi/shared";
import { container, type LiveTab, type ShellWindow } from "@sumi/tabs";
import { updateIdle } from "@sumi/tabs/rest.ts";
import * as favicon from "@sumi/tabs/iconLoader";
import * as ads from "@sumi/ads";
import * as translator from "@sumi/translate";
import * as policy from "@sumi/tabs/policy.ts";
const scrollbars = fs.readFileSync(path.join(import.meta.dirname, "scrollbars.css"), "utf8");

interface PageContext {
  tabs: LiveTab[];
  group: { windows: Set<ShellWindow>; arrange(): void; focus(win: ShellWindow): void };
  send(): void;
  sendTo(win: ShellWindow): void;
  saveTabs(): void;
}
export default function pages({ tabs, group, send, sendTo, saveTabs }: PageContext) {
  let serial = 0,
    blocked = 0,
    shield = true;

  function layout() {
    group.arrange();
    tabs.forEach((t) => updateIdle(t));
    send();
  }

  function block(t: LiveTab, u: string) {
    t.notice = "移動をブロック · " + (URL.canParse(u) ? new URL(u).hostname : "");
    send();
  }

  function visit(t: LiveTab, u: string) {
    if (!policy.allowed(t, u)) return block(t, u);
    t.owner.current = t;
    group.focus(t.owner);
    t.notice = "";
    if (!t.v) mount(t, u);
    else if (t.u !== u) t.v.webContents.loadURL(u).catch(() => {});
    layout();
  }

  function open(win: ShellWindow, u: string, c: LiveTab["c"] = "personal") {
    u = url(u);
    const reuse = policy.target(tabs, c, u);
    if (reuse) {
      visit(reuse, u);
      return reuse;
    }
    return create(win, u, c);
  }

  function permit(d: Electron.OnBeforeRequestListenerDetails) {
    const source = tabs.find((t) => t.v?.webContents.id === d.webContentsId);
    if (!source?.v) return true;
    if (!policy.allowed(source, d.url)) {
      block(source, d.url);
      return false;
    }
    if (d.method !== "GET" || policy.host(source.u) === policy.host(d.url)) return true;
    const reuse = policy.target(tabs, source.c, d.url);
    if (!reuse) return true;
    // Abort before cancelling so Chromium keeps the originating document instead of an error page.
    source.v.webContents.stop();
    setImmediate(() => {
      if (tabs.includes(reuse) && reuse.recycle && policy.host(reuse.u) === policy.host(d.url))
        visit(reuse, d.url);
    });
    return false;
  }

  function create(win: ShellWindow, u: string, c: LiveTab["c"], flags = {}) {
    u = url(u);
    const t: LiveTab = {
      locked: false,
      protected: false,
      persistent: false,
      recycle: false,
      sleepEnabled: true,
      ...flags,
      owner: win,
      v: null,
      c,
      id: ++serial,
      u,
      title: new URL(u).hostname,
      wake() {
        if (!t.v) mount(t, t.u);
      },
    };
    tabs.push(t);
    win.current = t;
    t.wake();
    layout();
    return t;
  }

  function mount(t: LiveTab, u: string) {
    const { owner: win, c } = t;
    const s = container(session, c, (session) =>
      ads.attach(
        session,
        () => shield,
        () => {
          blocked++;
          for (const shell of group.windows) shell.webContents.send("count", blocked);
        },
        permit,
      ),
    );
    const v = new WebContentsView({
      webPreferences: {
        session: s,
        preload: path.join(import.meta.dirname, "guest.js"),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        devTools: false,
      },
    });
    const wc = v.webContents;
    t.v = v;
    translator.watch(t, wc, send);
    t.dirty = false;
    wc.on("did-navigate", () => {
      t.dirty = false;
    });
    favicon.watch(t, () => sendTo(t.owner));
    win.contentView.addChildView(v);
    if (process.platform !== "darwin") wc.setIgnoreMenuShortcuts(true);
    wc.setWindowOpenHandler(({ url: link, postBody }) => {
      if (!postBody && /^https?:\/\//i.test(link)) {
        const reuse = policy.target(tabs, c, link);
        if (reuse)
          setImmediate(() => {
            if (policy.target(tabs, c, link) === reuse) visit(reuse, link);
          });
      }
      return { action: "deny" };
    });
    function beforeNavigation(e: Electron.Event & { isMainFrame: boolean; url: string }) {
      if (e.isMainFrame && !policy.allowed(t, e.url)) {
        e.preventDefault();
        block(t, e.url);
      }
    }
    wc.on("will-navigate", beforeNavigation);
    wc.on("will-redirect", beforeNavigation);
    function navigated(link: string) {
      if (!/^https?:/.test(link)) return;
      if (policy.host(t.u) !== policy.host(link)) t.recycle = false;
      t.u = link;
      t.notice = "";
      if (t.persistent) saveTabs();
      else send();
    }
    wc.on("did-navigate", (_, link) => navigated(link));
    wc.on("did-navigate-in-page", (_, link, main) => {
      if (main) navigated(link);
    });
    wc.on("page-title-updated", (_, title) => {
      t.title = title;
      send();
    });
    wc.on("dom-ready", () => {
      const href = wc.getURL();
      if (!/^https?:/.test(href)) return;
      wc.insertCSS(scrollbars).catch(() => {});
      if (shield)
        wc.insertCSS(
          'ins.adsbygoogle,iframe[src*="doubleclick.net"],[id^="div-gpt-ad"],[data-ad-slot]{display:none!important}',
        ).catch(() => {});
    });
    const history = t.history;
    delete t.history;
    if (history && u === t.u)
      wc.navigationHistory.restore(history).catch(() => {
        if (!wc.isDestroyed()) wc.loadURL(u).catch(() => {});
      });
    else wc.loadURL(u).catch(() => {});
  }

  return {
    open,
    create,
    visit,
    block,
    layout,
    get blocked() {
      return blocked;
    },
    get shield() {
      return shield;
    },
    toggleShield() {
      shield = !shield;
    },
  };
}
