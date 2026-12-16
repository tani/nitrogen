import { useEffect, useMemo, useState } from "react";
import { Icon } from "@sumi/shared/Icon";
import { run, type State, type Tab } from "@sumi/shared/model";
import { readMetadata } from "./metadata";
import css from "./Manager.module.css";

export function InstallPage({
  tab,
  state,
  openManager,
}: {
  tab: Tab;
  state: State;
  openManager: () => void;
}) {
  const token = tab.scriptPreview!;
  const [code, setCode] = useState<string>();
  const [error, setError] = useState("");
  useEffect(() => {
    run("scriptPreview", token, "source").then(setCode, (e) => setError(String(e)));
  }, [token]);
  const meta = useMemo(() => (code ? readMetadata(code) : undefined), [code]);
  const installed = code && state.scripts.find((s) => s.code === code);
  const name = meta?.get("name")?.[0];
  const valid = name && (meta?.has("match") || meta?.has("include"));
  return (
    <section aria-labelledby="script-question" className={css.install}>
      <h1 id="script-question">
        {installed ? "インストール済みのスクリプト" : "ユーザースクリプトをインストールしますか？"}
      </h1>
      <div className="group">
        <h2>
          <Icon name="code" /> <bdi>{name || new URL(tab.u).pathname.split("/").pop()}</bdi>
        </h2>
        <p dir="ltr">{tab.u}</p>
        {meta && (
          <dl>
            {[
              ["バージョン", "version"],
              ["対象サイト", "match"],
              ["対象に含める", "include"],
              ["対象外", "exclude-match", "exclude"],
              ["要求する権限", "grant"],
              ["通信先", "connect"],
              ["外部ファイル", "require", "resource"],
            ].map(([label, ...keys]) => {
              const values = keys.flatMap((key) => meta.get(key) ?? []);
              if (!values.length && keys[0] !== "grant") return null;
              return (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{values.length ? values.join("\n") : "なし"}</dd>
                </div>
              );
            })}
          </dl>
        )}
      </div>
      <p>
        {installed
          ? installed.enabled
            ? "有効です。"
            : "無効の状態です。実行するには「スクリプト」で有効にしてください。"
          : "スクリプトは対象ページの内容や入力情報を読み書きできます。信頼できるコードだけをインストールしてください。追加直後は無効です。"}
      </p>
      {code && (
        <div className={css.frame}>
          <div className={css.language}>JavaScript</div>
          <pre className={css.code} tabIndex={0} aria-label="ソースコード" dir="ltr">
            {code}
          </pre>
        </div>
      )}
      {code && !valid && <p role="alert">@name と、@match または @include の指定が必要です。</p>}
      {error && <p role="alert">{error}</p>}
      <div className={css.actions}>
        <button className="secondary" onClick={() => run("scriptPreview", token, "cancel")}>
          {installed ? "コードを表示" : "キャンセル"}
        </button>
        {installed ? (
          <button className="action" onClick={openManager}>
            スクリプトを開く
          </button>
        ) : (
          <button
            className="action"
            disabled={!valid}
            onClick={() => run("scriptPreview", token, "install").catch((e) => setError(String(e)))}
          >
            インストール
          </button>
        )}
      </div>
    </section>
  );
}
