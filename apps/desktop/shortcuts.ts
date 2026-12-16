import type { WebContents } from "electron";
import {
  actions,
  available,
  binding,
  chord,
  commands,
  type Action,
} from "@sumi/shared/commands.ts";
import type { MenuAction } from "@sumi/shared/model";
import type { ShellWindow } from "@sumi/tabs";
import type { Context } from "./extensions.ts";
import { installMenu } from "./menu.ts";

const mac = process.platform === "darwin";
export function shortcuts({ db, enabled, save, sendTo }: Context) {
  const keys = new Map<string, Action>();
  const remappedEditingKeys = new Set<string>();
  const key = (id: Action) => binding(id, db.bindings, mac);
  function invoke(win: ShellWindow, id: MenuAction, target?: WebContents) {
    const guest = win.current?.v?.webContents;
    const focused = target ?? (guest?.isFocused() ? guest : win.webContents);
    switch (id) {
      case "copy":
      case "cut":
      case "paste":
      case "pasteAndMatchStyle":
      case "undo":
      case "redo":
      case "selectAll":
        focused[id]();
        return;
      case "closeWindow":
        return win.close();
      case "fullscreen":
        return win.setFullScreen(!win.isFullScreen());
      case "address":
      case "newTab":
      case "settings":
      case "site":
        win.webContents.focus();
    }
    win.webContents.send("menu", id);
  }
  function install() {
    keys.clear();
    remappedEditingKeys.clear();
    // Chromium otherwise still executes its own edit shortcut after reassignment.
    for (const id of [
      "copy",
      "cut",
      "paste",
      "pasteAndMatchStyle",
      "undo",
      "redo",
      "selectAll",
    ] as const) {
      const original = binding(id, undefined, mac);
      if (key(id) !== original) remappedEditingKeys.add(original);
    }
    for (const id of actions) {
      if (!available(id, enabled) || commands[id].scope !== "global") continue;
      const value = key(id);
      if (value) keys.set(value, id);
    }
    if (mac) installMenu(enabled, key, invoke);
  }
  function change(win: ShellWindow, id: Action, value?: string) {
    const next = value ?? binding(id, undefined, mac);
    const conflict =
      next &&
      actions.find(
        (other) =>
          other !== id &&
          key(other) === next &&
          (commands[id].scope === commands[other].scope ||
            (next !== "Escape" && [commands[id].scope, commands[other].scope].includes("global"))),
      );
    if (conflict) {
      win.shortcutError = `「${commands[conflict].label}」で使用中です。先に解除してください。`;
      sendTo(win);
      return;
    }
    const overrides = (db.bindings ??= {});
    if (value === undefined) delete overrides[id];
    else overrides[id] = value;
    install();
    save();
  }
  function configure(win: ShellWindow, id: Action | null, mode: string) {
    if (id !== null && (!Object.hasOwn(commands, id) || !available(id, enabled)))
      throw Error("Unknown command");
    win.shortcutError = undefined;
    win.recording = undefined;
    if (mode === "record") {
      win.recording = id ?? undefined;
      sendTo(win);
    } else if (mode === "reset" && id === null) {
      delete db.bindings;
      install();
      save();
    } else if (id && (mode === "clear" || mode === "reset"))
      change(win, id, mode === "clear" ? "" : undefined);
    else throw Error("Invalid binding");
  }
  function watch(wc: WebContents, owner: () => ShellWindow) {
    wc.on("before-input-event", (event, input) => {
      if (input.type !== "keyDown" || input.isComposing) return;
      const win = owner();
      const shell = wc === win.webContents;
      if (!shell && win.current?.v?.webContents !== wc) return;
      const { key: name, code, meta, control, alt, shift } = input;
      const value = chord(code, name, meta, control, alt, shift);
      const recording = win.recording;
      if (shell && recording) {
        event.preventDefault();
        if (!value || input.isAutoRepeat) return;
        win.recording = undefined;
        if (
          !meta &&
          !control &&
          !alt &&
          !/^F\d+$/.test(value) &&
          !(
            commands[recording].scope !== "global" &&
            /^(Shift\+)?(Enter|Escape|ArrowUp|ArrowDown)$/.test(value)
          ) &&
          !(recording === "stop" && value === "Escape")
        ) {
          win.shortcutError = "文字入力を妨げないように修飾キーを組み合わせてください。";
          sendTo(win);
        } else change(win, recording, value);
        return;
      }
      if (!value) return;
      const tab = win.current;
      let id = keys.get(value);
      if (!id && remappedEditingKeys.has(value)) {
        event.preventDefault();
        return;
      }
      if (tab?.find && !shell && value === key("findClose")) id = "findClose";
      if (!id && name === "+" && shift)
        id =
          keys.get(chord(code, name, meta, control, alt, false)) === "zoomIn"
            ? "zoomIn"
            : undefined;
      if (
        !id ||
        (id === "stop" && (!tab?.loading || (shell && value === "Escape"))) ||
        ((id === "findNext" || id === "findPrevious") && !tab?.find)
      )
        return;
      event.preventDefault();
      invoke(win, id, wc);
    });
  }
  return { install, watch, configure, invoke };
}
