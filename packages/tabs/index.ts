import type { BrowserWindow, NavigationEntry, Session, WebContentsView } from "electron";
import type { Tab } from "@sumi/shared/model.ts";
import { getDomain } from "tldts";
import { findBarHeight, sidebarWidth, toolbarHeight } from "@sumi/shared/chrome.ts";

export interface ShellWindow extends BrowserWindow {
  current?: LiveTab;
  scriptDirty?: boolean;
  sidebarHidden?: boolean;
  selectedContainer?: Tab["c"];
}

export interface LiveTab extends Omit<Tab, "group" | "sleeping"> {
  owner: ShellWindow;
  lastActive: number;
  v: WebContentsView | null;
  wake(): void;
  history?: { entries: NavigationEntry[]; index: number };
  dirty?: boolean;
  hiddenAt?: number;
  favicon?: string;
  translationId?: number;
  find?: {
    focus: number;
    text: string;
    request?: number;
    clear(): void;
  };
}

export function stack(u: string) {
  return getDomain(u, { allowPrivateDomains: true }) || new URL(u).hostname;
}
export function layout(win: ShellWindow, tabs: LiveTab[], active?: LiveTab) {
  active?.wake?.();
  for (const t of tabs) t.v?.setVisible(t === active);
  if (active) positionPage(win, active);
}

export function positionPage(win: ShellWindow, tab: LiveTab) {
  const [width, height] = win.getContentSize();
  const x = win.sidebarHidden ? 0 : sidebarWidth;
  const y = toolbarHeight + (tab.find ? findBarHeight : 0);
  tab.v!.setBounds({ x, y, width: width - x, height: height - y });
}

interface ContainerSession extends Pick<
  Session,
  "setPermissionRequestHandler" | "setPermissionCheckHandler"
> {
  on(event: "will-download", listener: (event: Electron.Event) => void): void;
}
const sessions = new Set<ContainerSession>();
export function container<S extends ContainerSession>(
  session: { fromPartition(key: string): S },
  c: string,
  setup: (session: S) => void,
) {
  if (!["personal", "work", "private"].includes(c)) throw Error("container");
  const s = session.fromPartition(c === "private" ? "temporary" : "persist:" + c);
  if (!sessions.has(s)) {
    sessions.add(s);
    s.setPermissionRequestHandler((a, b, cb) => cb(false));
    s.setPermissionCheckHandler(() => false);
    s.on("will-download", (e) => e.preventDefault());
    setup(s);
  }
  return s;
}
