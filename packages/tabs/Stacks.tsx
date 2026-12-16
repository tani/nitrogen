import { Favicon } from "./Favicon";
import { Icon, containers } from "@sumi/shared/Icon";
import { run, type State } from "@sumi/shared/model";
import css from "./Stacks.module.css";

export function Stacks({ tabs, active }: State) {
  return (
    <div className={css.tree}>
      {Object.entries(Object.groupBy(tabs, (t) => t.group)).map(([domain, list]) => (
        <details key={domain} open>
          <summary>
            <Icon name="chevron_right" size={18} />
            {domain} · {list?.length}
          </summary>
          {list?.map((t) => (
            <div
              key={t.id}
              onContextMenu={(e) => {
                e.preventDefault();
                run("tabMenu", t.id, { x: e.clientX, y: e.clientY });
              }}
            >
              <div className={css.tab}>
                <button
                  aria-current={active === t.id}
                  data-sleeping={t.sleeping}
                  title={t.sleeping ? "休止中 · " + t.u : t.u}
                  onClick={() => run("show", t.id)}
                >
                  <Favicon tab={t} />
                  <span className={css.title}>{t.title}</span>
                  <Icon name={containers[t.c]} size={14} />
                </button>
                <button
                  aria-label={t.protected ? "閉じる操作は禁止中" : "タブを閉じる"}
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
