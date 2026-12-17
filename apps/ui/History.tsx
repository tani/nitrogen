import { useEffect, useState } from "react";
import { containerNames } from "@nitrogen-browser/shared/chrome";
import { historyPageSize, type Visit } from "@nitrogen-browser/shared/history";
import { EmptyState } from "@nitrogen-browser/shared/ui/EmptyState";
import { ListRow } from "@nitrogen-browser/shared/ui/ListRow";
import { SearchField } from "@nitrogen-browser/shared/ui/SearchField";
import { run, type Panel } from "@nitrogen-browser/shared/model";
import css from "./History.module.css";

function useVisits(box: Visit["c"], query: string, page: number | undefined, version?: number) {
  const [result, setResult] = useState<{ query: string; page: number; visits: Visit[] }>();
  useEffect(() => {
    if (page === undefined) {
      setResult(undefined);
      return;
    }
    let cancelled = false;
    run("history", box, { query, page }).then((data) => {
      if (!cancelled && data) setResult({ query, page, visits: JSON.parse(data) });
    });
    return () => {
      cancelled = true;
    };
  }, [box, query, page, version]);
  if (result?.query === query && result.page === page) return result.visits;
}

export function History({ state, launch, box = "personal" }: Panel) {
  if (box === "private") return <p>一時コンテナの閲覧履歴は保存されません。</p>;
  return <VisitList key={box} box={box} state={state} launch={launch} />;
}

function VisitList({ state, launch, box }: Panel & { box: Visit["c"] }) {
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const [confirm, setConfirm] = useState(false);
  const [date] = useState(
    () => new Intl.DateTimeFormat("ja-JP", { dateStyle: "short", timeStyle: "short" }),
  );
  const visits = useVisits(box, query, state.active ? undefined : page, state.historyVersion);
  const more = !!visits && visits.length > historyPageSize;
  return (
    <>
      <div className={css.tools}>
        <h3>{containerNames[box]}の履歴</h3>
        {confirm ? (
          <>
            <span role="alert">このコンテナの履歴をすべて消去しますか？</span>
            <button className="secondary" onClick={() => setConfirm(false)}>
              キャンセル
            </button>
            <button
              className={css.clear}
              onClick={() => {
                run("forget", box, "all");
                setConfirm(false);
                setPage(0);
                setQuery("");
              }}
            >
              すべて消去
            </button>
          </>
        ) : (
          <button
            className={css.clear}
            onClick={() => setConfirm(true)}
            disabled={!visits?.length && !query && !page}
          >
            履歴を消去…
          </button>
        )}
      </div>
      <SearchField
        label="履歴を検索"
        placeholder="タイトルまたは URL で履歴を検索"
        value={query}
        onChange={(value) => {
          setQuery(value);
          setPage(0);
          setConfirm(false);
        }}
      />
      {visits?.length === 0 &&
        (query ? (
          <p role="status">一致する履歴はありません。</p>
        ) : (
          <EmptyState icon="history" title="閲覧履歴はありません。" />
        ))}
      {visits?.map(
        ({ id, u, title, at }, index) =>
          index < historyPageSize && (
            <ListRow
              key={id}
              icon="history"
              label={title}
              subtitle={u}
              onClick={() => launch(u)}
              deleteTitle="履歴から削除"
              onDelete={() => {
                run("forget", box, id);
                if (page && visits.length === 1) setPage(page - 1);
              }}
            >
              <time className={css.date}>{date.format(at)}</time>
            </ListRow>
          ),
      )}
      {(page > 0 || more) && (
        <div className={css.pages}>
          <button disabled={page === 0} onClick={() => setPage(page - 1)}>
            前へ
          </button>
          <span>{page + 1} ページ</span>
          <button disabled={!more} onClick={() => setPage(page + 1)}>
            次へ
          </button>
        </div>
      )}
    </>
  );
}
