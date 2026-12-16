import { useEffect, useRef, useState } from "react";
import { CodeJar } from "codejar";
import { highlight } from "./highlight";
import { Icon } from "@sumi/shared/Icon";
import { Switch } from "@sumi/shared/Switch";
import { run, type Panel, type Script } from "@sumi/shared/model";
import css from "./Manager.module.css";

const sample = {
  name: "",
  pattern: "https://example.org/*",
  code: "// ページの背景色を変更\nconst color = '#e3f1e9';\ndocument.body.style.background = color;",
};
export function Manager({ state }: Panel) {
  const [draft, set] = useState(sample),
    [original, edit] = useState<Script>(),
    [message, note] = useState("");
  const changedFields = useRef(false);
  const el = useRef<HTMLDivElement>(null),
    jar = useRef<CodeJar | null>(null);
  useEffect(() => {
    const editor = CodeJar(el.current!, highlight, { tab: "  " });
    editor.updateCode(draft.code);
    editor.onUpdate((code) =>
      run("dirty", code !== (original || sample).code || changedFields.current),
    );
    jar.current = editor;
    return () => editor.destroy();
  }, [original]);
  useEffect(() => {
    const start = original || sample;
    changedFields.current = draft.name !== start.name || draft.pattern !== start.pattern;
    run("dirty", changedFields.current || jar.current?.toString() !== start.code);
  }, [draft, original]);
  function load(a?: Script) {
    set({ ...(a || sample) });
    edit(a);
    note("");
    jar.current?.updateCode((a || sample).code);
  }
  return (
    <>
      <form
        className={`group ${css.editor}`}
        onSubmit={async (e) => {
          e.preventDefault();
          const code = jar.current!.toString();
          if (!code.trim()) return note("コードを入力してください");
          const next = { name: draft.name.trim(), pattern: draft.pattern.trim(), code };
          try {
            await run("script", next, original);
            load();
            note("保存しました。実行するには有効化してください。");
          } catch (e) {
            note(String(e));
          }
        }}
      >
        <div className={css.fields}>
          <label>
            名前
            <input
              placeholder="名前（@name があれば省略可）"
              aria-label="名前"
              value={draft.name}
              onChange={(e) => set({ ...draft, name: e.target.value })}
            />
          </label>
          <label>
            URL パターン
            <input
              aria-label="URL パターン"
              value={draft.pattern}
              onChange={(e) => set({ ...draft, pattern: e.target.value })}
            />
          </label>
        </div>
        <div className={css.frame}>
          <div className={css.language}>
            <Icon name="code" size={16} /> JavaScript
          </div>
          <div
            role="textbox"
            aria-multiline="true"
            aria-label="JavaScript"
            className={css.code}
            ref={el}
          />
        </div>
        <div className={css.actions}>
          <span role="status">{message}</span>
          {original && (
            <button className="secondary" type="button" onClick={() => load()}>
              キャンセル
            </button>
          )}
          <button className="action">{original ? "変更を保存" : "無効の状態で追加"}</button>
        </div>
      </form>
      <p>
        @match・@include がある場合は URL
        欄より優先します。保存後に対象とコードを確認し、有効化してページを再読み込みしてください。
      </p>
      {state.scripts.map((a, i) => (
        <div key={i} className="row">
          <button title={a.pattern} onClick={() => load(a)}>
            <Icon name="code" />
            <span>
              {a.name}
              <small>{a.pattern}</small>
            </span>
          </button>
          <Switch
            label={`${a.name} を有効化`}
            checked={a.enabled}
            onChange={() => run("toggle", i).catch((e) => note(String(e)))}
          />
          <button aria-label="削除" onClick={() => run("remove", "scripts", i)}>
            <Icon name="delete" />
          </button>
        </div>
      ))}
    </>
  );
}
