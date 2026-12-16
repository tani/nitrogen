import type { panelNames, containerNames } from "./chrome.ts";
import type { Extensions } from "./extensions.ts";
import type { Action, Bindings } from "./commands.ts";
import type { DownloadCommand, DownloadState } from "./downloads.ts";
import type { PrivacyCommand, PrivacyState } from "./privacy.ts";
import type { HistoryCommand, HistoryState } from "./history.ts";
import type { TabCommand } from "./tabActions.ts";

export type Flag = "locked" | "protected" | "persistent" | "recycle" | "sleepEnabled";
export interface FeedLink {
  url: string;
  title: string;
}
export interface FeedDiscovery {
  links: FeedLink[];
  // Present only while displaying a feed document's subscription page.
  headlines?: string[];
}
export interface Tab extends Record<Flag, boolean> {
  translation?: string;
  sleeping?: boolean;
  muted?: boolean;
  audible?: boolean;
  video?: "ready" | "pip";
  feed?: FeedDiscovery;
  scriptPreview?: number;
  loading?: boolean;
  failure?: string;
  iconVersion?: number;
  id: number;
  title: string;
  group: string;
  u: string;
  c: keyof typeof containerNames;
}
export interface Script {
  name: string;
  pattern: string;
  code: string;
  enabled: boolean;
}
export type MenuAction = Action | Tab["c"] | (typeof panelNames)[keyof typeof panelNames];
export interface State extends DownloadState, PrivacyState, HistoryState {
  bindings?: Bindings;
  recording?: Action;
  shortcutError?: string;
  zoom?: number;
  settingsTab?: number;
  sidebarHidden: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  windowCount: number;
  tabs: Tab[];
  active?: number;
  findFocus?: number;
  feeds: string[];
  scripts: Script[];
  books: string[];
  shield: boolean;
  mode: string;
  blocked: number;
  pub?: string;
}
type Command =
  | DownloadCommand
  | PrivacyCommand
  | HistoryCommand
  | TabCommand
  | ["settings", number | null]
  | ["binding", Action | null, "record" | "clear" | "reset"]
  | ["hardReload" | "stop" | "retry" | "zoomIn" | "zoomOut" | "zoomReset"]
  | ["find", number, "open" | "next" | "previous" | "close" | { text: string }]
  | ["share", number, { x: number; y: number }]
  | ["pip", number]
  | ["subscribeFeed" | "feedSource", number, string]
  | ["scriptPreview", number, "source" | "install" | "cancel"]
  | ["translate", number]
  | ["rest"]
  | ["favicon", number, number]
  | ["dirty", boolean]
  | ["container", Tab["c"]]
  | ["window" | "merge" | "init" | "sidebar"]
  | ["detach", number]
  | ["tabMenu", number, { x: number; y: number }]
  | ["policy", number, Flag | "app"]
  | ["new" | "go", string, string]
  | ["show", number | "recent" | null]
  | ["toggle" | "close", number]
  | ["remove", "feeds" | "books" | "scripts", number]
  | ["script", Omit<Script, "enabled">, Script?]
  | ["push" | "pull" | "feed" | "key" | "read", string]
  | ["reload" | "book" | "forward" | "back" | "shield"];
declare global {
  interface Window {
    host: {
      extensions: Extensions;
      mac: boolean;
      menu: (f: (action: MenuAction) => void) => void;
      run: (...args: Command) => Promise<string | undefined>;
      listen: (f: (s: State) => void) => void;
      count: (f: (n: number) => void) => void;
      target: (f: (tab: number, link: string) => void) => void;
      findResult: (f: (id: number, active: number, matches: number) => void) => () => void;
    };
  }
}
export const run = window.host.run;
export type Panel = { state: State; launch: (url: string) => void; box?: Tab["c"]; incoming?: Tab };
