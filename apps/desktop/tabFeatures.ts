import type { Flag } from "@sumi/shared/model";
import type { LiveTab } from "@sumi/tabs";
import * as policy from "@sumi/tabs/policy.ts";
import { updateIdle } from "@sumi/tabs/rest.ts";
import type { Context } from "./extensions.ts";

export function tabFeatures({ enabled, tabs, db, send, save }: Context) {
  const policies = enabled["tab-policies"];
  function saveTabs() {
    if (!policies) return send();
    const next = policy.snapshot(tabs);
    // Temporarily disabling containers must not delete the unopened work session.
    if (!enabled.containers)
      for (const tab of db.savedTabs ?? []) if (tab.c === "work") next.push(tab);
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
  function change(tab: LiveTab, key: Flag | "app") {
    if (!(key === "sleepEnabled" ? enabled["tab-sleep"] : policies))
      throw Error("Unavailable policy");
    if (!tab.locked && (key === "locked" || key === "app")) tab.v?.webContents.stop();
    policy.toggle(tabs, tab, key);
    if (tab.persistent || tab.protected || !tab.sleepEnabled) tab.wake();
    if (enabled["tab-sleep"]) updateIdle(tab);
    tab.notice = "";
    saveTabs();
  }
  return { saveTabs, restore, change };
}
