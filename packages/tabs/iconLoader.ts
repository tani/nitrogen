import type { Session } from "electron";
import type { LiveTab } from "./index.ts";

const limit = 256 * 1024;
const types =
  /^image\/(png|x-png|gif|webp|avif|jpeg|svg\+xml|x-icon|vnd\.microsoft\.icon|ico|bmp)$/i;
export async function readIcon(session: Pick<Session, "fetch">, src: string, signal: AbortSignal) {
  if (src.length > limit * 2) return;
  const link = new URL(src);
  if (link.protocol === "data:") {
    if (types.test(src.slice(5).split(/[;,]/, 1)[0])) return src;
    return;
  }
  if (!["http:", "https:"].includes(link.protocol) || link.username || link.password) return;
  const r = await session.fetch(link.href, { credentials: "omit", signal, redirect: "error" });
  let mime = r.headers.get("content-type")?.split(";")[0].trim();
  if ((!mime || mime === "application/octet-stream") && link.pathname.endsWith(".ico"))
    mime = "image/x-icon";
  if (!r.ok || !mime || !types.test(mime) || Number(r.headers.get("content-length")) > limit) {
    await r.body?.cancel();
    return;
  }
  if (!r.body) return;
  const chunks: Uint8Array[] = [];
  let total = 0;
  const reader = r.body.getReader();
  while (true) {
    const { value: chunk, done } = await reader.read();
    if (done) break;
    total += chunk.byteLength;
    if (total > limit) {
      await reader.cancel();
      return;
    }
    chunks.push(chunk);
  }
  if (total) return "data:" + mime + ";base64," + Buffer.concat(chunks).toString("base64");
}
export function watch(tab: LiveTab, notify: () => void) {
  const wc = tab.v!.webContents;
  let controller: AbortController | undefined,
    timer: NodeJS.Timeout | undefined,
    declared = false;
  function reset() {
    clearTimeout(timer);
    controller?.abort();
    declared = false;
    tab.favicon = undefined;
    tab.iconVersion = (tab.iconVersion || 0) + 1;
  }
  async function load(list: string[]) {
    controller?.abort();
    const task = (controller = new AbortController());
    const signal = AbortSignal.any([task.signal, AbortSignal.timeout(6000)]);
    const page = wc.getURL();
    if (!/^https?:/.test(page)) return;
    const fallback = new URL("/favicon.ico", page).href;
    for (const src of new Set([...list.slice(0, 4), fallback])) {
      if (signal.aborted) return;
      const data = await readIcon(wc.session, src, signal).catch(() => undefined);
      if (task.signal.aborted) return;
      if (data) {
        if (tab.favicon !== data) {
          tab.favicon = data;
          tab.iconVersion = (tab.iconVersion ?? 0) + 1;
          notify();
        }
        return;
      }
    }
    if (!task.signal.aborted && tab.favicon) {
      tab.favicon = undefined;
      tab.iconVersion = (tab.iconVersion ?? 0) + 1;
      notify();
    }
  }
  wc.on("did-navigate", reset);
  wc.on("page-favicon-updated", (_, urls) => {
    declared = true;
    clearTimeout(timer);
    void load(urls);
  });
  wc.on("did-finish-load", () => {
    if (!declared) timer = setTimeout(() => load([]), 200);
  });
  wc.once("destroyed", () => {
    clearTimeout(timer);
    controller?.abort();
  });
}
