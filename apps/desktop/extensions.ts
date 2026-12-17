import type { OnBeforeRequestListenerDetails, CallbackResponse, WebContents } from "electron";
import type { Extensions } from "@nitrogen-browser/shared/extensions.ts";
import type { LiveTab, ShellWindow } from "@nitrogen-browser/tabs";
import type { Library } from "./types.ts";

export interface Context {
  enabled: Extensions;
  db: Library;
  tabs: LiveTab[];
  windows: Set<ShellWindow>;
  smoke: boolean;
  send(): void;
  sendTo(win: ShellWindow): void;
  save(): void;
  installBindings(): void;
  replaceSavedTabs(win: ShellWindow, records: NonNullable<Library["savedTabs"]>): void;
}

type Operation = Parameters<Window["host"]["run"]>;
type Args<K, T = Operation> = T extends [infer Name, ...infer A]
  ? K extends Name
    ? A
    : never
  : never;
type Handler = (win: ShellWindow, ...args: unknown[]) => unknown;
type Watch = (tab: LiveTab, wc: WebContents) => void;

// This object never crosses IPC. Only statically imported built-ins can contribute hooks.
export class ExtensionHost {
  private commands = new Map<string, Handler>();
  private observers: Watch[] = [];
  filter?: (
    request: OnBeforeRequestListenerDetails,
    reply: (result: CallbackResponse) => void,
  ) => void;
  afterLayout?: () => void;
  afterStartup?: () => void;
  historyVersion = 0;
  blocked = 0;
  shield = false;
  mode = "Basic";
  pub?: string;

  command<K extends Operation[0]>(
    name: K,
    handler: (win: ShellWindow, ...args: Args<K>) => unknown,
  ) {
    if (this.commands.has(name)) throw Error(`Duplicate command: ${name}`);
    this.commands.set(name, handler as Handler);
  }
  run(win: ShellWindow, name: string, ...args: unknown[]) {
    const handler = this.commands.get(name);
    if (!handler) throw Error(`Unavailable command: ${name}`);
    return handler(win, ...args);
  }
  watch(observer: Watch) {
    this.observers.push(observer);
  }
  mount(tab: LiveTab, wc: WebContents) {
    for (const observer of this.observers) observer(tab, wc);
  }
}
