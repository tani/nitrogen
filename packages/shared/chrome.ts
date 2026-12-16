import type { Tab } from "./model.ts";

export function hasPreview(tab: Pick<Tab, "feed" | "scriptPreview">) {
  return !!(tab.feed?.headlines || tab.scriptPreview);
}

// Electron positions the guest view in DIP; the shell uses the same values in CSS pixels.
export const sidebarWidth = 248;
export const toolbarHeight = 64;
export const findBarHeight = 44;

export const panelNames = {
  bookmarks: "ブックマーク",
  rss: "RSS リーダー",
  userscripts: "スクリプト",
  nostr: "Nostr",
  history: "履歴",
  downloads: "ダウンロード",
} as const;
export const containerNames = { personal: "個人", work: "仕事", private: "一時" } as const;
