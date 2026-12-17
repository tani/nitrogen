import { WebContentsView, session, systemPreferences } from "electron";
import path from "node:path";
import { url } from "@nitrogen-browser/shared";
import { container, type LiveTab, type ShellWindow } from "@nitrogen-browser/tabs";
import * as policy from "@nitrogen-browser/tabs/policy.ts";
import type { Extensions } from "@nitrogen-browser/shared/extensions.ts";
import type { ExtensionHost } from "./extensions.ts";
import { pageMenu } from "./pageMenu.ts";
import type { shortcuts } from "./shortcuts.ts";

interface PageContext {
  tabs: LiveTab[];
  group: {
    windows: Set<ShellWindow>;
    arrange(): void;
    focus(win: ShellWindow): void;
    select(win: ShellWindow, tab: LiveTab): void;
  };
  send(): void;
  host: ExtensionHost;
  enabled: Extensions;
  saveTabs(): void;
  keys: ReturnType<typeof shortcuts>;
  setup(s: Electron.Session, c: LiveTab["c"]): void;
}
export default function pages({
  tabs,
  group,
  send,
  host,
  enabled,
  saveTabs,
  keys,
  setup,
}: PageContext) {
  let serial = 0;

  function layout() {
    group.arrange();
    host.afterLayout?.();
    send();
  }

  // Finish cancelling the original Chromium navigation before starting another one.
  function queueTab(source: LiveTab, link: string, background = false) {
    const view = source.v;
    setImmediate(() => {
      if (!tabs.includes(source) || source.v !== view) return;
      create(source.owner, link, source.c, {}, background || source.owner.current !== source);
    });
  }

  function inPlace(source: LiveTab, link: string, cancel?: () => void) {
    const dest = policy.destination(source, link);
    if (dest === "current") return true;
    cancel?.();
    if (dest === "new") {
      // Transfer only the URL, never a request body or the source tab's policies.
      if (cancel) queueTab(source, link);
      else create(source.owner, link, source.c);
    }
    return false;
  }

  function navigateHistory(win: ShellWindow, action: "back" | "forward") {
    const tab = win.current;
    const history = tab?.v?.webContents.navigationHistory;
    const step = action === "back" ? -1 : 1;
    if (!tab || !history?.canGoToOffset(step)) return;
    const dest = history.getEntryAtIndex(history.getActiveIndex() + step)?.url;
    if (!dest || !inPlace(tab, dest)) return;
    history.goToOffset(step);
    layout();
  }

  function visit(t: LiveTab, u: string) {
    group.select(t.owner, t);
    group.focus(t.owner);
    if (!t.v) mount(t, u);
    else if (t.u !== u) t.v.webContents.loadURL(u).catch(() => {});
    layout();
  }

  function open(win: ShellWindow, u: string, c: LiveTab["c"] = "personal") {
    u = url(u);
    if (!enabled.containers && c !== "personal") throw Error("Unavailable container");
    if (win.current?.c === c && policy.destination(win.current, u) === "new")
      return create(win, u, c);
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
    if (!inPlace(source, d.url, () => source.v!.webContents.stop())) return false;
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

  // Synced tabs are added without contacting their sites until selected or restored at startup.
  function add(win: ShellWindow, u: string, c: LiveTab["c"], flags = {}) {
    u = url(u);
    const t: LiveTab = {
      locked: false,
      protected: false,
      persistent: false,
      recycle: false,
      sleepEnabled: true,
      ...flags,
      owner: win,
      lastActive: 0,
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
    return t;
  }

  function create(win: ShellWindow, u: string, c: LiveTab["c"], flags = {}, background = false) {
    const t = add(win, u, c, flags);
    if (!background) group.select(win, t);
    t.wake();
    layout();
    return t;
  }

  function mount(t: LiveTab, u: string) {
    const { owner: win, c } = t;
    const s = container(session, c, (session) => {
      setup(session, c);
      if (!host.filter && !enabled["tab-policies"]) return;
      // Electron supports one listener per session. Enforce navigation policy before optional filters.
      session.webRequest.onBeforeRequest({ urls: ["<all_urls>"] }, (details, reply) => {
        if (details.resourceType === "mainFrame" && !permit(details))
          return reply({ cancel: true });
        if (host.filter) host.filter(details, reply);
        else reply({});
      });
    });
    const args = [];
    const swipe =
      process.platform === "darwin" &&
      systemPreferences.getUserDefault("AppleEnableSwipeNavigateWithScrolls", "boolean");
    if (swipe) args.push("--nitrogen-browser-swipe");
    if (enabled.nostr && c !== "private") args.push("--nitrogen-browser-nostr");
    if (enabled["tab-sleep"]) args.push("--nitrogen-browser-tab-sleep");
    if (enabled.pip) args.push("--nitrogen-browser-pip");
    if (enabled.rss) args.push("--nitrogen-browser-rss");
    if (enabled.userscripts && c !== "private") args.push("--nitrogen-browser-userscripts");
    const v = new WebContentsView({
      webPreferences: {
        session: s,
        preload: args.length ? path.join(import.meta.dirname, "guest.js") : undefined,
        additionalArguments: args,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        devTools: false,
      },
    });
    const wc = v.webContents;
    t.v = v;
    if (t.muted) wc.setAudioMuted(true);
    wc.on("audio-state-changed", send);
    keys.watch(wc, () => t.owner);
    if (swipe)
      wc.ipc.on("history-swipe", (event, action) => {
        if (
          event.senderFrame !== wc.mainFrame ||
          t.v !== v ||
          t.owner.current !== t ||
          !v.getVisible() ||
          (action !== "back" && action !== "forward")
        )
          return;
        navigateHistory(t.owner, action);
      });
    function background(link: string) {
      if (policy.destination(t, link) !== "deny") queueTab(t, link, true);
    }
    if (enabled["page-menu"]) pageMenu(wc, () => t.owner, keys, t, background, enabled);
    host.mount(t, wc);
    win.contentView.addChildView(v);
    if (process.platform !== "darwin") wc.setIgnoreMenuShortcuts(true);
    // Electron's window-open disposition alone cannot distinguish a click from
    // an unsolicited window.open(). Allow one new tab per recent activation.
    let openUntil = 0;
    wc.on("before-mouse-event", (_, input) => {
      if (input.type === "mouseUp" && (input.button === "left" || input.button === "middle"))
        openUntil = performance.now() + 1000;
    });
    wc.on("before-input-event", (event, input) => {
      if (event.defaultPrevented || input.isAutoRepeat || input.isComposing) return;
      if (
        (input.type === "keyDown" && input.key === "Enter") ||
        (input.type === "keyUp" && input.code === "Space")
      )
        openUntil = performance.now() + 1000;
    });
    wc.on("did-navigate", () => {
      openUntil = 0;
    });
    wc.setWindowOpenHandler(({ url: link, postBody, disposition }) => {
      const activated = performance.now() < openUntil && t.owner.current === t && v.getVisible();
      openUntil = 0;
      const dest = policy.destination(t, link);
      if (dest === "new" || (dest === "current" && !postBody && disposition === "background-tab")) {
        queueTab(t, link, disposition === "background-tab");
      } else if (dest === "current" && !postBody) {
        const reuse = policy.target(tabs, c, link);
        if (reuse)
          setImmediate(() => {
            if (policy.target(tabs, c, link) === reuse) visit(reuse, link);
          });
        else if (activated) queueTab(t, link);
      }
      return { action: "deny" };
    });
    wc.on("update-target-url", (_, link) => {
      if (t.owner.current === t && !t.owner.isDestroyed())
        t.owner.webContents.send("target", t.id, link);
    });
    wc.on("did-start-loading", () => {
      t.loading = true;
      send();
    });
    wc.on("did-stop-loading", () => {
      t.loading = false;
      send();
    });
    wc.on("did-fail-load", (_, code, reason, link, main) => {
      if (!main || code === -3 || t.v !== v || !/^https?:/.test(link)) return;
      t.failure = reason || `エラー ${code}`;
      t.u = link;
      t.find?.clear();
      layout();
    });
    function beforeNavigation(e: Electron.Event & { isMainFrame: boolean; url: string }) {
      if (e.isMainFrame) inPlace(t, e.url, () => e.preventDefault());
    }
    wc.on("will-navigate", beforeNavigation);
    wc.on("will-redirect", beforeNavigation);
    function navigated(link: string) {
      if (!/^https?:/.test(link)) return;
      if (t.failure) {
        t.failure = undefined;
        layout();
      }
      if (policy.host(t.u) !== policy.host(link)) t.recycle = false;
      t.u = link;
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
    const history = t.history;
    delete t.history;
    if (history) {
      if (u !== t.u) {
        // A new navigation replaces the forward branch without loading the old page first.
        history.index++;
        history.entries.length = history.index;
        history.entries.push({ url: u, title: "" });
      }
      wc.navigationHistory.restore(history).catch(() => {
        if (!wc.isDestroyed()) wc.loadURL(u).catch(() => {});
      });
    } else wc.loadURL(u).catch(() => {});
  }

  return { open, add, create, visit, inPlace, navigateHistory, layout };
}
