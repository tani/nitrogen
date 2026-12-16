// Only shipped code may register shell UI and main-process commands.
export const tiers = {
  bookmarks: "builtin",
  rss: "builtin",
  userscripts: "userscript",
  nostr: "builtin",
  translate: "builtin",
  adblock: "builtin",
  containers: "builtin",
  "tab-policies": "builtin",
  "tab-sleep": "builtin",
  "tab-stacks": "builtin",
  favicon: "builtin",
  "new-tab": "builtin",
  search: "builtin",
  "find-in-page": "builtin",
  share: "builtin",
  pip: "builtin",
  history: "builtin",
  downloads: "builtin",
  zoom: "builtin",
  "page-menu": "builtin",
  "chrome-extensions": "chrome",
  scrollbars: "chrome",
  "ad-hiding": "chrome",
} as const;

export type ExtensionId = keyof typeof tiers;
export type Extensions = Readonly<Record<ExtensionId, boolean>>;

export function extensionSet(disabled: string) {
  const skip = new Set(disabled.split(","));
  const enabled = {} as Record<ExtensionId, boolean>;
  for (const id of Object.keys(tiers) as ExtensionId[]) {
    enabled[id] = !skip.has("*") && !skip.has(id);
  }
  enabled["ad-hiding"] &&= enabled.adblock;
  return Object.freeze(enabled);
}
