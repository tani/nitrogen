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
export function Reader({ state, launch }: Panel) {
  const [articles, set] = useState<ReturnType<typeof parse>>([]),
    [status, note] = useState(""),
    request = useRef(0);
  async function read(url: string) {
    const id = ++request.current;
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
        onSubmit={async (e) => {
          e.preventDefault();
          const f = e.currentTarget;
          const raw = String(new FormData(f).get("url")).trim();
          await run("feed", raw);
          f.reset();
          read(raw.includes("://") ? raw : "https://" + raw);
        }}
      >
        <input required name="url" placeholder="RSS / Atom の URL" />
        <button>購読</button>
      </form>
      {state.feeds.map((u, i) => (
        <div key={u} className={css.feed}>
          <button onClick={() => read(u)}>{u}</button>
          <button aria-label="削除" onClick={() => run("remove", "feeds", i)}>
            <Icon name="close" size={17} />
          </button>
        </div>
      ))}
      <div id="items" className={css.items}>
        {status}
        {articles.map((a, i) => (
          <button key={i} onClick={() => launch(a.url)}>
            {a.title}
          </button>
        ))}
      </div>
    </>
  );
}
