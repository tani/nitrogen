import type { ComponentPropsWithoutRef } from "react";
import { binding, commands, displayKey, type Action } from "../commands";
import { Icon, type IconName } from "../Icon";
import type { State } from "../model";

export function shortcut(state: State, id: Action) {
  return displayKey(binding(id, state.bindings, window.host.mac), window.host.mac);
}

const icons: Partial<Record<Action, IconName>> = {
  settings: "settings",
  window: "window",
  sidebar: "sidebar",
  newTab: "add",
  back: "back",
  forward: "forward",
  reload: "refresh",
  stop: "stop",
  share: "share",
  pip: "pip",
  translate: "translate",
  book: "bookmark",
  subscribeFeed: "rss",
  find: "search",
  findBack: "back",
  findEnter: "forward",
};

type CommandButtonProps = ComponentPropsWithoutRef<"button"> & {
  action: Action;
  state: State;
  icon?: IconName;
  size?: number;
  detail?: string;
};

export function CommandButton({
  action,
  state,
  icon = icons[action],
  size,
  detail,
  children,
  "aria-label": label = commands[action].label.replace(/…$/, ""),
  title = label,
  ...props
}: CommandButtonProps) {
  const key = shortcut(state, action);
  const hint = key ? `${title} · ${key}` : title;
  return (
    <button
      type="button"
      aria-label={label}
      title={detail ? `${hint}\n${detail}` : hint}
      {...props}
    >
      {icon && <Icon name={icon} size={size} />}
      {children}
    </button>
  );
}
