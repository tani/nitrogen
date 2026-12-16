import { useLayoutEffect, useRef, useState } from "react";
import { findBarHeight } from "@sumi/shared/chrome";
import { Icon } from "@sumi/shared/Icon";
import { run, type State } from "@sumi/shared/model";
import css from "./FindBar.module.css";

const label = "ページ内を検索";

export function FindButton({ state, onClick }: { state: State; onClick: () => void }) {
  return (
    <button
      aria-label={label}
      title={`${label}（${window.host.mac ? "⌘F" : "Ctrl+F"}）`}
      aria-expanded={!!state.findFocus}
      onClick={onClick}
    >
      <Icon name="search" />
    </button>
  );
}

export function FindBar({ id, focus }: { id: number; focus: number }) {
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
  }, [focus]);
  const close = () => run("find", id, "close");
  const move = (previous: boolean) => run("find", id, previous ? "previous" : "next");
  return (
    <div
      role="search"
      aria-label={label}
      className={css.bar}
      style={{ height: findBarHeight }}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return;
        if (e.key === "Escape") close();
        else if (e.key === "Enter" && e.target === input.current) move(e.shiftKey);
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
          title="前を検索（Shift+Enter）"
          disabled={!result?.matches}
          onClick={() => move(true)}
        >
          <Icon name="back" size={17} />
        </button>
        <button
          aria-label="次を検索"
          title="次を検索（Enter）"
          disabled={!result?.matches}
          onClick={() => move(false)}
        >
          <Icon name="forward" size={17} />
        </button>
      </div>
      <button className={css.done} title="検索を終了（Esc）" onClick={close}>
        完了
      </button>
    </div>
  );
}
