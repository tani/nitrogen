import { ipcRenderer as i, contextBridge as b } from "electron";
import type {} from "@nitrogen-browser/shared/model";

i.on("appearance", (_, active: boolean, rgba: string) => {
  const root = document.documentElement;
  if (!root) return;
  root.toggleAttribute("data-inactive", !active);
  root.style.setProperty("--system-tint", `#${rgba}`);
});

const prefix = "--nitrogen-browser-features=";
const config = process.argv.findLast((arg) => arg.startsWith(prefix))!;
b.exposeInMainWorld("host", {
  extensions: JSON.parse(config.slice(prefix.length)),
  mac: process.platform === "darwin",
  menu: (f) => i.on("menu", (_, action) => f(action)),
  count: (f) => i.on("count", (_, n) => f(n)),
  target: (f) => i.on("target", (_, tab, link) => f(tab, link)),
  findResult: (f) => {
    const listener = (_: Electron.IpcRendererEvent, ...args: Parameters<typeof f>) => f(...args);
    i.on("find-result", listener);
    return () => {
      i.off("find-result", listener);
    };
  },
  run: (...a) => i.invoke("run", ...a),
  listen: (f) => i.on("state", (_, s) => f(s)),
} satisfies Window["host"]);
