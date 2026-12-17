import { useState } from "react";
import { EmptyState } from "@nitrogen-browser/shared/ui/EmptyState";
import { ListRow } from "@nitrogen-browser/shared/ui/ListRow";
import { SearchField } from "@nitrogen-browser/shared/ui/SearchField";
import { run, type Panel } from "@nitrogen-browser/shared/model";
import css from "./Library.module.css";

export function Library({ state, launch }: Panel) {
  const [query, setQuery] = useState("");
  if (!state.books.length)
    return (
      <EmptyState icon="bookmarks" title="ブックマークはありません">
        ページを開き、ツールバーのブックマークボタンで追加できます。
      </EmptyState>
    );
  const filter = query.trim().toLowerCase();
  return (
    <>
      <SearchField label="ブックマークを検索" value={query} onChange={setQuery} />
      <div className={css.links}>
        {state.books.map((u, i) =>
          !u.toLowerCase().includes(filter) ? null : (
            <ListRow
              key={u}
              icon="bookmark"
              label={new URL(u).hostname}
              subtitle={u}
              onClick={() => launch(u)}
              deleteTitle="ブックマークを削除"
              onDelete={() => run("remove", "books", i)}
            />
          ),
        )}
      </div>
      <p className={css.noMatch} role="status">
        一致するブックマークはありません。
      </p>
    </>
  );
}
