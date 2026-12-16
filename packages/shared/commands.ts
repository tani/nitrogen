import type { ExtensionId, Extensions } from "./extensions.ts";
import { panelNames } from "./chrome.ts";

function command(
  label: string,
  key = "",
  feature?: ExtensionId,
  scope: "global" | "search" | "address" = "global",
) {
  return { label, key, feature, scope };
}

export const commands = {
  settings: command("設定", "Mod+,"),
  newTab: command("新しいタブ", "Mod+T"),
  window: command("新しいウィンドウ", "Mod+N"),
  closeTab: command("タブを閉じる", "Mod+W"),
  closeWindow: command("ウィンドウを閉じる", "Mod+Shift+W"),
  reopen: command("閉じたタブを開く", "Mod+Shift+T"),
  previousTab: command("前のタブ", "Ctrl+Shift+Tab"),
  nextTab: command("次のタブ", "Ctrl+Tab"),
  tab1: command("タブ 1", "Mod+1"),
  tab2: command("タブ 2", "Mod+2"),
  tab3: command("タブ 3", "Mod+3"),
  tab4: command("タブ 4", "Mod+4"),
  tab5: command("タブ 5", "Mod+5"),
  tab6: command("タブ 6", "Mod+6"),
  tab7: command("タブ 7", "Mod+7"),
  tab8: command("タブ 8", "Mod+8"),
  tab9: command("最後のタブ", "Mod+9"),
  duplicate: command("タブを複製"),
  mute: command("タブの消音を切り替える"),
  closeOthers: command("ほかのタブを閉じる"),
  closeRight: command("後ろのタブを閉じる"),
  merge: command("ウィンドウを集める"),
  undo: command("取り消す", "Mod+Z"),
  redo: command("やり直す", "Mod+Shift+Z"),
  cut: command("カット", "Mod+X"),
  copy: command("コピー", "Mod+C"),
  paste: command("ペースト", "Mod+V"),
  pasteAndMatchStyle: command("ペーストしてスタイルを合わせる", "Mod+Alt+Shift+V"),
  selectAll: command("すべてを選択", "Mod+A"),
  find: command("ページ内を検索…", "Mod+F", "find-in-page"),
  findNext: command("次を検索", "Mod+G", "find-in-page"),
  findPrevious: command("前を検索", "Mod+Shift+G", "find-in-page"),
  findEnter: command("検索欄：次を検索", "Enter", "find-in-page", "search"),
  findBack: command("検索欄：前を検索", "Shift+Enter", "find-in-page", "search"),
  findClose: command("検索を終了", "Escape", "find-in-page", "search"),
  address: command("アドレスバーを選択", "Mod+L"),
  cancelAddress: command("アドレスの編集を中止", "Escape", undefined, "address"),
  suggestionNext: command("次のアドレス候補", "ArrowDown", undefined, "address"),
  suggestionPrevious: command("前のアドレス候補", "ArrowUp", undefined, "address"),
  suggestionChoose: command("アドレス候補を開く", "Enter", undefined, "address"),
  back: command("戻る", "Mod+["),
  forward: command("進む", "Mod+]"),
  reload: command("ページを再読み込み", "Mod+R"),
  hardReload: command("キャッシュを無視して再読み込み", "Mod+Shift+R"),
  stop: command("読み込みを停止", "Escape"),
  sidebar: command("サイドバーを隠す", "Mod+Ctrl+S"),
  fullscreen: command("フルスクリーンを切り替える", "Mod+Ctrl+F"),
  zoomIn: command("拡大", "Mod+=", "zoom"),
  zoomOut: command("縮小", "Mod+-", "zoom"),
  zoomReset: command("実際のサイズ", "Mod+0", "zoom"),
  site: command("サイト情報"),
  share: command("ページを共有…", "Mod+Shift+S", "share"),
  pip: command("ピクチャ・イン・ピクチャ", "Mod+Shift+P", "pip"),
  personal: command("個人コンテナで開く", "", "containers"),
  work: command("仕事コンテナで開く", "", "containers"),
  private: command("一時コンテナで開く", "", "containers"),
  savePage: command("ページを保存…", "Mod+S", "downloads"),
  print: command("プリント…", "Mod+P", "downloads"),
  pdf: command("PDF として書き出す…", "", "downloads"),
  translate: command("ページ翻訳", "", "translate"),
  book: command("ブックマークを切り替える", "Mod+D", "bookmarks"),
  bookmarks: command(panelNames.bookmarks, "Mod+Alt+B", "bookmarks"),
  rss: command(panelNames.rss, "", "rss"),
  subscribeFeed: command("フィードを購読", "", "rss"),
  userscripts: command(panelNames.userscripts, "", "userscripts"),
  nostr: command(panelNames.nostr, "", "nostr"),
  history: command(panelNames.history, "Mod+Y", "history"),
  downloads: command(panelNames.downloads, "Mod+Alt+L", "downloads"),
};
export type Action = keyof typeof commands;
export type Bindings = Partial<Record<Action, string>>;
export const actions = Object.keys(commands) as Action[];
export function available(id: Action, enabled: Extensions) {
  const feature = commands[id].feature;
  return !feature || enabled[feature];
}

export function binding(id: Action, overrides: Bindings | undefined, mac: boolean) {
  const value = overrides?.[id];
  if (value !== undefined) return value;
  if (!mac) {
    if (id === "fullscreen") return "F11";
    if (id === "sidebar") return "Ctrl+Shift+B";
    if (id === "pasteAndMatchStyle") return "Ctrl+Shift+V";
    if (id === "history") return "Ctrl+H";
    if (id === "downloads") return "Ctrl+J";
  }
  return commands[id].key.replace("Mod", mac ? "Cmd" : "Ctrl");
}

export function bindingConflict(
  id: Action,
  value: string,
  overrides: Bindings | undefined,
  mac: boolean,
) {
  if (!value) return;
  return actions.find(
    (other) =>
      other !== id &&
      binding(other, overrides, mac) === value &&
      (commands[id].scope === commands[other].scope ||
        (value !== "Escape" && [commands[id].scope, commands[other].scope].includes("global"))),
  );
}

export function assignable(id: Action, value: string) {
  return (
    /^(Cmd|Ctrl|Alt)\+/.test(value) ||
    /^F\d+$/.test(value) ||
    (commands[id].scope !== "global" &&
      /^(Shift\+)?(Enter|Escape|ArrowUp|ArrowDown)$/.test(value)) ||
    (id === "stop" && value === "Escape")
  );
}

// Validate the complete set, not intermediate states of a key swap.
export function checkedBindings(input: unknown, mac: boolean): Bindings {
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw Error("キーバインドの形式が不正です。");
  const result: Bindings = {};
  for (const id of actions) {
    if (!Object.hasOwn(input, id)) continue;
    const value = (input as Bindings)[id];
    if (typeof value !== "string") throw Error("キーバインドの形式が不正です。");
    if (value) {
      const parts = value.split("+");
      const key = parts.pop()!;
      const canonical = chord(
        "",
        key,
        parts.includes("Cmd"),
        parts.includes("Ctrl"),
        parts.includes("Alt"),
        parts.includes("Shift"),
      );
      if (value !== canonical || !assignable(id, value))
        throw Error(`「${commands[id].label}」のキーバインドが不正です。`);
    }
    result[id] = value;
  }
  for (const id of actions) {
    const value = result[id];
    if (value && bindingConflict(id, value, result, mac))
      throw Error(`「${commands[id].label}」のキーバインドが重複しています。`);
  }
  return result;
}

export function displayKey(value: string, mac: boolean) {
  if (!mac) return value;
  const parts = value.split("+");
  const key = parts.pop()!;
  return (
    (parts.includes("Ctrl") ? "⌃" : "") +
    (parts.includes("Alt") ? "⌥" : "") +
    (parts.includes("Shift") ? "⇧" : "") +
    (parts.includes("Cmd") ? "⌘" : "") +
    (key === "Escape" ? "Esc" : key)
  );
}

const symbols: Record<string, string> = {
  Equal: "=",
  Minus: "-",
  Comma: ",",
  Period: ".",
  BracketLeft: "[",
  BracketRight: "]",
  Slash: "/",
  Backslash: "\\",
  Semicolon: ";",
  Quote: "'",
  Backquote: "`",
  Space: "Space",
  NumpadAdd: "=",
  NumpadSubtract: "-",
  NumpadEnter: "Enter",
};
export function chord(
  code: string,
  key: string,
  meta: boolean,
  ctrl: boolean,
  alt: boolean,
  shift: boolean,
) {
  const base = symbols[code] ?? (/^(Key[A-Z]|Digit\d)$/.test(code) ? code.slice(-1) : key);
  if (
    !/^(?:[A-Za-z0-9=,./;`'[\]\\-]|F(?:[1-9]|1\d|2[0-4])|Escape|Enter|Tab|Space|Backspace|Delete|Home|End|PageUp|PageDown|Arrow(?:Up|Down|Left|Right))$/.test(
      base,
    )
  )
    return "";
  return (
    (meta ? "Cmd+" : "") +
    (ctrl ? "Ctrl+" : "") +
    (alt ? "Alt+" : "") +
    (shift ? "Shift+" : "") +
    (base.length === 1 ? base.toUpperCase() : base)
  );
}
