import { useLayoutEffect, useRef, useState } from "react";
import { findBarHeight } from "@nitrogen-browser/shared/chrome";
import { Icon } from "@nitrogen-browser/shared/Icon";
import { run, type State } from "@nitrogen-browser/shared/model";
import { CommandButton } from "@nitrogen-browser/shared/ui/CommandButton";
import { matches } from "./Settings";
import css from "./FindBar.module.css";

const label = "ページ内を検索";

export function FindButton({ state, onClick }: { state: State; onClick: () => void }) {
  return (
    <CommandButton
      action="find"
      state={state}
      aria-expanded={!!state.findFocus}
      onClick={onClick}
    />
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
        <CommandButton
          action="findBack"
          state={state}
          size={17}
          aria-label="前を検索"
          disabled={!result?.matches}
          onClick={() => move(true)}
        />
        <CommandButton
          action="findEnter"
          state={state}
          size={17}
          aria-label="次を検索"
          disabled={!result?.matches}
          onClick={() => move(false)}
        />
      </div>
      <CommandButton
        action="findClose"
        state={state}
        className={css.done}
        aria-label="完了"
        title="検索を終了"
        onClick={close}
      >
        完了
      </CommandButton>
    </div>
  );
}
