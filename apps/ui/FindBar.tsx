import { useLayoutEffect, useRef, useState } from "react";
import { findBarHeight } from "@sumi/shared/chrome";
import { Icon } from "@sumi/shared/Icon";
import { run, type State } from "@sumi/shared/model";
import { matches, shortcut } from "./Settings";
import css from "./FindBar.module.css";

const label = "ページ内を検索";

export function FindButton({ state, onClick }: { state: State; onClick: () => void }) {
  return (
    <button
      aria-label={label}
      title={[label, shortcut(state, "find")].filter(Boolean).join(" · ")}
      aria-expanded={!!state.findFocus}
      onClick={onClick}
    >
      <Icon name="search" />
    </button>
  );
}

export function FindBar({ id, state }: { id: number; state: State }) {
  const input = useRef<HTMLInputElement>(null);
  const [result, setResult] = useState<{ active: number; matches: number }>();
  useLayoutEffect(() => {
    return window.host.findResult((tab, active, matches) => {
      if (tab === id) setResult({ active, matches });
    });
  }, [id]);
  useLayoutEffect(() => {
    input.current!.focus();
    input.current!.select();
  }, [state.findFocus]);
  const close = () => run("find", id, "close");
  const move = (previous: boolean) => run("find", id, previous ? "previous" : "next");
  return (
    <div
      role="search"
      aria-label={label}
      className={css.bar}
      style={{ height: findBarHeight }}
      onKeyDown={(e) => {
        if (matches(e, state, "findClose")) close();
        else if (e.target === input.current && matches(e, state, "findEnter")) move(false);
        else if (e.target === input.current && matches(e, state, "findBack")) move(true);
        else return;
        e.preventDefault();
      }}
    >
      <div className={css.field}>
        <Icon name="search" size={15} />
        <input
          ref={input}
          role="searchbox"
          aria-label={label}
          placeholder={label}
          autoComplete="off"
          onChange={(e) => {
            setResult(undefined);
            run("find", id, { text: e.currentTarget.value });
          }}
        />
        <output aria-live="polite">
          {result && (result.matches ? `${result.active} / ${result.matches}` : "一致なし")}
        </output>
      </div>
      <div className={css.steps}>
        <button
          aria-label="前を検索"
          title={["前を検索", shortcut(state, "findBack")].filter(Boolean).join(" · ")}
          disabled={!result?.matches}
          onClick={() => move(true)}
        >
          <Icon name="back" size={17} />
        </button>
        <button
          aria-label="次を検索"
          title={["次を検索", shortcut(state, "findEnter")].filter(Boolean).join(" · ")}
          disabled={!result?.matches}
          onClick={() => move(false)}
        >
          <Icon name="forward" size={17} />
        </button>
      </div>
      <button
        className={css.done}
        title={["検索を終了", shortcut(state, "findClose")].filter(Boolean).join(" · ")}
        onClick={close}
      >
        完了
      </button>
    </div>
  );
}
