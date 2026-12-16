// The tab object owns the live view. Only its parent and visibility change on transfer.
import { layout, type LiveTab, type ShellWindow } from "@sumi/tabs";
export default function windowGroup(tabs: LiveTab[]) {
  const windows = new Set<ShellWindow>();
  const local = (win: ShellWindow) => tabs.filter((t) => t.owner === win);
  function move(t: LiveTab, dest: ShellWindow) {
    const src = t.owner;
    if (src === dest) return;
    if (!t.v) {
      t.owner = dest;
      return;
    }
    t.v.setVisible(false);
    src.contentView.removeChildView(t.v);
    try {
      dest.contentView.addChildView(t.v);
    } catch (err) {
      src.contentView.addChildView(t.v);
      layout(src, local(src), src.current);
      throw err;
    }
    t.owner = dest;
    if (src.current === t) src.current = local(src).at(-1);
  }
  function merge(dest: ShellWindow) {
    for (const src of windows) {
      if (src === dest) continue;
      dest.current ??= src.current;
      for (const t of local(src)) move(t, dest);
      src.destroy();
    }
    dest.current ??= local(dest)[0];
    focus(dest);
  }
  function focus(win: ShellWindow) {
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
  }
  function arrange() {
    for (const win of windows) layout(win, local(win), win.current);
  }
  function register(win: ShellWindow, notify: () => void) {
    windows.add(win);
    win.on("resize", () => layout(win, local(win), win.current));
    win.on("close", (event) => {
      if (event.defaultPrevented) return;
      const dest = [...windows].find((other) => other !== win);
      if (!dest) return;
      for (const t of local(win)) if (t.protected || t.persistent) move(t, dest);
    });
    win.on("closed", () => {
      windows.delete(win);
      for (const t of local(win)) {
        tabs.splice(tabs.indexOf(t), 1);
        if (t.v && !t.v.webContents.isDestroyed()) t.v.webContents.close();
      }
      arrange();
      notify();
    });
  }
  return { windows, local, move, merge, focus, arrange, register };
}
