import { Favicon } from "./Favicon";
import { containerNames } from "@sumi/shared/chrome";
import { Icon, containers } from "@sumi/shared/Icon";
import { run, type State, type Tab } from "@sumi/shared/model";
import css from "./Stacks.module.css";

export function Stacks({ tabs, active }: Pick<State, "tabs" | "active">) {
  const { extensions } = window.host;
  function row(t: Tab) {
    const protectedTab = extensions["tab-policies"] && t.protected;
    const sleeping = extensions["tab-sleep"] && t.sleeping;
    const container = extensions.containers ? `、${containerNames[t.c]}` : "";
    return (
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
            aria-label={`${t.title}${container}${sleeping ? "、休止中" : ""}`}
            data-sleeping={sleeping}
            title={sleeping ? "休止中 · " + t.u : t.u}
            onClick={() => run("show", t.id)}
          >
            {extensions.favicon && <Favicon tab={t} />}
            <span className={css.title}>{t.title}</span>
            {extensions.containers && <Icon name={containers[t.c]} size={14} />}
          </button>
          <button
            aria-label={`${t.title}：${protectedTab ? "閉じる操作は禁止中" : "タブを閉じる"}`}
            title={protectedTab ? "タブを右クリックして保護を解除" : "閉じる"}
            disabled={protectedTab}
            onClick={() => run("close", t.id)}
          >
            <Icon name={protectedTab ? "lock" : "close"} size={16} />
          </button>
        </div>
        {t.notice && (
          <div className={css.notice} title={t.notice}>
            {t.notice}
          </div>
        )}
      </div>
    );
  }
  return (
    <div className={css.tree}>
      {!tabs.length && <p className={css.empty}>開いているタブはありません</p>}
      {extensions["tab-stacks"]
        ? Object.entries(Object.groupBy(tabs, (t) => t.group)).map(([domain, list]) => (
            <details key={domain} open>
              <summary>
                <Icon name="forward" size={14} />
                <span className={css.title}>{domain}</span>
                <small>{list?.length}</small>
              </summary>
              {list?.map(row)}
            </details>
          ))
        : tabs.map(row)}
    </div>
  );
}
