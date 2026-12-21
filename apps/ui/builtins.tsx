import { lazy, useEffect, useState, type Dispatch, type SetStateAction } from "react";
import { containerNames, hasPreview, panelNames } from "@nitrogen-browser/shared/chrome";
import { Icon, containers } from "@nitrogen-browser/shared/Icon";
import { commands } from "@nitrogen-browser/shared/commands";
import { CommandButton } from "@nitrogen-browser/shared/ui/CommandButton";
import { Switch } from "@nitrogen-browser/shared/Switch";
import { run, type MenuAction, type State, type Tab } from "@nitrogen-browser/shared/model";
import { Favicon } from "@nitrogen-browser/tabs/Favicon";
import { Reader } from "@nitrogen-browser/rss/Reader";
import { FeedButton, subscribeFeed } from "@nitrogen-browser/rss/Subscription";
import { Library } from "@nitrogen-browser/bookmarks/Library";
import { Signer } from "@nitrogen-browser/nostr/Signer";
// Bun's HTML entry links only the initial CSS bundle, not lazy chunks.
import "@nitrogen-browser/scripts/Manager.module.css";
import { Landscape } from "./Landscape";
import { FindBar, FindButton } from "./FindBar";
import { Downloads, DownloadStatus } from "./Downloads";
import { History } from "./History";
import css from "./Shell.module.css";

const { extensions } = window.host;
const views = {
  bookmarks: { icon: "bookmarks", Panel: Library },
  rss: { icon: "rss", Panel: Reader },
  userscripts: {
    icon: "code",
    // Load Shiki and its grammar only if the user opens the script editor.
    Panel: lazy(async () => ({
      default: (await import("@nitrogen-browser/scripts/Manager")).Manager,
    })),
  },
  nostr: { icon: "hub", Panel: Signer },
  history: { icon: "history", Panel: History },
  downloads: { icon: "downloads", Panel: Downloads },
} as const;

const panels = (Object.keys(panelNames) as (keyof typeof panelNames)[])
  .filter((id) => extensions[id])
  .map((id) => ({ id, name: panelNames[id], ...views[id] }));

const toolbar = (
  [
    {
      id: "translate",
      action: "translate",
      invoke: (tab: Tab) => !hasPreview(tab) && run("translate", tab.id),
      Button: Translate,
    },
    {
      id: "find-in-page",
      action: "find",
      invoke: (tab: Tab) => !hasPreview(tab) && run("find", tab.id, "open"),
      Button: FindButton,
    },
    {
      id: "pip",
      action: "pip",
      invoke: (tab: Tab) => tab.video && run("pip", tab.id),
      Button: PictureInPicture,
    },
    {
      id: "rss",
      action: "subscribeFeed",
      invoke: subscribeFeed,
      Button: FeedButton,
    },
    { id: "share", action: "share", invoke: share, Button: Share },
    { id: "bookmarks", action: "book", invoke: () => run("book"), Button: Bookmark },
  ] as const
).filter(({ id }) => extensions[id]);

export const builtins = {
  panels,
  toolbar,
  FindBar: extensions["find-in-page"] ? FindBar : null,
  TabAction: extensions["tab-sleep"] ? Rest : null,
  Footer: extensions.adblock ? Shield : null,
  DownloadStatus: extensions.downloads ? DownloadStatus : null,
  Home: extensions["new-tab"] ? NewTab : null,
  TabIcon: extensions.favicon ? Favicon : null,
  search: extensions.search
    ? (text: string) => "https://duckduckgo.com/?q=" + encodeURIComponent(text)
    : null,
};

export function subscribe(set: Dispatch<SetStateAction<State>>) {
  window.host.listen(set);
  if (extensions.adblock) window.host.count((blocked) => set((prev) => ({ ...prev, blocked })));
}

export function useContainers(tab?: Tab) {
  const [preferred, setPreferred] = useState<Tab["c"]>("personal");
  const box = extensions.containers ? (tab?.c ?? preferred) : "personal";
  useEffect(() => {
    if (extensions.containers && tab) setPreferred(tab.c);
  }, [tab?.c]);
  useEffect(() => {
    if (extensions.containers && window.host.mac) run("container", box);
  }, [box]);
  function choose(action: MenuAction) {
    if (!extensions.containers || !Object.hasOwn(containerNames, action)) return;
    const c = action as Tab["c"];
    if (!tab) setPreferred(c);
    else if (tab.c !== c) run("new", tab.u, c);
  }
  const selector = extensions.containers && (
    <div className={css.container}>
      <Icon name={containers[box]} size={16} />
      <select
        aria-label="コンテナ"
        title={tab ? "別のコンテナで開く" : "コンテナを選択"}
        value={box}
        onChange={(e) => choose(e.target.value as Tab["c"])}
      >
        {Object.entries(containerNames).map(([key, name]) => (
          <option key={key} value={key}>
            {name}
            {tab && key !== box ? "で開く" : ""}
          </option>
        ))}
      </select>
      <Icon name="container" size={13} />
    </div>
  );
  return { box, selector, choose };
}

interface ToolProps {
  tab: Tab;
  state: State;
  onClick: () => void;
}

function share(tab: Tab) {
  const button = document.getElementById("share");
  if (!button || tab.failure) return;
  const { left, bottom } = button.getBoundingClientRect();
  return run("share", tab.id, { x: Math.round(left), y: Math.round(bottom + 4) });
}

function Share({ state, tab, onClick }: ToolProps) {
  return (
    <CommandButton
      action="share"
      state={state}
      id="share"
      aria-haspopup="menu"
      disabled={!!tab.failure}
      onClick={onClick}
    />
  );
}

function PictureInPicture({ state, tab, onClick }: ToolProps) {
  if (!tab.video) return null;
  const active = tab.video === "pip";
  const label = active ? "ピクチャ・イン・ピクチャを終了" : commands.pip.label;
  return (
    <CommandButton
      action="pip"
      state={state}
      aria-pressed={active}
      title={label}
      onClick={onClick}
    />
  );
}

function Translate({ state, tab, onClick }: ToolProps) {
  return (
    <CommandButton
      action="translate"
      state={state}
      className={css.translate}
      title={
        tab.translation === "原文"
          ? "原文に戻す"
          : tab.translation
            ? "翻訳を中止して原文に戻す"
            : "日本語に翻訳 · Built with PLaMo"
      }
      aria-pressed={!!tab.translation}
      onClick={onClick}
    >
      {tab.translation && <span>{tab.translation}</span>}
    </CommandButton>
  );
}

function Bookmark({ state, tab, onClick }: ToolProps) {
  const bookmarked = state.books.includes(tab.u);
  return (
    <CommandButton
      action="book"
      state={state}
      className={css.bookmark}
      aria-label="ブックマーク切替"
      title={bookmarked ? "ブックマークを削除" : "ブックマークに追加"}
      aria-pressed={bookmarked}
      onClick={onClick}
    />
  );
}

function Rest({ disabled }: { disabled: boolean }) {
  function rest() {
    const excluded = extensions["tab-policies"] ? "常駐・保護・" : "";
    if (
      confirm(
        `このウィンドウのバックグラウンドタブを休止しますか？ ${excluded}音声再生・入力検出済みのタブは除外します。再表示時に再読み込みされ、未保存のページ状態は失われる場合があります。`,
      )
    )
      run("rest");
  }
  return (
    <button
      title="未使用のタブを休止"
      aria-label="未使用のタブを休止"
      disabled={disabled}
      onClick={rest}
    >
      <Icon name="rest" size={16} />
    </button>
  );
}

function Shield({ state }: { state: State }) {
  return (
    <footer>
      <label>
        <Icon name={state.shield ? "protected" : "shield"} size={22} />
        <span>
          広告ブロック
          <small>
            {state.shield ? state.mode : "オフ"} · {state.blocked.toLocaleString()} 件を遮断
          </small>
        </span>
        <Switch label="広告ブロック" checked={state.shield} onChange={() => run("shield")} />
      </label>
    </footer>
  );
}

function NewTab() {
  return (
    <>
      <Landscape />
      <h1 className={css.wordmark}>Nitrogen Browser</h1>
    </>
  );
}
