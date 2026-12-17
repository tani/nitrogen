import { session, type WebContents } from "electron";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Extensions } from "@nitrogen-browser/shared/extensions.ts";
import type { Tab } from "@nitrogen-browser/shared/model.ts";

export interface Content {
  watch(wc: WebContents, c: Tab["c"]): void;
  setShield(enabled: boolean): Promise<void>;
}

const scrollbars = join(import.meta.dirname, "content", "scrollbars");
const adHiding = join(import.meta.dirname, "content", "ad-hiding");

function shieldToggle(manager: Electron.Extensions) {
  let id: string | undefined;
  let pending = Promise.resolve();
  return (enabled: boolean) => {
    const apply = async () => {
      if (enabled && !id) id = (await manager.loadExtension(adHiding)).id;
      else if (!enabled && id) {
        manager.removeExtension(id);
        id = undefined;
      }
    };
    // A disable must wait for any in-flight load, even after a previous toggle failed.
    pending = pending.then(apply, apply);
    return pending;
  };
}

export async function loadContent(extensions: Extensions): Promise<Content> {
  const hideAds = extensions.adblock && extensions["ad-hiding"];
  const partitions = extensions.containers
    ? ["persist:personal", "persist:work"]
    : ["persist:personal"];
  const managers =
    extensions.scrollbars || hideAds
      ? partitions.map((partition) => session.fromPartition(partition).extensions)
      : [];
  const toggles = hideAds ? managers.map(shieldToggle) : [];
  let shield = true;
  async function setShield(enabled: boolean) {
    shield = enabled;
    await Promise.all(toggles.map((toggle) => toggle(enabled)));
  }

  // Electron cannot load extensions in the in-memory partition. Reuse just their CSS.
  const [bars, ads] = await Promise.all([
    extensions.containers &&
      extensions.scrollbars &&
      readFile(join(scrollbars, "style.css"), "utf8"),
    extensions.containers && hideAds && readFile(join(adHiding, "style.css"), "utf8"),
    setShield(true),
    ...managers.map((manager) => extensions.scrollbars && manager.loadExtension(scrollbars)),
  ]);

  function watch(wc: WebContents, c: Tab["c"]) {
    if (c !== "private" || (!bars && !ads)) return;
    wc.on("dom-ready", () => {
      if (!/^https?:/.test(wc.getURL())) return;
      if (bars) wc.insertCSS(bars).catch(() => {});
      if (shield && ads) wc.insertCSS(ads).catch(() => {});
    });
  }
  return { watch, setShield };
}
