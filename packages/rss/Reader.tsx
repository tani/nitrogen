import { Icon } from "@sumi/shared/Icon";
import { useState, useRef } from "react";
import { run, type Panel } from "@sumi/shared/model";
import css from "./Reader.module.css";
function parse(xml: string, url: string) {
  const articles = [];
  for (const e of new DOMParser()
    .parseFromString(xml, "application/xml")
    .querySelectorAll("item,entry")) {
    const link = e.querySelector('link[rel="alternate"],link:not([rel])');
    const raw = link?.getAttribute("href") || link?.textContent;
    if (!raw || !URL.canParse(raw, url)) continue;
    const u = new URL(raw, url);
    if (/^https?:$/.test(u.protocol))
      articles.push({ url: u.href, title: e.querySelector("title")?.textContent || u.href });
  }
  return articles;
}
export function Reader({ state, launch, incoming }: Panel) {
  const feed = incoming?.feed?.links[0];
  const [url, change] = useState(feed?.url ?? "");
  const subscribed = state.feeds.includes(url);
  const [articles, set] = useState<ReturnType<typeof parse>>([]),
    [status, note] = useState(""),
    [source, setSource] = useState(""),
    request = useRef(0);
  async function read(url: string) {
    const id = ++request.current;
    setSource(url);
    note("読み込み中…");
    set([]);
    try {
      const result = parse((await run("read", url)) || "", url);
      if (id === request.current) {
        set(result);
        note(result.length ? "" : "記事なし");
      }
    } catch (e) {
      if (id === request.current) note(String(e));
    }
  }
  return (
    <>
      <form
        className="group"
        onSubmit={async (e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const raw = String(new FormData(form).get("url")).trim();
          if (!state.feeds.includes(raw)) await run("feed", raw);
          if (!incoming) {
            form.reset();
            change("");
          }
          read(new URL(raw.includes("://") ? raw : "https://" + raw).href);
        }}
      >
        <Icon name="rss" />
        <input
          aria-label="フィードの URL"
          required
          name="url"
          placeholder="RSS / Atom の URL"
          defaultValue={feed?.url}
          onChange={(e) => change(e.target.value)}
        />
        {incoming && feed && (
          <button
            type="button"
            className="secondary"
            onClick={() => run("feedSource", incoming.id, feed.url)}
          >
            XML を表示
          </button>
        )}
        <button className="action">{subscribed ? "読む" : "購読"}</button>
      </form>
      {feed && feed.url === url && !source && (
        <>
          <h3>{feed.title || feed.url}</h3>
          {incoming?.feed?.headlines?.map((title, i) => (
            <p key={i}>{title}</p>
          ))}
        </>
      )}
      {!feed && !state.feeds.length && (
        <div className="empty">
          <Icon name="rss" size={44} />
          <h3>購読中のフィードはありません</h3>
          <p>フィードの URL を入力して「購読」を押してください。</p>
        </div>
      )}
      {!!state.feeds.length && <h3>購読中</h3>}
      {state.feeds.map((u, i) => (
        <div key={u} className="row">
          <button
            className={css.feed}
            aria-current={u === source}
            title={u}
            onClick={() => read(u)}
          >
            <Icon name="rss" size={16} />
            <span>{u}</span>
          </button>
          <button aria-label="削除" onClick={() => run("remove", "feeds", i)}>
            <Icon name="close" size={17} />
          </button>
        </div>
      ))}
      {state.feeds.includes(source) && (
        <>
          <h3>記事</h3>
          <div id="items" className={css.items}>
            {status && <span role="status">{status}</span>}
            {articles.map((a, i) => (
              <button key={i} title={a.url} onClick={() => launch(a.url)}>
                {a.title}
              </button>
            ))}
          </div>
        </>
      )}
    </>
  );
}
