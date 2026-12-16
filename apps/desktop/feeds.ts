import { url } from "@sumi/shared";
import type { FeedDiscovery } from "@sumi/shared/model.ts";
import { feedURL, maxHeadlines, maxLinks } from "@sumi/rss/discovery.ts";
import type { Context, ExtensionHost } from "./extensions.ts";

const validText = (text: unknown) => typeof text === "string" && text.length <= 200;

function valid(data: FeedDiscovery, page: string) {
  if (!Array.isArray(data?.links) || data.links.length > maxLinks) return false;
  for (const link of data.links) {
    if (typeof link?.url !== "string" || feedURL(link.url) !== link.url || !validText(link.title))
      return false;
  }
  return (
    data.headlines === undefined ||
    (data.links.length === 1 &&
      data.links[0].url === page &&
      Array.isArray(data.headlines) &&
      data.headlines.length <= maxHeadlines &&
      data.headlines.every(validText))
  );
}

// Chromium shows RSS and Atom as plain text, whose fallback encoding is not XML's UTF-8.
export function setupFeedEncoding(session: Electron.Session) {
  session.webRequest.onHeadersReceived(
    { urls: ["http://*/*", "https://*/*"], types: ["mainFrame"] },
    ({ responseHeaders: headers }, reply) => {
      if (!headers) return reply({});
      const type = Object.keys(headers).find((key) => key.toLowerCase() === "content-type");
      const value = type && headers[type][0];
      if (
        !type ||
        !value ||
        !/^application\/(?:rss|atom)\+xml\s*(?:;|$)/i.test(value) ||
        /;\s*charset\s*=/i.test(value)
      )
        return reply({});
      const disposition = Object.keys(headers).find(
        (key) => key.toLowerCase() === "content-disposition",
      );
      if (disposition && /^attachment/i.test(headers[disposition][0])) return reply({});
      headers[type] = [value + "; charset=utf-8"];
      reply({ responseHeaders: headers });
    },
  );
}

export function activateFeeds(host: ExtensionHost, { db, save, sendTo }: Context) {
  function subscribe(value: string) {
    const link = url(value);
    if (db.feeds.includes(link)) return;
    db.feeds.push(link);
    save();
  }
  host.command("feed", (_, value) => subscribe(value));
  host.command("subscribeFeed", ({ current }, id, link) => {
    if (
      current &&
      current.id === id &&
      !current.failure &&
      current.feed?.links.some((f) => f.url === link)
    )
      subscribe(link);
  });
  host.command("feedSource", (win, id, link) => {
    const tab = win.current;
    if (
      !tab ||
      tab.id !== id ||
      !tab.feed?.headlines ||
      tab.feed.links[0].url !== link ||
      !tab.v ||
      tab.failure
    )
      return;
    delete tab.feed.headlines;
    tab.v.setVisible(true);
    tab.v.webContents.focus();
    sendTo(win);
  });
  host.watch((tab, wc) => {
    tab.feed = undefined;
    wc.on("did-navigate", () => {
      if (tab.v?.webContents !== wc) return;
      if (tab.feed?.headlines && tab.owner.current === tab) tab.v.setVisible(true);
      tab.feed = undefined;
    });
    wc.ipc.on("feeds-found", (event, page, data: FeedDiscovery) => {
      if (
        tab.v?.webContents !== wc ||
        event.senderFrame !== wc.mainFrame ||
        page !== wc.getURL() ||
        !valid(data, page)
      )
        return;
      tab.feed = data.links.length ? data : undefined;
      if (data.headlines) {
        tab.title = data.links[0].title || new URL(page).hostname;
        tab.find?.clear();
        tab.v.setVisible(false);
        if (tab.owner.current === tab) tab.owner.webContents.focus();
      }
      if (data.headlines || tab.owner.current === tab) sendTo(tab.owner);
    });
  });
}
