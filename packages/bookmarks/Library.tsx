import { useState } from "react";
import { Icon } from "@sumi/shared/Icon";
import { run, type Panel } from "@sumi/shared/model";
import css from "./Library.module.css";

export function Library({ state, launch }: Panel) {
  const [query, setQuery] = useState("");
  if (!state.books.length)
    return (
      <div className="empty">
        <Icon name="bookmarks" size={52} />
        <h3>ブックマークはありません</h3>
        <p>ページを開き、ツールバーのブックマークボタンで追加できます。</p>
      </div>
    );
  const filter = query.trim().toLowerCase();
  return (
    <>
      <label className={css.search}>
        <Icon name="search" size={16} />
        <input
          type="search"
          value={query}
          aria-label="ブックマークを検索"
          placeholder="ブックマークを検索"
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>
      <div className={css.links}>
        {state.books.map((u, i) =>
          !u.toLowerCase().includes(filter) ? null : (
            <div key={u} className="row">
              <button onClick={() => launch(u)} title={u}>
                <Icon name="bookmark" />
                <span>
                  {new URL(u).hostname}
                  <small>{u}</small>
                </span>
              </button>
              <button
                title="ブックマークを削除"
                aria-label="削除"
                onClick={() => run("remove", "books", i)}
              >
                <Icon name="delete" size={16} />
              </button>
            </div>
          ),
        )}
      </div>
      <p className={css.noMatch} role="status">
        一致するブックマークはありません。
      </p>
    </>
  );
}
