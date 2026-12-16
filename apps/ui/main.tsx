import { Suspense, useState, useRef, useEffect, useEffectEvent } from "react";
import { createRoot } from "react-dom/client";
import { sidebarWidth, toolbarHeight } from "@sumi/shared/chrome";
import { Icon } from "@sumi/shared/Icon";
import { type MenuAction, type State, run } from "@sumi/shared/model";
import { Stacks } from "@sumi/tabs/Stacks";
import { builtins, subscribe, useContainers } from "./builtins";
import css from "./Shell.module.css";

const { panels, toolbar, TabAction, Footer, Home, TabIcon, search, FindBar } = builtins;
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
  const home = !tab && !page;
  function select(panel?: Page) {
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
      case "newTab":
        return newTab();
      case "address":
        return address.current!.select();
      case "closeTab":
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
        const panel = panels.find(({ name }) => name === action);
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
    window.addEventListener("unhandledrejection", (e) => warn(String(e.reason)));
    run("init");
  }, []);
  useEffect(() => {
    editing.current = false;
    address.current!.value = tab?.u || "";
    warn("");
  }, [tab?.id]);
  useEffect(() => {
    if (!editing.current) address.current!.value = tab?.u || "";
  }, [tab?.u, tab?.notice]);
  useEffect(() => {
    if (home) address.current?.focus();
  }, [home]);
  useEffect(() => {
    document.title = tab ? tab.title || tab.u : (page?.name ?? "新しいタブ");
  }, [page, tab?.title, tab?.u]);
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
            let u = address.current!.value.trim();
            if (!u) return;
            if (/\s/.test(u) || (!/[.:]/.test(u) && u !== "localhost")) {
              if (!search) return warn("URL を入力してください");
              u = search(u);
            }
            warn("");
            address.current!.blur();
            // Blocked requests and reuse in another window leave this tab unchanged.
            address.current!.value = tab?.u ?? "";
            run("go", u, box);
          }}
        >
          {tab
            ? TabIcon && <TabIcon key={tab.id} tab={tab} />
            : search && <Icon name="search" size={home ? 21 : 16} />}
          <input
            ref={address}
            aria-label={search ? "URL または検索語" : "URL"}
            placeholder={search ? "検索または URL を入力" : "URL を入力"}
            autoComplete="off"
            onFocus={(e) => e.currentTarget.select()}
            onInput={() => (editing.current = true)}
            onBlur={() => (editing.current = false)}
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
          {selector}
          {home && (
            <button className={css.go} type="submit" aria-label="開く" title="開く">
              <Icon name="go" size={20} />
            </button>
          )}
        </form>
        {tab && toolbar.length > 0 && (
          <div className={css.tools}>
            {toolbar.map(({ id, Button, invoke }) => (
              <Button key={id} tab={tab} state={state} onClick={() => invoke(tab)} />
            ))}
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
      {FindBar && tab && state.findFocus && (
        <FindBar key={tab.id} id={tab.id} focus={state.findFocus} />
      )}
      <main className={css.main} hidden={home || !!tab}>
        {page && <h1>{page.name}</h1>}
        {opened.map(({ name, Panel }) => (
          <section key={name} hidden={page?.name !== name}>
            <Suspense fallback={<p>読み込み中…</p>}>
              <Panel state={state} launch={launch} />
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
