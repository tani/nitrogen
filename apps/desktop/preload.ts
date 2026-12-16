import { ipcRenderer as i, contextBridge as b } from "electron";
import type {} from "@sumi/shared/model";
b.exposeInMainWorld("host", {
  count: (f) => i.on("count", (_, n) => f(n)),
  run: (...a) => i.invoke("run", ...a),
  listen: (f) => i.on("state", (_, s) => f(s)),
} satisfies Window["host"]);
