import { Icon } from "@sumi/shared/Icon";
import { run, type Tab, type State } from "@sumi/shared/model";
import css from "./Reader.module.css";

export function subscribeFeed(tab: Tab) {
  if (tab.feed) return run("subscribeFeed", tab.id, tab.feed.links[0].url);
}

export function FeedButton({
  tab,
  state,
  onClick,
  shortcut,
}: {
  tab: Tab;
  state: State;
  onClick: () => void;
  shortcut: string;
}) {
  if (!tab.feed || tab.feed.headlines) return null;
  const { links } = tab.feed;
  const primary = links[0];
  const added = state.feeds.includes(primary.url);
  const label = added ? "フィードを購読中" : "フィードを購読";
  return (
    <>
      <button
        aria-label={label}
        disabled={added}
        className={css.subscribe}
        title={[[label, shortcut].filter(Boolean).join(" · "), primary.title, primary.url]
          .filter(Boolean)
          .join("\n")}
        onClick={onClick}
      >
        <Icon name={added ? "check" : "rss"} />
      </button>
      {links.length > 1 && (
        <label className={css.choices} title="購読するフィードを選択">
          <Icon name="down" size={14} />
          <select
            aria-label="購読するフィードを選択"
            value=""
            onChange={(e) => run("subscribeFeed", tab.id, e.target.value)}
          >
            <option value="" disabled>
              フィードを選択
            </option>
            {links.map(({ url, title }) => {
              const subscribed = state.feeds.includes(url);
              return (
                <option key={url} value={url} disabled={subscribed}>
                  {subscribed ? "購読中 · " : ""}
                  {title && `${title} — `}
                  {url}
                </option>
              );
            })}
          </select>
        </label>
      )}
    </>
  );
}

export function FeedPage({
  tab,
  state,
  openReader,
}: {
  tab: Tab;
  state: State;
  openReader: () => void;
}) {
  if (!tab.feed?.headlines) return null;
  const { url, title } = tab.feed.links[0];
  const subscribed = state.feeds.includes(url);
  return (
    <section className={css.preview} aria-labelledby="feed-question">
      <div className={css.badge}>
        <Icon name={subscribed ? "check" : "rss"} size={32} />
      </div>
      <h1 id="feed-question" aria-live="polite">
        {subscribed ? "このフィードを購読中です" : "このフィードを購読しますか？"}
      </h1>
      <div className="group">
        <h2>{title || new URL(url).hostname}</h2>
        <p dir="ltr">{url}</p>
        {!!tab.feed.headlines.length && (
          <>
            <h3>最新の記事</h3>
            <ul>
              {tab.feed.headlines.map((headline, i) => (
                <li key={i}>{headline}</li>
              ))}
            </ul>
          </>
        )}
      </div>
      {!subscribed && <p>購読すると、すべてのコンテナで RSS リーダーに表示されます。</p>}
      <div className={css.actions}>
        <button
          className="secondary"
          onClick={() => run("feedSource", tab.id, url)}
          title="元の XML を表示"
        >
          {subscribed ? "XML を表示" : "購読しない"}
        </button>
        {subscribed ? (
          <button className="action" onClick={openReader}>
            RSS リーダーを開く
          </button>
        ) : (
          <button className="action" onClick={() => subscribeFeed(tab)}>
            購読する
          </button>
        )}
      </div>
    </section>
  );
}
