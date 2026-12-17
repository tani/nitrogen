import { useEffect, useRef, useState } from "react";
import { CodeJar } from "codejar";
import { highlight } from "./highlight";
import { readMetadata } from "./metadata";
import { Icon } from "@nitrogen-browser/shared/Icon";
import { Switch } from "@nitrogen-browser/shared/Switch";
import { ListRow } from "@nitrogen-browser/shared/ui/ListRow";
import { FormActions } from "@nitrogen-browser/shared/ui/FormActions";
import { run, type Panel, type Script } from "@nitrogen-browser/shared/model";
import css from "./Manager.module.css";

const sample = {
  name: "",
  pattern: "https://example.org/*",
  code: "// ページの背景色を変更\nconst color = '#e3f1e9';\ndocument.body.style.background = color;",
};
export function Manager({ state, incoming }: Panel) {
  const token = incoming?.scriptPreview;
  const [draft, set] = useState(token ? { name: "", pattern: "", code: "" } : sample),
    [original, edit] = useState<Script>(),
    [message, note] = useState("");
  const changedFields = useRef(false);
  const el = useRef<HTMLDivElement>(null),
    jar = useRef<CodeJar | null>(null);
  useEffect(() => {
    if (token) {
      run("scriptPreview", token, "source").then(
        (code) => {
          if (!code) return;
          const meta = readMetadata(code);
          const name = meta?.get("name")?.[0] ?? "";
          const pattern = (meta?.get("match") ?? meta?.get("include") ?? []).join(" ");
          set({ name, pattern, code });
          if (!name || !pattern) note("@name と @match または @include が必要です。");
        },
        (e) => note(String(e)),
      );
      return;
    }
    const editor = CodeJar(el.current!, highlight, { tab: "  " });
    editor.updateCode(draft.code);
    editor.onUpdate((code) =>
      run("dirty", code !== (original || sample).code || changedFields.current),
    );
    jar.current = editor;
    return () => editor.destroy();
  }, [original, token]);
  useEffect(() => {
    if (token) return;
    const start = original || sample;
    changedFields.current = draft.name !== start.name || draft.pattern !== start.pattern;
    run("dirty", changedFields.current || jar.current?.toString() !== start.code);
  }, [draft, original, token]);
  const installed = token && state.scripts.some((s) => s.code === draft.code);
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
          if (token) {
            if (!installed && draft.name && draft.pattern)
              await run("scriptPreview", token, "install").catch((e) => note(String(e)));
            return;
          }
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
              readOnly={!!token}
              onChange={(e) => set({ ...draft, name: e.target.value })}
            />
          </label>
          <label>
            URL パターン
            <input
              aria-label="URL パターン"
              value={draft.pattern}
              readOnly={!!token}
              onChange={(e) => set({ ...draft, pattern: e.target.value })}
            />
          </label>
        </div>
        <div className={css.frame}>
          <div className={css.language}>
            <Icon name="code" size={16} /> JavaScript
            {incoming && <span dir="ltr">{incoming.u}</span>}
          </div>
          <div
            role="textbox"
            aria-multiline="true"
            aria-label="JavaScript"
            className={css.code}
            ref={el}
            aria-readonly={!!token}
            tabIndex={token ? 0 : undefined}
          >
            {token ? draft.code : undefined}
          </div>
        </div>
        <FormActions status={message || (installed ? "追加済みです。" : "")}>
          {token && (
            <button
              type="button"
              className="secondary"
              onClick={() => run("scriptPreview", token, "cancel")}
            >
              {installed ? "コードを表示" : "キャンセル"}
            </button>
          )}
          {original && (
            <button className="secondary" type="button" onClick={() => load()}>
              キャンセル
            </button>
          )}
          {!installed && (
            <button className="action" disabled={!!token && (!draft.name || !draft.pattern)}>
              {original ? "変更を保存" : "無効の状態で追加"}
            </button>
          )}
        </FormActions>
      </form>
      <p>
        @match・@include がある場合は URL
        欄より優先します。保存後に対象とコードを確認し、有効化してページを再読み込みしてください。
      </p>
      {state.scripts.map((a, i) => (
        <ListRow
          key={i}
          icon="code"
          label={a.name}
          subtitle={a.pattern}
          disabled={!!token}
          onClick={() => load(a)}
          deleteTitle="スクリプトを削除"
          onDelete={() => run("remove", "scripts", i)}
        >
          <Switch
            label={`${a.name} を有効化`}
            checked={a.enabled}
            onChange={() => run("toggle", i).catch((e) => note(String(e)))}
          />
        </ListRow>
      ))}
    </>
  );
}
