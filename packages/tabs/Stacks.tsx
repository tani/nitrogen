import { Favicon } from "./Favicon";
import { containerNames } from "@sumi/shared/chrome";
import { Icon, containers } from "@sumi/shared/Icon";
import { run, type State } from "@sumi/shared/model";
import css from "./Stacks.module.css";

export function Stacks({ tabs, active }: State) {
  return (
    <div className={css.tree}>
      {!tabs.length && <p className={css.empty}>開いているタブはありません</p>}
      {Object.entries(Object.groupBy(tabs, (t) => t.group)).map(([domain, list]) => (
        <details key={domain} open>
          <summary>
            <Icon name="forward" size={14} />
            <span className={css.title}>{domain}</span>
            <small>{list?.length}</small>
          </summary>
          {list?.map((t) => (
            <div
              key={t.id}
              onContextMenu={(e) => {
                e.preventDefault();
                run("tabMenu", t.id, { x: e.clientX, y: e.clientY });
              }}
            >
              <div className={css.tab} data-active={active === t.id}>
                <button
                  aria-current={active === t.id}
                  aria-label={`${t.title}、${containerNames[t.c]}${t.sleeping ? "、休止中" : ""}`}
                  data-sleeping={t.sleeping}
                  title={t.sleeping ? "休止中 · " + t.u : t.u}
                  onClick={() => run("show", t.id)}
                >
                  <Favicon tab={t} />
                  <span className={css.title}>{t.title}</span>
                  <Icon name={containers[t.c]} size={14} />
                </button>
                <button
                  aria-label={`${t.title}：${t.protected ? "閉じる操作は禁止中" : "タブを閉じる"}`}
                  title={t.protected ? "タブを右クリックして保護を解除" : "閉じる"}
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
            </div>
          ))}
        </details>
      ))}
    </div>
  );
}
