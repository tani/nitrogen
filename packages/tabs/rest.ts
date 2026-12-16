import type { NavigationHistory, WebContents } from "electron";
import type { LiveTab } from "./index.ts";

interface RestView {
  webContents: Pick<
    WebContents,
    "isDestroyed" | "isCurrentlyAudible" | "isBeingCaptured" | "isLoadingMainFrame" | "close"
  > & {
    navigationHistory: Pick<NavigationHistory, "length" | "getAllEntries" | "getActiveIndex">;
  };
}

interface RestTab<V extends RestView> extends Partial<
  Pick<
    LiveTab,
    | "sleepEnabled"
    | "translation"
    | "persistent"
    | "protected"
    | "dirty"
    | "history"
    | "hiddenAt"
    | "video"
  >
> {
  v: V | null;
  owner: { current?: object; contentView: { removeChildView(view: NoInfer<V>): void } };
}

export function eligible<V extends RestView>(t: RestTab<V>) {
  const wc = t.v?.webContents;
  return (
    t.sleepEnabled !== false &&
    (!t.translation || t.translation === "原文") &&
    wc &&
    !wc.isDestroyed() &&
    t !== t.owner.current &&
    !t.persistent &&
    !t.protected &&
    !t.dirty &&
    t.video !== "pip" &&
    !wc.isCurrentlyAudible() &&
    !wc.isBeingCaptured() &&
    !wc.isLoadingMainFrame() &&
    wc.navigationHistory.length() > 0
  );
}
export function rest<V extends RestView>(t: RestTab<V>) {
  if (!t.v || !eligible(t)) return;
  const wc = t.v.webContents,
    h = wc.navigationHistory;
  t.history = { entries: h.getAllEntries(), index: h.getActiveIndex() };
  t.owner.contentView.removeChildView(t.v);
  t.v = null;
  wc.close();
}
export const delay = 30 * 60 * 1000;
export function updateIdle<V extends RestView>(t: RestTab<V>, now = Date.now()) {
  if (t === t.owner.current || !t.sleepEnabled || t.protected || t.persistent || !t.v)
    t.hiddenAt = undefined;
  else t.hiddenAt ??= now;
}
export function sweep<V extends RestView>(tabs: RestTab<V>[], now = Date.now()) {
  let changed = false;
  for (const t of tabs) {
    updateIdle(t, now);
    if (t.hiddenAt !== undefined && now - t.hiddenAt >= delay) {
      if (eligible(t)) {
        rest(t);
        changed = true;
      } else t.hiddenAt = now;
    }
  }
  return changed;
}
