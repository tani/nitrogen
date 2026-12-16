import { lazy, Suspense, useState, useRef, useEffect, useEffectEvent } from "react";
import { createRoot } from "react-dom/client";
import { containerNames, panelNames, sidebarWidth, toolbarHeight } from "@sumi/shared/chrome";
import { Icon, containers } from "@sumi/shared/Icon";
import { Switch } from "@sumi/shared/Switch";
import { type MenuAction, type State, run } from "@sumi/shared/model";
import { Favicon } from "@sumi/tabs/Favicon";
import { Stacks } from "@sumi/tabs/Stacks";
import { Reader } from "@sumi/rss/Reader";
import { Library } from "@sumi/bookmarks/Library";
import { Signer } from "@sumi/nostr/Signer";
import { Landscape } from "./Landscape";
import css from "./Shell.module.css";

// Load Shiki and its grammar only if the user opens the script editor.
const Manager = lazy(async () => ({ default: (await import("@sumi/scripts/Manager")).Manager }));
const panels = [
  { name: panelNames[0], icon: "bookmarks", Panel: Library },
  { name: panelNames[1], icon: "rss", Panel: Reader },
  { name: panelNames[2], icon: "code", Panel: Manager },
  { name: panelNames[3], icon: "hub", Panel: Signer },
] as const;

function Wordmark() {
  return (
    <h1 className={css.wordmark}>
      <svg width="72" height="56" viewBox="0 0 72 56" fill="currentColor" aria-hidden="true">
        <circle cx="48" cy="12" r="8" />
        <path d="M1 45C14 36 22 9 31 9S45 36 71 42C50 44 38 34 30 24C22 33 15 42 1 45Z" />
        <path d="M9 50C20 47 26 41 31 34C37 41 45 46 61 48C47 53 36 49 31 46C24 50 17 52 9 50Z" />
      </svg>
      Sumi
    </h1>
  );
}

function App() {
  const [editorOpened, openEditor] = useState(false);
  const [state, set] = useState<State>({
    sidebarHidden: false,
    canGoBack: false,
    canGoForward: false,
    windowCount: 1,
    tabs: [],
    books: [],
    feeds: [],
    scripts: [],
    shield: true,
    mode: "Basic",
    blocked: 0,
  });
  const [page, choose] = useState(-1),
    [error, warn] = useState(""),
    [box, container] = useState<keyof typeof containers>("personal");
  const address = useRef<HTMLInputElement>(null),
    tab = state.tabs.find((t) => t.id === state.active);
  const home = !tab && page === -1;
  const bookmarked = !!tab && state.books.includes(tab.u);
  function select(i: number) {
    if (panels[i]?.Panel === Manager) openEditor(true);
    choose(i);
    warn("");
    run("show", null);
  }
  function newTab() {
    select(-1);
    address.current!.value = "";
    if (home) address.current!.focus();
  }
  function launch(url: string) {
    run("new", url, box);
  }
  const onMenu = useEffectEvent((action: MenuAction) => {
    switch (action) {
      case "newTab":
        return newTab();
      case "address":
        return address.current!.select();
      case "closeTab":
        if (tab) run("close", tab.id);
        else if (state.tabs.length) run("show", state.tabs.at(-1)!.id);
        else window.close();
        return;
      case "sidebar":
        return void run("sidebar");
      case "personal":
      case "work":
      case "private":
        return container(action);
      case "translate":
        if (tab) run("translate", tab.id);
        return;
      case "back":
      case "forward":
      case "reload":
      case "book":
        if (tab) run(action);
        return;
      default:
        select(panelNames.indexOf(action));
    }
  });
  useEffect(() => {
    window.host.listen(set);
    window.host.menu(onMenu);
    window.host.count((blocked) => set((prev) => ({ ...prev, blocked })));
    window.addEventListener("unhandledrejection", (e) => warn(String(e.reason)));
    run("init");
  }, []);
  useEffect(() => {
    if (tab) container(tab.c);
    address.current!.value = tab?.u || "";
    warn("");
  }, [tab?.id]);
  useEffect(() => {
    if (document.activeElement !== address.current) address.current!.value = tab?.u || "";
  }, [tab?.u, tab?.notice]);
  useEffect(() => {
    if (home) address.current?.focus();
  }, [home]);
  useEffect(() => {
    document.title = tab ? tab.title || tab.u : (panels[page]?.name ?? "新しいタブ");
  }, [page, tab?.title, tab?.u]);
  useEffect(() => {
    if (window.host.mac) run("container", box);
  }, [box]);
  const sidebarLabel = state.sidebarHidden ? "サイドバーを表示" : "サイドバーを隠す";
  const sidebarToggle = (
    <button
      title={sidebarLabel}
      aria-label={sidebarLabel}
      aria-expanded={!state.sidebarHidden}
      aria-controls="sidebar"
      onClick={() => run("sidebar")}
    >
      <Icon name="sidebar" size={19} />
    </button>
  );
  return (
    <div className={css.shell} data-collapsed={state.sidebarHidden} data-mac={window.host.mac}>
      <aside id="sidebar" className={css.sidebar} hidden={state.sidebarHidden}>
        <div className={css.titlebar}>
          {!window.host.mac && <strong>Sumi</strong>}
          <button
            aria-label="新しいウィンドウ"
            title="新しいウィンドウ"
            onClick={() => run("window")}
          >
            <Icon name="window" />
          </button>
          {!state.sidebarHidden && sidebarToggle}
        </div>
        <button className={css.newTab} aria-label="新しいタブ" aria-current={home} onClick={newTab}>
          <Icon name="add" size={20} />
          新しいタブ
        </button>
        <h2 className={css.library}>ライブラリ</h2>
        <nav aria-label="ライブラリ">
          {panels.map(({ name, icon }, i) => (
            <button key={name} aria-current={!tab && page === i} onClick={() => select(i)}>
              <Icon name={icon} />
              {name}
            </button>
          ))}
        </nav>
        {state.windowCount > 1 && (
          <button
            className={css.merge}
            title="すべてのタブをこのウィンドウに移動"
            onClick={() => run("merge")}
          >
            <Icon name="merge" size={16} />
            ウィンドウを集める <b>{state.windowCount}</b>
          </button>
        )}
        <div className={css.rest}>
          <h2>タブ</h2>
          <button
            title="未使用のタブを休止"
            aria-label="未使用のタブを休止"
            disabled={!state.tabs.length}
            onClick={() => {
              if (
                confirm(
                  "このウィンドウのバックグラウンドタブを休止しますか？ 常駐・保護・音声再生・入力検出済みのタブは除外します。再表示時に再読み込みされ、未保存のページ状態は失われる場合があります。",
                )
              )
                run("rest");
            }}
          >
            <Icon name="rest" size={16} />
          </button>
        </div>
        <Stacks {...state} />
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
      </aside>
      <header className={home ? css.home : css.bar}>
        {home && (
          <>
            <Landscape />
            <Wordmark />
          </>
        )}
        {state.sidebarHidden && <div className={css.reveal}>{sidebarToggle}</div>}
        {tab && (
          <div className={css.navigation}>
            <button
              aria-label="戻る"
              title="戻る"
              disabled={!state.canGoBack}
              onClick={() => run("back")}
            >
              <Icon name="back" size={20} />
            </button>
            <button
              aria-label="進む"
              title="進む"
              disabled={!state.canGoForward}
              onClick={() => run("forward")}
            >
              <Icon name="forward" size={20} />
            </button>
          </div>
        )}
        <form
          id="address"
          className={css.address}
          onSubmit={(e) => {
            e.preventDefault();
            let u = address.current!.value.trim();
            if (!u) return;
            if (/\s/.test(u) || (!/[.:]/.test(u) && u !== "localhost"))
              u = "https://duckduckgo.com/?q=" + encodeURIComponent(u);
            warn("");
            address.current!.blur();
            run("go", u, box);
          }}
        >
          {tab ? <Favicon key={tab.id} tab={tab} /> : <Icon name="search" size={home ? 21 : 16} />}
          <input
            ref={address}
            aria-label="URL または検索語"
            placeholder="検索または URL を入力"
            autoComplete="off"
            onFocus={(e) => e.currentTarget.select()}
            onKeyDown={(e) => {
              if (e.key === "Escape" && !e.nativeEvent.isComposing) {
                e.currentTarget.value = tab?.u || "";
                e.currentTarget.blur();
                warn("");
              }
            }}
          />
          {tab && (
            <button
              type="button"
              aria-label="再読み込み"
              title="再読み込み"
              onClick={() => run("reload")}
            >
              <Icon name="refresh" size={15} />
            </button>
          )}
          <div className={css.container}>
            <Icon name={containers[box]} size={16} />
            <select
              aria-label="コンテナ"
              value={box}
              onChange={(e) => container(e.target.value as keyof typeof containers)}
            >
              {Object.entries(containerNames).map(([key, name]) => (
                <option key={key} value={key}>
                  {name}
                </option>
              ))}
            </select>
            <Icon name="container" size={13} />
          </div>
          {home && (
            <button className={css.go} type="submit" aria-label="開く" title="開く">
              <Icon name="go" size={20} />
            </button>
          )}
        </form>
        {tab && (
          <div className={css.tools}>
            <button
              className={css.translate}
              title={
                tab.translation === "原文"
                  ? "原文に戻す"
                  : tab.translation
                    ? "翻訳を中止して原文に戻す"
                    : "日本語に翻訳 · Built with PLaMo"
              }
              aria-label="ページ翻訳"
              aria-pressed={!!tab.translation}
              onClick={() => run("translate", tab.id)}
            >
              <Icon name="translate" />
              {tab.translation && <span>{tab.translation}</span>}
            </button>
            <button
              aria-label="ブックマーク切替"
              title={bookmarked ? "ブックマークを削除" : "ブックマークに追加"}
              aria-pressed={bookmarked}
              onClick={() => run("book")}
            >
              <Icon name="bookmark" />
            </button>
          </div>
        )}
        {!home && (
          <button
            className={css.plus}
            aria-label="新しいタブを開く"
            title="新しいタブ"
            onClick={newTab}
          >
            <Icon name="add" size={20} />
          </button>
        )}
      </header>
      <main className={css.main} hidden={home || !!tab}>
        {page >= 0 && <h1>{panels[page].name}</h1>}
        {panels.map(({ name, Panel }, i) => (
          <section key={name} hidden={page !== i}>
            {(Panel !== Manager || editorOpened) && (
              <Suspense fallback={<p>読み込み中…</p>}>
                <Panel state={state} launch={launch} />
              </Suspense>
            )}
          </section>
        ))}
      </main>
      {error && (
        <output className={css.error} role="alert" onClick={() => warn("")}>
          {error}
        </output>
      )}
    </div>
  );
}
const root = document.documentElement;
root.style.setProperty("--sidebar-width", `${sidebarWidth}px`);
root.style.setProperty("--toolbar-height", `${toolbarHeight}px`);
createRoot(document.getElementById("root")!).render(<App />);
