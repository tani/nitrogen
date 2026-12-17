import { useRef, useState } from "react";
import { Icon } from "@nitrogen-browser/shared/Icon";
import { run, type Panel } from "@nitrogen-browser/shared/model";
import { FormActions } from "@nitrogen-browser/shared/ui/FormActions";
import { SettingsRow } from "@nitrogen-browser/shared/ui/SettingsRow";
import { SettingsSection } from "@nitrogen-browser/shared/ui/SettingsSection";
import css from "./Signer.module.css";
export function Signer({ state }: Panel) {
  const input = useRef<HTMLInputElement>(null),
    [visible, setVisible] = useState(false);
  const { bookmarks, userscripts } = window.host.extensions;
  return (
    <>
      <SettingsSection title="署名鍵">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const f = input.current!;
            setVisible(false);
            f.value = (await run("key", f.value.trim())) || "";
          }}
        >
          <Icon name="key" />
          <div className={css.secret}>
            <input
              type={visible ? "text" : "password"}
              autoComplete="off"
              aria-label="秘密鍵"
              placeholder="nsec（空欄なら新規作成）"
              ref={input}
            />
            <button
              type="button"
              aria-label={visible ? "秘密鍵を隠す" : "秘密鍵を表示"}
              onClick={() => setVisible(!visible)}
            >
              <Icon name={visible ? "private" : "eye"} size={16} />
            </button>
          </div>
          <button className="action">読み込み / 作成</button>
        </form>
        <div className={css.pub}>
          公開鍵<span>{state.pub || "未接続"}</span>
        </div>
      </SettingsSection>
      <p>試作用の鍵を使用してください。秘密鍵はアプリの終了時に破棄されます。</p>
      {bookmarks && userscripts && <Sync />}
    </>
  );
}

function Sync() {
  const relay = useRef<HTMLInputElement>(null),
    [status, note] = useState(""),
    [busy, setBusy] = useState(false);
  const { extensions } = window.host;
  const sections = [
    "ブックマーク",
    "ユーザースクリプト",
    extensions.rss && "RSS 購読先",
    extensions["tab-policies"] &&
      (extensions.containers ? "復元タブとその設定" : "個人の復元タブとその設定"),
    "キーバインド",
  ]
    .filter(Boolean)
    .join("、");
  async function sync(op: "pull" | "push") {
    const question =
      op === "pull"
        ? "受信した項目でこの端末の設定を置き換えますか？\nすべてのユーザースクリプトが停止します。"
        : "リレーの保存内容をこの端末のデータで置き換えますか？";
    if (!confirm(`${question}\n\n${sections}`)) return;
    setBusy(true);
    note("同期中…");
    try {
      await run(op, relay.current!.value);
      note("同期完了");
    } catch (e) {
      note(String(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <SettingsSection title="暗号化同期">
        <SettingsRow as="label">
          リレー
          <input
            aria-label="リレー"
            placeholder="wss://relay.example.org"
            ref={relay}
            disabled={busy}
          />
        </SettingsRow>
        <FormActions status={status}>
          <button className="secondary" disabled={busy} onClick={() => sync("push")}>
            送信
          </button>
          <button className="secondary" disabled={busy} onClick={() => sync("pull")}>
            受信
          </button>
        </FormActions>
      </SettingsSection>
      <p>同期対象：{sections}。</p>
      <p>
        受信した項目を一括で置き換え、すべてのユーザースクリプトを停止します。
        {extensions["tab-policies"] && "開いているタブは閉じません。一時タブは同期しません。"}
      </p>
    </>
  );
}
