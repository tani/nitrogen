import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type InputEvent,
  type KeyboardEvent,
  type RefObject,
} from "react";
import { containerNames } from "@sumi/shared/chrome";
import { historyPageSize, suggestionLimit, type Visit } from "@sumi/shared/history";
import { Icon } from "@sumi/shared/Icon";
import { run, type Panel, type State, type Tab } from "@sumi/shared/model";
import { matches as shortcutMatches } from "./Settings";
import css from "./History.module.css";

function useVisits(
  box: Tab["c"],
  query: string,
  page: number | "suggest" | undefined,
  version?: number,
) {
  const [result, setResult] = useState<{
    box: Visit["c"];
    query: string;
    page: number | "suggest";
    visits: Visit[];
  }>();
  useEffect(() => {
    if (!window.host.extensions.history || box === "private" || page === undefined) {
      setResult(undefined);
      return;
    }
    let cancelled = false;
    run("history", box, { query, page }).then((data) => {
      if (!cancelled && data) setResult({ box, query, page, visits: JSON.parse(data) });
    });
    return () => {
      cancelled = true;
    };
  }, [box, query, page, version]);
  // While typing, the previous matches can still be narrowed locally until IPC replies.
  if (result?.box === box && result.page === page && (page === "suggest" || result.query === query))
    return result.visits;
}

export function History({ state, launch, box = "personal" }: Panel) {
  if (box === "private") return <p>一時コンテナの閲覧履歴は保存されません。</p>;
  return <VisitList key={box} box={box} state={state} launch={launch} />;
}

function VisitList({ state, launch, box }: Panel & { box: Visit["c"] }) {
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const [confirm, setConfirm] = useState(false);
  const [date] = useState(
    () => new Intl.DateTimeFormat("ja-JP", { dateStyle: "short", timeStyle: "short" }),
  );
  const visits = useVisits(box, query, state.active ? undefined : page, state.historyVersion);
  const more = !!visits && visits.length > historyPageSize;
  return (
    <>
      <div className={css.tools}>
        <h3>{containerNames[box]}の履歴</h3>
        {confirm ? (
          <>
            <span role="alert">このコンテナの履歴をすべて消去しますか？</span>
            <button className="secondary" onClick={() => setConfirm(false)}>
              キャンセル
            </button>
            <button
              className={css.clear}
              onClick={() => {
                run("forget", box, "all");
                setConfirm(false);
                setPage(0);
                setQuery("");
              }}
            >
              すべて消去
            </button>
          </>
        ) : (
          <button
            className={css.clear}
            onClick={() => setConfirm(true)}
            disabled={!visits?.length && !query && !page}
          >
            履歴を消去…
          </button>
        )}
      </div>
      <input
        type="search"
        aria-label="履歴を検索"
        placeholder="タイトルまたは URL で履歴を検索"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setPage(0);
          setConfirm(false);
        }}
      />
      {visits?.length === 0 && (
        <p role="status">{query ? "一致する履歴はありません。" : "閲覧履歴はありません。"}</p>
      )}
      {visits?.map(
        ({ id, u, title, at }, index) =>
          index < historyPageSize && (
            <div key={id} className="row">
              <button onClick={() => launch(u)} title={u}>
                <Icon name="history" />
                <span>
                  {title}
                  <small>{u}</small>
                </span>
              </button>
              <time className={css.date}>{date.format(at)}</time>
              <button
                aria-label="削除"
                title="履歴から削除"
                onClick={() => {
                  run("forget", box, id);
                  if (page && visits.length === 1) setPage(page - 1);
                }}
              >
                <Icon name="delete" size={16} />
              </button>
            </div>
          ),
      )}
      {(page > 0 || more) && (
        <div className={css.pages}>
          <button disabled={page === 0} onClick={() => setPage(page - 1)}>
            前へ
          </button>
          <span>{page + 1} ページ</span>
          <button disabled={!more} onClick={() => setPage(page + 1)}>
            次へ
          </button>
        </div>
      )}
    </>
  );
}

const labels = { window: "タブに切り替え", bookmark: "ブックマーク", history: "履歴" };
interface Suggestion {
  kind: keyof typeof labels;
  u: string;
  title: string;
  tabId?: number;
}

function matches(state: State, box: Tab["c"], query: string, history?: Visit[]) {
  const options: Suggestion[] = [];
  if (!query) return options;
  const seen = new Set<string>();
  function add(kind: Suggestion["kind"], u: string, title = "", tabId?: number) {
    if (seen.has(u) || (!u.toLowerCase().includes(query) && !title.toLowerCase().includes(query)))
      return;
    seen.add(u);
    options.push({ kind, u, title: title || new URL(u).hostname, tabId });
  }
  for (const t of state.tabs) {
    if (t.c === box && t.id !== state.active) add("window", t.u, t.title, t.id);
    if (options.length === suggestionLimit) return options;
  }
  for (const u of state.books) {
    add("bookmark", u);
    if (options.length === suggestionLimit) return options;
  }
  if (history) {
    for (const v of history) {
      add("history", v.u, v.title);
      if (options.length === suggestionLimit) break;
    }
  }
  return options;
}

interface AddressProps {
  tab?: Tab;
  box: Tab["c"];
  address: RefObject<HTMLInputElement | null>;
  state: State;
}

export function useSuggestions({ tab, box, address, state }: AddressProps) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string>();
  const popup = useRef<HTMLDivElement>(null);
  const history = useVisits(box, query, query ? "suggest" : undefined, state.historyVersion);
  const options = matches(state, box, query, history);
  const visible = options.length > 0;
  const active = options.findIndex((item) => item.u === selected);
  const dismiss = useCallback(() => {
    setQuery("");
    setSelected(undefined);
  }, []);
  useLayoutEffect(dismiss, [tab?.id, box, dismiss]);
  useLayoutEffect(() => {
    if (!visible) return;
    function outside(event: Event) {
      const target = event.target;
      if (target !== address.current && target instanceof Node && !popup.current?.contains(target))
        dismiss();
    }
    document.addEventListener("mousedown", outside, true);
    document.addEventListener("focusin", outside, true);
    window.addEventListener("blur", dismiss);
    return () => {
      document.removeEventListener("mousedown", outside, true);
      document.removeEventListener("focusin", outside, true);
      window.removeEventListener("blur", dismiss);
      run("suggestions", 0);
    };
  }, [visible, address, dismiss]);
  useLayoutEffect(() => {
    if (!visible) return;
    const input = address.current!;
    const menu = popup.current!;
    let edge = 0;
    function position() {
      const { left, bottom, width } = input.getBoundingClientRect();
      menu.style.left = `${left}px`;
      menu.style.top = `${bottom + 6}px`;
      menu.style.width = `${Math.min(Math.max(300, width), innerWidth - left - 10)}px`;
      menu.style.maxHeight = `${innerHeight - bottom - 18}px`;
      // The native guest is above the shell. Keep the page visible below the results.
      const next = Math.ceil(menu.getBoundingClientRect().bottom) + 8;
      if (next !== edge) {
        edge = next;
        run("suggestions", edge);
      }
    }
    position();
    const observer = new ResizeObserver(position);
    observer.observe(input);
    observer.observe(menu);
    window.addEventListener("resize", position);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", position);
    };
  }, [visible, address, state.sidebarHidden]);
  useLayoutEffect(() => {
    popup.current?.children[active]?.scrollIntoView({ block: "nearest" });
  }, [active]);

  function choose(item: Suggestion) {
    const input = address.current!;
    dismiss();
    if (item.tabId !== undefined) {
      input.blur();
      run("show", item.tabId);
    } else {
      input.value = item.u;
      input.form!.requestSubmit();
    }
  }
  function onInput(e: InputEvent<HTMLInputElement>) {
    setQuery(e.currentTarget.value.trim().toLowerCase());
    setSelected(undefined);
  }
  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (!visible) return;
    const down = shortcutMatches(e, state, "suggestionNext");
    if (shortcutMatches(e, state, "suggestionChoose") && active >= 0) {
      e.preventDefault();
      choose(options[active]);
    } else if (down || shortcutMatches(e, state, "suggestionPrevious")) {
      e.preventDefault();
      const next = down ? active + 1 : active < 0 ? options.length - 1 : active - 1;
      setSelected(options[next]?.u);
    }
  }
  const list = visible && (
    <div
      ref={popup}
      id="suggestions"
      role="listbox"
      aria-label="アドレス候補"
      className={css.suggestions}
      onMouseDown={(e) => e.preventDefault()}
    >
      {options.map((item, i) => (
        <button
          key={item.u}
          id={`suggestion-${i}`}
          role="option"
          aria-selected={i === active}
          tabIndex={-1}
          title={item.u}
          onClick={() => choose(item)}
        >
          <Icon name={item.kind} />
          <span>
            {item.title}
            <small>{item.u}</small>
          </span>
          <small>{labels[item.kind]}</small>
        </button>
      ))}
    </div>
  );
  const inputProps = {
    role: "combobox",
    "aria-autocomplete": "list",
    "aria-expanded": visible,
    "aria-controls": visible ? "suggestions" : undefined,
    "aria-activedescendant": active >= 0 ? `suggestion-${active}` : undefined,
  } as const;
  return { list, inputProps, onInput, onKeyDown, onBlur: dismiss, dismiss };
}
