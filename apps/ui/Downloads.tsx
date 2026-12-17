import { containerNames } from "@nitrogen-browser/shared/chrome";
import type { Download } from "@nitrogen-browser/shared/downloads";
import { Icon } from "@nitrogen-browser/shared/Icon";
import { EmptyState } from "@nitrogen-browser/shared/ui/EmptyState";
import { run, type Panel, type State } from "@nitrogen-browser/shared/model";
import css from "./Downloads.module.css";

const labels = {
  progressing: "ダウンロード中",
  stalled: "中断しました",
  saving: "保存中",
  completed: "完了",
  cancelled: "キャンセルしました",
  interrupted: "保存できませんでした",
};

function active({ status }: Download) {
  return status === "progressing" || status === "stalled" || status === "saving";
}

function size(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
}

function Progress({ row }: { row: Download }) {
  const max = row.total && row.total > 0 ? row.total : undefined;
  return (
    <progress aria-label={`${row.name} の進捗`} value={max ? row.received : undefined} max={max} />
  );
}

export function DownloadStatus({ state, onClick }: { state: State; onClick: () => void }) {
  const rows = state.downloads;
  if (!rows?.length) return null;
  let pending = 0;
  let first: Download | undefined;
  for (const row of rows) {
    if (!active(row)) continue;
    first ??= row;
    pending++;
  }
  if (!first) return null;
  return (
    <button className={css.status} onClick={onClick} title="ダウンロードを表示">
      <Icon name="downloads" size={16} />
      {pending === 1 ? labels[first.status] : `ダウンロード ${pending} 件`}
      {pending === 1 && first.status !== "stalled" && <Progress row={first} />}
    </button>
  );
}

export function Downloads({ state }: Panel) {
  const rows = state.downloads;
  if (!rows?.length)
    return (
      <EmptyState icon="downloads" title="ダウンロードはありません">
        このウィンドウで保存したファイルがここに表示されます。
      </EmptyState>
    );
  return (
    <>
      <div className={css.header}>
        <p>終了した項目は最新の 20 件まで表示します。一時タブの項目は終了後に自動で消えます。</p>
        <button
          className="secondary"
          disabled={!rows.some((row) => !active(row))}
          title="ファイルは削除せず、終了した項目を一覧から消去"
          onClick={() => run("clearDownloads")}
        >
          履歴を消去
        </button>
      </div>
      <ul className={`group ${css.list}`} aria-label="ダウンロード一覧">
        {rows.map((row) => {
          const { id, name, status, c, received, total } = row;
          const running = active(row);
          return (
            <li key={id} className={css.entry} data-status={status}>
              <div className={css.details}>
                <bdi title={name}>{name}</bdi>
                <div>
                  {containerNames[c]} · <strong role="status">{labels[status]}</strong>
                  {received !== undefined && ` · ${size(received)}`}
                  {running && total && total > 0 ? ` / ${size(total)}` : null}
                </div>
                {running && status !== "stalled" && <Progress row={row} />}
              </div>
              {status === "stalled" && (
                <button aria-label={`${name} を再開`} onClick={() => run("resumeDownload", id)}>
                  再開
                </button>
              )}
              {(status === "progressing" || status === "stalled") && (
                <button
                  aria-label={`${name} をキャンセル`}
                  onClick={() => run("cancelDownload", id)}
                >
                  キャンセル
                </button>
              )}
              {status === "completed" && c !== "private" && (
                <button
                  aria-label={`${name} の保存先を表示`}
                  onClick={() => run("revealDownload", id)}
                >
                  {window.host.mac ? "Finder に表示" : "保存先を表示"}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}
