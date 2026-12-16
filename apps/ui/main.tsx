import { Landscape } from "./Landscape";
import { Favicon } from "@sumi/tabs/Favicon";
import { Icon, containers } from "@sumi/shared/Icon";
import { lazy, Suspense, useState, useRef, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { type State, run } from "@sumi/shared/model";
import { Stacks } from "@sumi/tabs/Stacks";

import { Reader } from "@sumi/rss/Reader";
import { Library } from "@sumi/bookmarks/Library";
import { Signer } from "@sumi/nostr/Signer";
import css from "./Shell.module.css";

const Manager = lazy(async () => ({ default: (await import("@sumi/scripts/Manager")).Manager }));
const panels = [
  { name: "ブックマーク", label: "LIBRARY", icon: "bookmarks", Panel: Library },
  { name: "RSS リーダー", label: "FEEDS", icon: "rss_feed", Panel: Reader },
  { name: "スクリプト", label: "USER SCRIPTS", icon: "code", Panel: Manager },
  { name: "Nostr", label: "NOSTR", icon: "hub", Panel: Signer },
] as const;

function App() {
  const [editorOpened, openEditor] = useState(false);
  const [state, set] = useState<State>({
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
    [box, container] = useState("personal");
  const address = useRef<HTMLInputElement>(null),
    tab = state.tabs.find((t) => t.id === state.active);
  useEffect(() => {
    window.host.listen(set);
    window.host.count((blocked) => set((prev) => ({ ...prev, blocked })));
    window.addEventListener("unhandledrejection", (e) => warn(String(e.reason)));
    run("init");
  }, []);
  useEffect(() => {
    if (tab) container(tab.c);
    address.current!.value = tab?.u || "";
  }, [tab?.id]);
  useEffect(() => {
    if (document.activeElement !== address.current) address.current!.value = tab?.u || "";
  }, [tab?.u, tab?.notice]);
  function select(i: number) {
    if (panels[i]?.Panel === Manager) openEditor(true);
    choose(i);
    warn("");
    run("show", null);
  }
  function launch(url: string) {
    run("new", url, box);
  }
  const home = !tab && page === -1;
  useEffect(() => {
    if (home) address.current?.focus();
  }, [home]);
  return (
    <>
      <aside className={css.sidebar}>
        <div className={css.brand}>
          <h2>
            <span>
              <Icon name="filter_vintage" size={27} />
            </span>{" "}
            Sumi
          </h2>
          <button
            aria-label="新しいウィンドウ"
            title="新しいウィンドウ"
            onClick={() => run("window")}
          >
            <Icon name="select_window" />
          </button>
        </div>
        <button
          className={css.primary}
          aria-label="新しいタブ"
          onClick={() => {
            select(-1);
            address.current!.value = "";
            if (home) address.current!.focus();
          }}
        >
          <Icon name="add" />
          　新しいタブ
        </button>
        <nav>
          {panels.map(({ name, icon }, i) => (
            <button key={name} aria-current={!tab && page === i} onClick={() => select(i)}>
              <Icon name={icon} />　{name}
            </button>
          ))}
        </nav>
        {state.windowCount > 1 && (
          <button
            className={css.merge}
            title="すべてのタブをこのウィンドウに移動"
            onClick={() => run("merge")}
          >
            <Icon name="call_merge" size={18} /> ウィンドウを集める <b>{state.windowCount}</b>
          </button>
        )}
        <div className={css.rest}>
          <small>STACKS</small>
          <button
            title="未使用のタブを休止"
            aria-label="未使用のタブを休止"
            onClick={() => {
              if (
                confirm(
                  "このウィンドウのバックグラウンドタブを休止しますか？ 常駐・保護・音声再生・入力検出済みのタブは除外します。再表示時に再読み込みされ、未保存のページ状態は失われる場合があります。",
                )
              )
                run("rest");
            }}
          >
            <Icon name="eco" size={17} />
          </button>
        </div>
        <Stacks {...state} />
        <footer>
          <button onClick={() => run("shield")}>
            <Icon name={state.shield ? "shield_lock" : "shield"} />　
            {state.shield ? state.mode : "OFF"}　·　{state.blocked} blocked
          </button>
        </footer>
      </aside>
      <header className={home ? css.home : css.bar}>
        {home && (
          <>
            <Landscape />
            <h1>
              <Icon name="filter_vintage" size={50} />
              Sumi
            </h1>
          </>
        )}
        {!home && (
          <>
            {(["back", "forward", "reload"] as const).map((op, i) => (
              <button
                aria-label={["戻る", "進む", "再読み込み"][i]}
                key={op}
                onClick={() => run(op)}
              >
                <Icon name={(["arrow_back", "arrow_forward", "refresh"] as const)[i]} />
              </button>
            ))}
          </>
        )}
        <form
          id="address"
          onSubmit={(e) => {
            e.preventDefault();
            let u = address.current!.value.trim();
            if (!u) return;
            if (/\s/.test(u) || (!/[.:]/.test(u) && u !== "localhost"))
              u = "https://duckduckgo.com/?q=" + encodeURIComponent(u);
            address.current!.blur();
            run("go", u, box);
          }}
        >
          {home && <Icon name="search" size={23} />}
          {tab && <Favicon key={tab.id} tab={tab} />}
          <input
            ref={address}
            aria-label="URL または検索語"
            placeholder={home ? "検索または URL を入力" : "URL または検索語"}
            autoComplete="off"
          />
        </form>
        <div className={css.container}>
          <Icon name={containers[box as keyof typeof containers]} />
          <select aria-label="コンテナ" value={box} onChange={(e) => container(e.target.value)}>
            <option value="personal">個人</option>
            <option value="work">仕事</option>
            <option value="private">一時</option>
          </select>
        </div>
        {tab && (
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
        )}
        {home ? (
          <button type="submit" form="address" aria-label="開く">
            <Icon name="arrow_forward" size={22} />
          </button>
        ) : (
          <button aria-label="ブックマーク切替" onClick={() => run("book")}>
            <Icon name={tab && state.books.includes(tab.u) ? "bookmark-fill" : "bookmark"} />
          </button>
        )}
      </header>
      <main className={css.main} hidden={home}>
        {page >= 0 && (
          <>
            <small>{panels[page].label}</small>
            <h1>{panels[page].name}</h1>
          </>
        )}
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
      {error && <output className={css.error}>{error}</output>}
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
