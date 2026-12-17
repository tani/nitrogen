import { ipcRenderer as i, contextBridge as b } from "electron";
import { watchVideos } from "./pipGuest.ts";
import { watchSwipe } from "./swipe.ts";
import { discover } from "@nitrogen-browser/rss/discovery.ts";
import { scriptLink, scriptSource } from "@nitrogen-browser/scripts/discovery.ts";

if (
  process.isMainFrame &&
  process.argv.includes("--nitrogen-browser-userscripts") &&
  scriptLink(location.href)
)
  window.addEventListener("pageshow", () => {
    if (document.contentType !== "text/plain") return;
    const code = document.querySelector("body > pre")?.textContent;
    if (scriptSource(code)) i.send("userscript-found", location.href, code);
  });

if (process.isMainFrame && process.argv.includes("--nitrogen-browser-swipe"))
  watchSwipe((action) => i.send("history-swipe", action));

if (process.isMainFrame && process.argv.includes("--nitrogen-browser-rss"))
  window.addEventListener(
    "DOMContentLoaded",
    () => {
      discover((data) => i.send("feeds-found", location.href, data));
    },
    { once: true },
  );

if (process.isMainFrame && process.argv.includes("--nitrogen-browser-pip")) watchVideos();

if (
  process.isMainFrame &&
  process.argv.includes("--nitrogen-browser-nostr") &&
  location.protocol === "https:"
)
  b.exposeInMainWorld("nostr", {
    getPublicKey: () => i.invoke("nostr"),
    signEvent: (e: unknown) => i.invoke("nostr", JSON.stringify(e)),
  });

if (process.argv.includes("--nitrogen-browser-tab-sleep"))
  for (const event of ["input", "change", "playing"])
    window.addEventListener(event, () => i.send("page-edited"), { capture: true, once: true });
