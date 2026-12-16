import { useRef, useState } from "react";
import { Icon } from "@sumi/shared/Icon";
import { run, type Panel } from "@sumi/shared/model";
import css from "./Signer.module.css";
export function Signer({ state }: Panel) {
  const input = useRef<HTMLInputElement>(null),
    [visible, setVisible] = useState(false);
  const { bookmarks, userscripts } = window.host.extensions;
  return (
    <>
      <h3>署名鍵</h3>
      <div className="group">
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
      </div>
      <p>試作用の鍵を使用してください。秘密鍵はアプリの終了時に破棄されます。</p>
      {bookmarks && userscripts && <Sync />}
    </>
  );
}

function Sync() {
  const relay = useRef<HTMLInputElement>(null),
    [status, note] = useState("");
  async function sync(op: "pull" | "push") {
    if (!confirm((op === "pull" ? "端末" : "リレー") + "の保存内容を置換しますか？")) return;
    note("同期中…");
    try {
      await run(op, relay.current!.value);
      note("同期完了");
    } catch (e) {
      note(String(e));
    }
  }
  return (
    <>
      <h3>暗号化同期</h3>
      <div className="group">
        <label className="formRow">
          リレー
          <input aria-label="リレー" placeholder="wss://relay.example.org" ref={relay} />
        </label>
        <div className={css.sync}>
          <span role="status">{status}</span>
          <button className="secondary" onClick={() => sync("push")}>
            送信
          </button>
          <button className="secondary" onClick={() => sync("pull")}>
            受信
          </button>
        </div>
      </div>
      <p>ブックマークとスクリプトを一括置換します。受信後は全スクリプトが停止します。</p>
    </>
  );
}
