import { useState, useEffect } from "react";
import { run, type Tab } from "@nitrogen-browser/shared/model";
import { Icon } from "@nitrogen-browser/shared/Icon";
import css from "./Favicon.module.css";
export function Favicon({ tab }: { tab: Tab }) {
  const [src, set] = useState<string>();
  useEffect(() => {
    let current = true;
    if (tab.iconVersion)
      run("favicon", tab.id, tab.iconVersion)
        .then((data) => {
          if (current) set(data);
        })
        .catch(() => {
          if (current) set(undefined);
        });
    else set(undefined);
    return () => {
      current = false;
    };
  }, [tab.id, tab.iconVersion]);
  return src ? (
    <img className={css.icon} alt="" draggable={false} src={src} onError={() => set(undefined)} />
  ) : (
    <Icon name="public" size={16} />
  );
}
