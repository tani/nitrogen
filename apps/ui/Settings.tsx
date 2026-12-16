import { useState, type KeyboardEvent } from "react";
import {
  actions,
  available,
  binding,
  chord,
  commands,
  displayKey,
  type Action,
} from "@sumi/shared/commands";
import { run, type State } from "@sumi/shared/model";
import { Privacy, SiteInfo } from "./Privacy";
import css from "./Settings.module.css";

export function shortcut(state: State, id: Action) {
  return displayKey(binding(id, state.bindings, window.host.mac), window.host.mac);
}
export function matches(e: KeyboardEvent, state: State, id: Action) {
  const value = binding(id, state.bindings, window.host.mac);
  return (
    !!value &&
    !e.nativeEvent.isComposing &&
    chord(e.code, e.key, e.metaKey, e.ctrlKey, e.altKey, e.shiftKey) === value
  );
}

function Keys({ state }: { state: State }) {
  const [filter, set] = useState("");
  return (
    <>
      <div className={css.search}>
        <input
          placeholder="操作を検索"
          aria-label="操作を検索"
          value={filter}
          onChange={(e) => set(e.target.value)}
        />
        <button
          disabled={!Object.keys(state.bindings ?? {}).length}
          onClick={() => run("binding", null, "reset")}
        >
          すべて初期設定に戻す
        </button>
      </div>
      <p>
        変更する操作のキーをクリックし、新しいキーの組み合わせを押してください。変更はすべてのウィンドウに反映されます。
      </p>
      {state.shortcutError && (
        <p className={css.problem} role="alert">
          {state.shortcutError}
        </p>
      )}
      <div className="group">
        {actions
          .filter(
            (id) =>
              available(id, window.host.extensions) &&
              `${commands[id].label} ${id} ${shortcut(state, id)}`
                .toLowerCase()
                .includes(filter.trim().toLowerCase()),
          )
          .map((id) => {
            const { label } = commands[id];
            const key = shortcut(state, id);
            const active = state.recording === id;
            return (
              <div key={id} className={css.row}>
                <span>{label}</span>
                <button
                  aria-label={`${label}のキーを変更`}
                  aria-pressed={active}
                  onClick={() => run("binding", active ? null : id, "record")}
                >
                  {active ? "キーを入力…（取消）" : key || "未設定"}
                </button>
                <button
                  aria-label={`${label}のキーを解除`}
                  disabled={!key}
                  onClick={() => run("binding", id, "clear")}
                >
                  解除
                </button>
                <button
                  aria-label={`${label}のキーを初期化`}
                  disabled={state.bindings?.[id] === undefined}
                  onClick={() => run("binding", id, "reset")}
                >
                  初期化
                </button>
              </div>
            );
          })}
      </div>
    </>
  );
}

export function Settings({ state, site, back }: { state: State; site: boolean; back: () => void }) {
  const [view, set] = useState(site ? "サイト情報" : "キーボード");
  return (
    <>
      <div className={css.tabs}>
        {["キーボード", "プライバシー", ...(state.settingsTab ? ["サイト情報"] : [])].map(
          (name) => (
            <button
              key={name}
              aria-pressed={view === name}
              onClick={() => {
                run("binding", null, "record");
                set(name);
              }}
            >
              {name}
            </button>
          ),
        )}
        <button onClick={back}>完了</button>
      </div>
      {view === "キーボード" ? (
        <Keys state={state} />
      ) : view === "サイト情報" ? (
        <SiteInfo state={state} />
      ) : (
        <Privacy state={state} />
      )}
    </>
  );
}
