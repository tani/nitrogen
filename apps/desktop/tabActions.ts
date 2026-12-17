import type { TabCommand, TabDrop } from "@nitrogen-browser/shared/tabActions.ts";
import { stack, type LiveTab, type ShellWindow } from "@nitrogen-browser/tabs";
import * as policy from "@nitrogen-browser/tabs/policy.ts";
import type { Context } from "./extensions.ts";
import type pages from "./pages.ts";
import type windowGroup from "./windows.ts";

const closedLimit = 25;

type TabCopy = Pick<LiveTab, "history" | "locked" | "sleepEnabled" | "muted">;

function copy(tab: LiveTab): TabCopy {
  let history = tab.history;
  const h = tab.v?.webContents.navigationHistory;
  if (h && h.length()) {
    const entries = h.getAllEntries();
    const index = h.getActiveIndex();
    if (entries[index] && policy.destination(tab, entries[index].url) === "current")
      history = { entries, index };
  }
  return { history, locked: tab.locked, sleepEnabled: tab.sleepEnabled, muted: tab.muted };
}

type ClosedTab = Pick<LiveTab, "u" | "c" | "persistent" | "recycle"> & {
  index: number;
  flags: TabCopy;
};

function move<T>(list: T[], source: T, target: T, after: boolean) {
  const from = list.indexOf(source);
  const to = list.indexOf(target) + Number(after);
  if (from === to || from + 1 === to) return;
  list.splice(from, 1);
  list.splice(from < to ? to - 1 : to, 0, source);
}

export function tabActions(
  { tabs, enabled }: Context,
  group: ReturnType<typeof windowGroup>,
  create: ReturnType<typeof pages>["create"],
  layout: () => void,
  saveTabs: () => void,
) {
  // Session history (including private page state) stays in this window's memory only.
  const closed = new WeakMap<ShellWindow, ClosedTab[]>();

  function rows(win: ShellWindow) {
    const local = group.local(win);
    return enabled["tab-stacks"] ? [...Map.groupBy(local, (t) => stack(t.u)).values()] : [local];
  }
  function visual(win: ShellWindow) {
    const lists = rows(win);
    return lists.length === 1 ? lists[0] : lists.flat();
  }
  function reorder(tab: LiveTab, drop: TabDrop) {
    if (typeof drop?.after !== "boolean") return;
    const win = tab.owner;
    const target = tabs.find((t) => t.owner === win && t.id === drop.target);
    if (!target || target === tab) return;
    const lists = rows(win);
    const from = lists.find((list) => list.includes(tab))!;
    const to = lists.find((list) => list.includes(target))!;
    // Across domains move the stack, never change a tab's domain or container.
    if (from === to) move(from, tab, target, drop.after);
    else move(lists, from, to, drop.after);
    let slot = 0;
    for (const list of lists) {
      for (const t of list) {
        while (tabs[slot].owner !== win) slot++;
        tabs[slot++] = t;
      }
    }
    saveTabs();
  }

  function remove(win: ShellWindow, matches: (t: LiveTab) => boolean, replacement?: LiveTab) {
    const removed: { tab: LiveTab; index: number }[] = [];
    let kept = 0;
    let index = 0;
    // Compact once. Each index is relative to the surviving tabs in this window, so
    // popping a batch in reverse restores the original positions, even across windows.
    for (const tab of tabs) {
      if (tab.owner === win) {
        if (!tab.protected && matches(tab)) {
          removed.push({ tab, index });
          continue;
        }
        index++;
      }
      if (removed.length) tabs[kept] = tab;
      kept++;
    }
    if (!removed.length) return;
    tabs.length = kept;
    if (removed.some(({ tab }) => tab === win.current))
      group.select(win, replacement ?? group.recent(win));
    const recent = closed.get(win) ?? [];
    recent.splice(0, recent.length + removed.length - closedLimit);
    for (const [i, { tab, index }] of removed.entries()) {
      if (removed.length - i <= closedLimit) {
        const { u, c, persistent, recycle } = tab;
        recent.push({ u, c, persistent, recycle, index, flags: copy(tab) });
      }
      if (tab.v) {
        win.contentView.removeChildView(tab.v);
        tab.v.webContents.close();
      }
    }
    closed.set(win, recent);
    if (removed.some(({ tab }) => tab.persistent)) saveTabs();
  }
  function close(tab: LiveTab) {
    remove(tab.owner, (t) => t === tab);
  }
  function reopen(win: ShellWindow) {
    const record = closed.get(win)?.pop();
    if (!record) return;
    const { u, c, index, flags, persistent, recycle } = record;
    const next = group.local(win)[index];
    const tab = create(win, u, c, {
      ...flags,
      persistent,
      recycle: recycle && !policy.target(tabs, c, u),
    });
    if (next) move(tabs, tab, next, false);
    if (persistent) saveTabs();
  }

  function run(win: ShellWindow, ...[op, x, drop]: TabCommand) {
    if (!group.windows.has(win)) return;
    if (op === "reopen") return reopen(win);
    if (op === "nextTab" || op === "previousTab" || op === "tabNumber") {
      const list = visual(win);
      if (!list.length) return;
      let index: number;
      if (op === "tabNumber") {
        if (!Number.isInteger(x) || x < 1 || x > 9) return;
        index = x === 9 ? list.length - 1 : x - 1;
      } else {
        const next = op === "nextTab";
        const current = win.current ? list.indexOf(win.current) : next ? -1 : 0;
        index = (current + (next ? 1 : -1) + list.length) % list.length;
      }
      if (!list[index]) return;
      group.select(win, list[index]);
      return layout();
    }
    const tab = x === undefined ? win.current : tabs.find((t) => t.owner === win && t.id === x);
    if (!tab) return;
    switch (op) {
      case "duplicate": {
        const duplicate = create(win, tab.u, tab.c, copy(tab));
        move(tabs, duplicate, tab, true);
        return;
      }
      case "moveTab":
        if (x === undefined) return;
        reorder(tab, drop);
        break;
      case "mute":
        tab.muted = !tab.muted;
        tab.v?.webContents.setAudioMuted(tab.muted);
        break;
      case "close":
        if (x === undefined) return;
        close(tab);
        break;
      case "closeOthers":
        remove(win, (t) => t !== tab, tab);
        break;
      case "closeRight": {
        const list = visual(win);
        const below = new Set<LiveTab>();
        for (let i = list.indexOf(tab) + 1; i < list.length; i++) below.add(list[i]);
        remove(win, (t) => below.has(t), tab);
        break;
      }
    }
    layout();
  }
  return { run, close };
}
