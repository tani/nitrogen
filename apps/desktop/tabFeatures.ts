import type { Flag } from "@nitrogen-browser/shared/model";
import type { LiveTab } from "@nitrogen-browser/tabs";
import * as policy from "@nitrogen-browser/tabs/policy.ts";
import { updateIdle } from "@nitrogen-browser/tabs/rest.ts";
import type { Context } from "./extensions.ts";

export function tabFeatures({ enabled, tabs, db, send, save }: Context) {
  const policies = enabled["tab-policies"];
  function savedTabs() {
    const next = policy.snapshot(tabs);
    // Temporarily disabling containers must not delete the unopened work session.
    if (!enabled.containers)
      for (const tab of db.savedTabs ?? []) if (tab.c === "work") next.push(tab);
    return next;
  }
  function saveTabs() {
    if (!policies) return send();
    const next = savedTabs();
    if (JSON.stringify(db.savedTabs || []) === JSON.stringify(next)) return send();
    db.savedTabs = next;
    save();
  }
  function restore(create: Parameters<typeof policy.restore>[1]) {
    if (!policies) return;
    policy.restore(db.savedTabs, (u, c, flags) => {
      if (enabled.containers || c === "personal") create(u, c, flags);
    });
  }
  function replace(records: policy.SavedTab[], add: (u: string, c: LiveTab["c"]) => LiveTab) {
    // Match each tab once, including duplicate URLs. Never navigate or close a local page.
    const candidates = new Map<string, LiveTab[]>();
    for (let i = tabs.length - 1; i >= 0; i--) {
      const tab = tabs[i];
      if (tab.c === "private") continue;
      const key = tab.c + ":" + tab.u;
      const list = candidates.get(key) ?? [];
      if (tab.persistent) list.push(tab);
      else list.unshift(tab);
      candidates.set(key, list);
      tab.persistent = false;
    }
    policy.restore(records, (u, c, flags) => {
      if (c === "work" && !enabled.containers) return;
      const tab = candidates.get(c + ":" + u)?.pop() ?? add(u, c);
      if (flags.locked && !tab.locked) tab.v?.webContents.stop();
      Object.assign(tab, flags, { recycle: false });
      if (flags.recycle) policy.toggle(tabs, tab, "recycle");
    });
    db.savedTabs = savedTabs();
  }
  function change(tab: LiveTab, key: Flag | "app") {
    if (!(key === "sleepEnabled" ? enabled["tab-sleep"] : policies))
      throw Error("Unavailable policy");
    if (!tab.locked && (key === "locked" || key === "app")) tab.v?.webContents.stop();
    policy.toggle(tabs, tab, key);
    if (tab.persistent || tab.protected || !tab.sleepEnabled) tab.wake();
    if (enabled["tab-sleep"]) updateIdle(tab);
    saveTabs();
  }
  return { saveTabs, restore, replace, change };
}
