import { useLayoutEffect, useRef, useState, type DragEvent } from "react";
import { Favicon } from "./Favicon";
import { containerNames } from "@sumi/shared/chrome";
import { Icon, containers } from "@sumi/shared/Icon";
import { run, type State, type Tab } from "@sumi/shared/model";
import type { TabDrop } from "@sumi/shared/tabActions";
import css from "./Stacks.module.css";

export function Stacks({ tabs, active }: Pick<State, "tabs" | "active">) {
  const { extensions } = window.host;
  const current = useRef<HTMLButtonElement>(null);
  const drag = useRef<{ tab: Tab; stack: boolean; source: Element } | null>(null);
  const [guide, setGuide] = useState<TabDrop & { stack: boolean }>();

  useLayoutEffect(() => {
    const button = current.current;
    if (!button) return;
    const details = button.closest("details");
    if (details) details.open = true;
    button.scrollIntoView({ block: "nearest" });
  }, [active]);

  function endDrag() {
    drag.current = null;
    setGuide(undefined);
  }
  function source(tab: Tab, stack = false) {
    return {
      draggable: true,
      onDragStart(e: DragEvent) {
        drag.current = { tab, stack, source: e.currentTarget };
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("application/x-sumi-tab", String(tab.id));
      },
      onDragEnd: endDrag,
    };
  }
  function destination(tab: Tab, stack = false) {
    const marked = guide?.target === tab.id && guide.stack === stack;
    function accepts(from: NonNullable<typeof drag.current>) {
      if (stack) return from.tab.group !== tab.group;
      return !from.stack && from.tab.group === tab.group && from.tab.id !== tab.id;
    }
    function after(e: DragEvent) {
      const rect = e.currentTarget.getBoundingClientRect();
      const delta = e.clientY - (rect.top + rect.height / 2);
      // A drop on the center of another row swaps their order in either direction.
      if (Math.abs(delta) <= 1) return drag.current!.source.getBoundingClientRect().top < rect.top;
      return delta > 0;
    }
    return {
      "data-drop": marked ? (guide.after ? "after" : "before") : undefined,
      onDragOver(e: DragEvent) {
        if (!drag.current || !accepts(drag.current)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        const side = after(e);
        if (!marked || guide.after !== side) setGuide({ target: tab.id, after: side, stack });
      },
      onDragLeave(e: DragEvent) {
        if (e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget)) return;
        if (marked) setGuide(undefined);
      },
      onDrop(e: DragEvent) {
        if (!drag.current || !accepts(drag.current)) return;
        e.preventDefault();
        run("moveTab", drag.current.tab.id, { target: tab.id, after: after(e) });
        endDrag();
      },
    };
  }
  function row(t: Tab) {
    const protectedTab = extensions["tab-policies"] && t.protected;
    const sleeping = extensions["tab-sleep"] && t.sleeping;
    const container = extensions.containers ? `、${containerNames[t.c]}` : "";
    const audio = t.muted ? "、消音中" : t.audible ? "、音声を再生中" : "";
    const mute = t.muted ? "タブの消音を解除" : "タブを消音";
    return (
      <div
        key={t.id}
        {...destination(t)}
        onContextMenu={(e) => {
          e.preventDefault();
          run("tabMenu", t.id, { x: e.clientX, y: e.clientY });
        }}
      >
        <div className={css.tab} data-active={active === t.id}>
          <button
            {...source(t)}
            ref={active === t.id ? current : undefined}
            aria-current={active === t.id}
            aria-label={`${t.title}${container}${sleeping ? "、休止中" : ""}${audio}${t.video === "pip" ? "、ピクチャ・イン・ピクチャ" : ""}`}
            data-sleeping={sleeping}
            title={sleeping ? "休止中 · " + t.u : t.u}
            onClick={() => run("show", t.id)}
          >
            {extensions.favicon && <Favicon tab={t} />}
            <span className={css.title}>{t.title}</span>
            {t.video === "pip" && <Icon name="pip" size={14} />}
            {extensions.containers && <Icon name={containers[t.c]} size={14} />}
          </button>
          {audio && (
            <button
              aria-label={`${t.title}：${mute}`}
              title={mute}
              onClick={() => run("mute", t.id)}
            >
              <Icon name={t.muted ? "muted" : "volume"} size={16} />
            </button>
          )}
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
        ? Array.from(
            Map.groupBy(tabs, (t) => t.group),
            ([domain, list]) => (
              <details key={domain} open {...destination(list[0], true)}>
                <summary {...source(list[0], true)} title="ドラッグしてグループを並べ替え">
                  <Icon name="forward" size={14} />
                  <span className={css.title}>{domain}</span>
                  <small>{list.length}</small>
                </summary>
                {list.map(row)}
              </details>
            ),
          )
        : tabs.map(row)}
    </div>
  );
}
