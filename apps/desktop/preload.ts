import { ipcRenderer as i, contextBridge as b } from "electron";
import type {} from "@sumi/shared/model";

i.on("appearance", (_, active: boolean, rgba: string) => {
  const root = document.documentElement;
  if (!root) return;
  root.toggleAttribute("data-inactive", !active);
  root.style.setProperty("--system-tint", `#${rgba}`);
});

b.exposeInMainWorld("host", {
  mac: process.platform === "darwin",
  menu: (f) => i.on("menu", (_, action) => f(action)),
  count: (f) => i.on("count", (_, n) => f(n)),
  run: (...a) => i.invoke("run", ...a),
  listen: (f) => i.on("state", (_, s) => f(s)),
} satisfies Window["host"]);
