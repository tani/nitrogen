import { Icon } from "@nitrogen-browser/shared/Icon";
import { CommandButton } from "@nitrogen-browser/shared/ui/CommandButton";
import { run, type Tab, type State } from "@nitrogen-browser/shared/model";
import css from "./Reader.module.css";

export function subscribeFeed(tab: Tab) {
  if (tab.feed) return run("subscribeFeed", tab.id, tab.feed.links[0].url);
}

export function FeedButton({
  tab,
  state,
  onClick,
}: {
  tab: Tab;
  state: State;
  onClick: () => void;
}) {
  if (!tab.feed || tab.feed.headlines) return null;
  const { links } = tab.feed;
  const primary = links[0];
  const added = state.feeds.includes(primary.url);
  const label = added ? "フィードを購読中" : "フィードを購読";
  return (
    <>
      <CommandButton
        action="subscribeFeed"
        state={state}
        aria-label={label}
        disabled={added}
        className={css.subscribe}
        detail={primary.title ? `${primary.title}\n${primary.url}` : primary.url}
        icon={added ? "check" : undefined}
        onClick={onClick}
      />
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
