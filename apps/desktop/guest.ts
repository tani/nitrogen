import { ipcRenderer as i, contextBridge as b } from "electron";
import { watchVideos } from "./pipGuest.ts";

if (process.isMainFrame && process.argv.includes("--sumi-pip")) watchVideos();

if (process.isMainFrame && process.argv.includes("--sumi-nostr") && location.protocol === "https:")
  b.exposeInMainWorld("nostr", {
    getPublicKey: () => i.invoke("nostr"),
    signEvent: (e: unknown) => i.invoke("nostr", JSON.stringify(e)),
  });

if (process.argv.includes("--sumi-tab-sleep"))
  for (const event of ["input", "change", "playing"])
    window.addEventListener(event, () => i.send("page-edited"), { capture: true, once: true });
