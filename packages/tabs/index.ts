import type { BrowserWindow, NavigationEntry, Session, WebContentsView } from "electron";
import type { Tab } from "@sumi/shared/model.ts";
import { getDomain } from "tldts";

export interface ShellWindow extends BrowserWindow {
  current?: LiveTab;
  scriptDirty?: boolean;
}

export interface LiveTab extends Omit<Tab, "group" | "sleeping"> {
  owner: ShellWindow;
  v: WebContentsView | null;
  wake(): void;
  history?: { entries: NavigationEntry[]; index: number };
  dirty?: boolean;
  hiddenAt?: number;
  favicon?: string;
  translationId?: number;
}

export function stack(u: string) {
  return getDomain(u, { allowPrivateDomains: true }) || new URL(u).hostname;
}
export function layout(win: ShellWindow, tabs: LiveTab[], active?: LiveTab) {
  active?.wake?.();
  for (const t of tabs) t.v?.setVisible(t === active);
  if (active) {
    const [width, height] = win.getContentSize();
    active.v!.setBounds({
      x: 248,
      y: 64,
      width: width - 248,
      height: height - 64,
    });
  }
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
