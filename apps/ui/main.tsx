import { Suspense, useState, useRef, useEffect, useEffectEvent } from "react";
import { createRoot } from "react-dom/client";
import { hasPreview, sidebarWidth, toolbarHeight } from "@sumi/shared/chrome";
import { Icon } from "@sumi/shared/Icon";
import { type MenuAction, type State, run } from "@sumi/shared/model";
import { Stacks } from "@sumi/tabs/Stacks";
import { builtins, subscribe, useContainers } from "./builtins";
import { Settings, matches } from "./Settings";
import { useSuggestions } from "./History";
import css from "./Shell.module.css";

const {
  panels,
  toolbar,
  TabAction,
  Footer,
  Home,
  TabIcon,
  search,
  FindBar,
  FeedPage,
  InstallPage,
  DownloadStatus,
} = builtins;
type Page = (typeof panels)[number];

function App() {
  const [opened, open] = useState<Page[]>([]);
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
  const [page, choose] = useState<Page>(),
    [error, warn] = useState("");
  const address = useRef<HTMLInputElement>(null),
    editing = useRef(false),
    tab = state.tabs.find((t) => t.id === state.active);
  const { box, selector, choose: chooseContainer } = useContainers(tab);
  const [settings, showSettings] = useState<"settings" | "site">();
  const [link, preview] = useState<{ id: number; url: string }>();
  const suggestions = useSuggestions({ tab, box, address, state });
  const home = !tab && !page && !settings;
  const content = useRef<HTMLElement>(null);
  useEffect(() => {
    content.current?.scrollTo(0, 0);
  }, [page, settings, tab?.id, tab?.feed?.headlines !== undefined, tab?.scriptPreview]);
  function preferences(which: "settings" | "site") {
    suggestions.dismiss();
    choose(undefined);
    showSettings(which);
    run("show", null);
    run("settings", tab?.id ?? state.settingsTab ?? 0);
  }
  function finishSettings() {
    showSettings(undefined);
    run("settings", null);
    if (state.settingsTab) run("show", state.settingsTab);
  }
  function select(panel?: Page) {
    suggestions.dismiss();
    if (settings) {
      showSettings(undefined);
      run("settings", null);
    }
    // Keep drafts and panel state alive after the first visit.
    if (panel && !opened.includes(panel)) open([...opened, panel]);
    choose(panel);
    warn("");
    run("show", null);
  }
  function newTab() {
    select();
    address.current!.value = "";
    if (home) address.current!.focus();
  }
  function launch(url: string) {
    run("new", url, box);
  }
  const onMenu = useEffectEvent((action: MenuAction) => {
    switch (action) {
      case "settings":
      case "site":
        return preferences(action);
      case "window":
      case "merge":
      case "reopen":
      case "nextTab":
      case "previousTab":
        return void run(action);
      case "tab1":
      case "tab2":
      case "tab3":
      case "tab4":
      case "tab5":
      case "tab6":
      case "tab7":
      case "tab8":
      case "tab9":
        return void run("tabNumber", Number(action.slice(-1)));
      case "duplicate":
      case "mute":
      case "closeOthers":
      case "closeRight":
      case "zoomIn":
      case "zoomOut":
      case "zoomReset":
      case "hardReload":
      case "stop":
      case "print":
      case "pdf":
      case "savePage":
        if (tab) run(action);
        return;
      case "findClose":
        if (tab && state.findFocus) run("find", tab.id, "close");
        return;
      case "newTab":
        return newTab();
      case "address":
        return address.current!.select();
      case "closeTab":
        if (settings && !tab) return finishSettings();
        if (tab) run("close", tab.id);
        else if (state.tabs.length) run("show", "recent");
        else window.close();
        return;
      case "findNext":
      case "findPrevious":
        if (FindBar && tab && state.findFocus)
          run("find", tab.id, action === "findNext" ? "next" : "previous");
        return;
      case "sidebar":
        return void run("sidebar");
      case "back":
      case "forward":
      case "reload":
        if (tab) run(action);
        return;
      default: {
        const panel = panels.find(({ id, name }) => id === action || name === action);
        if (panel) return select(panel);
        const tool = toolbar.find((tool) => tool.action === action);
        if (tool) {
          if (tab) tool.invoke(tab);
          return;
        }
        chooseContainer(action);
      }
    }
  });
  useEffect(() => {
    subscribe(set);
    window.host.menu(onMenu);
    window.host.target((id, url) => preview(url ? { id, url } : undefined));
    window.addEventListener("unhandledrejection", (e) => warn(String(e.reason)));
    run("init");
  }, []);
  useEffect(() => {
    editing.current = false;
    preview(undefined);
    if (tab) showSettings(undefined);
    address.current!.value = tab?.u || "";
    warn("");
  }, [tab?.id]);
  useEffect(() => {
    if (!editing.current) address.current!.value = tab?.u || "";
  }, [tab?.u]);
  useEffect(() => {
    if (home) address.current?.focus();
  }, [home]);
  useEffect(() => {
    document.title = tab ? tab.title || tab.u : settings ? "設定" : (page?.name ?? "新しいタブ");
  }, [page, settings, tab?.title, tab?.u]);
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
          <button aria-label="設定" title="設定" onClick={() => preferences("settings")}>
            <Icon name="settings" />
          </button>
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
        {panels.length > 0 && (
          <>
            <h2 className={css.library}>ライブラリ</h2>
            <nav aria-label="ライブラリ">
              {panels.map((panel) => (
                <button
                  key={panel.name}
                  aria-current={!tab && page === panel}
                  onClick={() => select(panel)}
                >
                  <Icon name={panel.icon} />
                  {panel.name}
                </button>
              ))}
            </nav>
          </>
        )}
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
          {TabAction && <TabAction disabled={!state.tabs.length} />}
        </div>
        <Stacks tabs={state.tabs} active={state.active} />
        {DownloadStatus && (
          <DownloadStatus
            state={state}
            onClick={() => select(panels.find((p) => p.id === "downloads"))}
          />
        )}
        {Footer && <Footer state={state} />}
      </aside>
      <header className={home ? css.home : css.bar}>
        {home && Home && <Home />}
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
            suggestions.dismiss();
            let u = address.current!.value.trim();
            if (!u) return;
            if (/\s/.test(u) || (!/[.:]/.test(u) && u !== "localhost")) {
              if (!search) return warn("URL を入力してください");
              u = search(u);
            }
            warn("");
            address.current!.blur();
            // The destination may open in a different tab or window.
            address.current!.value = tab?.u ?? "";
            run("go", u, box);
          }}
        >
          {tab ? (
            <button
              type="button"
              title="サイト情報"
              aria-label="サイト情報"
              onClick={() => preferences("site")}
            >
              {TabIcon ? <TabIcon key={tab.id} tab={tab} /> : <Icon name="site" size={16} />}
            </button>
          ) : (
            search && <Icon name="search" size={home ? 21 : 16} />
          )}
          <input
            ref={address}
            {...suggestions.inputProps}
            aria-label={search ? "URL または検索語" : "URL"}
            placeholder={search ? "検索または URL を入力" : "URL を入力"}
            autoComplete="off"
            onFocus={(e) => {
              preview(undefined);
              e.currentTarget.select();
            }}
            onInput={(e) => {
              editing.current = true;
              suggestions.onInput(e);
            }}
            onBlur={() => {
              editing.current = false;
              suggestions.onBlur();
            }}
            onKeyDown={(e) => {
              suggestions.onKeyDown(e);
              if (matches(e, state, "cancelAddress")) {
                e.preventDefault();
                suggestions.dismiss();
                e.currentTarget.value = tab?.u || "";
                e.currentTarget.blur();
                warn("");
              }
            }}
          />
          {tab && state.zoom && state.zoom !== 100 && (
            <button
              type="button"
              className={css.scale}
              title="実際のサイズに戻す"
              onClick={() => run("zoomReset")}
            >
              {state.zoom}%
            </button>
          )}
          {tab && (
            <button
              type="button"
              aria-label={tab.loading ? "読み込みを停止" : "再読み込み"}
              title={tab.loading ? "読み込みを停止" : "再読み込み"}
              onClick={() => run(tab.loading ? "stop" : "reload")}
            >
              <Icon name={tab.loading ? "stop" : "refresh"} size={15} />
            </button>
          )}
          {selector}
          {home && (
            <button className={css.go} type="submit" aria-label="開く" title="開く">
              <Icon name="go" size={20} />
            </button>
          )}
        </form>
        {tab && toolbar.length > 0 && (
          <div className={css.tools}>
            {toolbar.map(({ id, Button, invoke }) => {
              if (hasPreview(tab) && (id === "translate" || id === "find-in-page")) return null;
              return <Button key={id} tab={tab} state={state} onClick={() => invoke(tab)} />;
            })}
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
        {tab?.loading && (
          <div role="progressbar" aria-label="読み込み中" className={css.progress} />
        )}
        {tab && link?.id === tab.id && <div className={css.target}>{link.url}</div>}
      </header>
      {suggestions.list}
      {FindBar && tab && state.findFocus && <FindBar key={tab.id} id={tab.id} state={state} />}
      <main
        ref={content}
        className={css.main}
        hidden={home || (!!tab && !tab.failure && !hasPreview(tab))}
      >
        {InstallPage && tab?.scriptPreview && (
          <InstallPage
            key={tab.scriptPreview}
            tab={tab}
            state={state}
            openManager={() => select(panels.find((panel) => panel.id === "userscripts"))}
          />
        )}
        {FeedPage && tab?.feed?.headlines && (
          <FeedPage
            tab={tab}
            state={state}
            openReader={() => select(panels.find((panel) => panel.id === "rss"))}
          />
        )}
        {tab?.failure && (
          <section>
            <h1>ページを開けませんでした</h1>
            <p>{tab.u}</p>
            <p>{tab.failure}</p>
            <button onClick={() => run("retry")}>再試行</button>
          </section>
        )}
        {!tab && settings && (
          <>
            <h1>設定</h1>
            <Settings
              key={settings}
              state={state}
              site={settings === "site"}
              back={finishSettings}
            />
          </>
        )}
        {!tab && page && <h1>{page.name}</h1>}
        {opened.map(({ name, Panel }) => (
          <section key={name} hidden={!!tab || page?.name !== name}>
            <Suspense fallback={<p>読み込み中…</p>}>
              <Panel state={state} launch={launch} box={box} />
            </Suspense>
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
