import { useRef, useState } from "react";
import { run, type Panel } from "@sumi/shared/model";
import css from "./Signer.module.css";
export function Signer({ state }: Panel) {
  const input = useRef<HTMLInputElement>(null),
    relay = useRef<HTMLInputElement>(null),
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
      <h3>署名鍵</h3>
      <p>試作用の鍵を使用してください。終了時に破棄されます。</p>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const f = input.current!;
          f.type = "password";
          f.value = (await run("key", f.value.trim())) || "";
        }}
      >
        <input
          type="password"
          autoComplete="off"
          placeholder="nsec（空欄なら新規作成）"
          ref={input}
        />
        <button>読み込み / 作成</button>
      </form>
      <button
        onClick={() => {
          const f = input.current!;
          f.type = f.type === "password" ? "text" : "password";
        }}
      >
        鍵の表示切替
      </button>
      <pre className={css.pub}>{state.pub || "未接続"}</pre>
      <h3>暗号化同期</h3>
      <p>ブックマークとスクリプトを一括置換します。受信後は全スクリプトが停止します。</p>
      <input placeholder="wss://relay.example.org" ref={relay} />
      <div className={css.sync}>
        <button onClick={() => sync("push")}>送信</button>
        <button onClick={() => sync("pull")}>受信</button>
        {status}
      </div>
    </>
  );
}
