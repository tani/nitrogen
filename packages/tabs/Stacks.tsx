import { Favicon } from "./Favicon";
import { useState } from "react";
import { Icon, containers } from "@sumi/shared/Icon";
import { run, type State, type Flag, type Tab } from "@sumi/shared/model";
import css from "./Stacks.module.css";
const options = [
  ["locked", "別ドメインへの移動禁止"],
  ["protected", "閉じる操作を禁止"],
  ["persistent", "起動時に復元"],
  ["recycle", "同じホストで再利用"],
  ["sleepEnabled", "自動休止（30分）"],
] as const;
function Settings({ t }: { t: Tab }) {
  const resident = t.locked && t.protected && t.persistent;
  const change = (key: Flag | "app") => run("policy", t.id, key);
  return (
    <div className={css.settings}>
      <strong title={new URL(t.u).hostname}>{new URL(t.u).hostname}</strong>
      {t.c !== "private" && (
        <button className={css.preset} onClick={() => change("app")}>
          <Icon name="keep" size={17} /> {resident ? "常駐を解除" : "常駐にする"}
        </button>
      )}
      {options.map(([key, label]) => (
        <label key={key}>
          <input
            type="checkbox"
            checked={t[key]}
            disabled={key === "persistent" && t.c === "private"}
            onChange={() => change(key)}
          />
          {label}
        </label>
      ))}
      <button onClick={() => run("detach", t.id)}>
        <Icon name="tab_move" size={17} /> 別ウィンドウに移動
      </button>
      <p>
        {t.c === "private" ? "一時タブは保存されません。" : "常駐は上の3項目をまとめて切替。"}
        <br />
        再利用は同じコンテナ内のみ。
        <br />
        {t.protected || t.persistent
          ? "保護・復元中は休止しません。"
          : "休止後は再表示時に再読み込みします。"}
      </p>
    </div>
  );
}
export function Stacks({ tabs, active }: State) {
  const [menu, select] = useState<number>();
  return (
    <div className={css.tree}>
      {Object.entries(Object.groupBy(tabs, (t) => t.group)).map(([domain, list]) => (
        <details key={domain} open>
          <summary>
            <Icon name="chevron_right" size={18} />
            {domain} · {list?.length}
          </summary>
          {list?.map((t) => {
            const toggle = () => select(menu === t.id ? undefined : t.id);
            return (
              <div
                key={t.id}
                onContextMenu={(e) => {
                  e.preventDefault();
                  toggle();
                }}
              >
                <div className={css.tab} data-expanded={menu === t.id}>
                  <button
                    aria-current={active === t.id}
                    data-sleeping={t.sleeping}
                    title={t.sleeping ? "休止中 · " + t.u : t.u}
                    onClick={() => {
                      select(undefined);
                      run("show", t.id);
                    }}
                  >
                    <Favicon tab={t} />
                    <span className={css.title}>{t.title}</span>
                    <Icon name={containers[t.c]} size={14} />
                  </button>
                  <button
                    aria-label="タブ設定"
                    aria-expanded={menu === t.id}
                    title="タブ設定"
                    onClick={toggle}
                  >
                    <Icon name="more_horiz" size={18} />
                  </button>
                  <button
                    aria-label={t.protected ? "閉じる操作は禁止中" : "タブを閉じる"}
                    title={t.protected ? "タブ設定から保護を解除" : "閉じる"}
                    disabled={t.protected}
                    onClick={() => run("close", t.id)}
                  >
                    <Icon name={t.protected ? "lock" : "close"} size={16} />
                  </button>
                </div>
                {t.notice && (
                  <div className={css.notice} title={t.notice}>
                    {t.notice}
                  </div>
                )}
                {menu === t.id && <Settings t={t} />}
              </div>
            );
          })}
        </details>
      ))}
    </div>
  );
}
