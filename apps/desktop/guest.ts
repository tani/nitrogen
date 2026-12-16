import { ipcRenderer as i, contextBridge as b } from "electron";
if (process.isMainFrame)
  b.exposeInMainWorld("nostr", {
    getPublicKey: () => i.invoke("nostr"),
    signEvent: (e: unknown) => i.invoke("nostr", JSON.stringify(e)),
  });

for (const event of ["input", "change", "playing"])
  window.addEventListener(event, () => i.send("page-edited"), { capture: true, once: true });
