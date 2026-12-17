import type { FeedDiscovery, FeedLink } from "@nitrogen-browser/shared/model.ts";

export const maxLinks = 20;
export const maxHeadlines = 5;
const feedType = /^application\/(?:rss|atom|rdf)\+xml\s*(?:;|$)/i;

export function feedURL(value: string) {
  if (!value || value.length > 8192) return;
  const u = URL.parse(value);
  if (u && /^https?:$/.test(u.protocol) && !u.username && !u.password) return u.href;
}

function alternatives() {
  const links: FeedLink[] = [];
  for (const link of document.querySelectorAll<HTMLLinkElement | HTMLAnchorElement>(
    'link[rel~="alternate" i][type][href], a[type][href]',
  )) {
    if (!feedType.test(link.type.trim()) || !link.getAttribute("href")?.trim()) continue;
    const url = feedURL(link.href);
    if (!url || links.some((item) => item.url === url)) continue;
    links.push({ url, title: link.title.trim().slice(0, 200) });
    if (links.length === maxLinks) break;
  }
  return links;
}

function title(parent: Element) {
  for (const child of parent.children) {
    if (child.localName === "title") return child.textContent.trim().slice(0, 200);
  }
  return "";
}

// Chromium renders feed MIME types as plain text and generic XML in its XML viewer.
function preview(url: string): FeedDiscovery | undefined {
  let root: Element;
  if (document.contentType === "text/plain") {
    const source = document.querySelector("pre")?.textContent;
    if (!source || !/^\s*</.test(source)) return;
    root = new DOMParser().parseFromString(source, "application/xml").documentElement;
  } else if (document.contentType.endsWith("xml")) {
    root =
      document.getElementById("webkit-xml-viewer-source-xml")?.firstElementChild ??
      document.documentElement;
  } else return;
  if (root.querySelector("parsererror")) return;
  const atom = root.localName === "feed";
  if (!atom && root.localName !== "rss" && root.localName !== "RDF") return;
  const channel = atom ? root : root.getElementsByTagNameNS("*", "channel")[0];
  if (!channel) return;
  const headlines: string[] = [];
  for (const entry of root.getElementsByTagNameNS("*", atom ? "entry" : "item")) {
    const text = title(entry);
    if (text) headlines.push(text);
    if (headlines.length === maxHeadlines) break;
  }
  return { links: [{ url, title: title(channel) }], headlines };
}

export function discover(report: (data: FeedDiscovery) => void) {
  const url = feedURL(location.href);
  if (!url) return;
  const feed = preview(url);
  if (feed) {
    window.addEventListener("pageshow", (event) => {
      if (event.persisted) report(feed);
    });
    return report(feed);
  }
  if (!document.head || document.contentType !== "text/html") return;
  let previous: FeedLink[] = [];
  function update() {
    const links = alternatives();
    if (
      links.length === previous.length &&
      links.every((link, i) => link.url === previous[i].url && link.title === previous[i].title)
    )
      return;
    previous = links;
    report({ links });
  }
  update();
  window.addEventListener("pageshow", (event) => {
    if (event.persisted && previous.length) report({ links: previous });
  });
  new MutationObserver((changes) => {
    if (
      changes.some(
        (change) =>
          change.type === "attributes" ||
          [...change.addedNodes, ...change.removedNodes].some(
            (node) => node instanceof HTMLLinkElement || node instanceof HTMLBaseElement,
          ),
      )
    )
      update();
  }).observe(document.head, {
    childList: true,
    subtree: true,
    attributeFilter: ["href", "rel", "type", "title"],
  });
  window.navigation.addEventListener("currententrychange", update);
}
