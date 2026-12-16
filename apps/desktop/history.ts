import { randomUUID } from "node:crypto";
import { app } from "electron";
import { historyPageSize, suggestionLimit, type Visit } from "@sumi/shared/history.ts";
import type { Context, ExtensionHost } from "./extensions.ts";

const capacity = 1000;

export function activateHistory(host: ExtensionHost, { db, enabled, save }: Context): void {
  const visits = (db.history ??= []);
  function allowed(c: string): c is Visit["c"] {
    return c === "personal" || (enabled.containers && c === "work");
  }

  // Navigation and title events often arrive together. Coalesce writes to library.json.
  let pending: NodeJS.Timeout | undefined;
  function flush() {
    clearTimeout(pending);
    pending = undefined;
    save();
  }
  function changed() {
    host.historyVersion++;
    pending ??= setTimeout(flush, 300);
  }
  app.on("before-quit", () => {
    if (pending) flush();
  });

  host.watch((tab, wc) => {
    const { c } = tab;
    if (!allowed(c)) return;
    let restoring = tab.history && tab.u;
    let current: Visit | undefined;
    const record = (u: string, sameDocument: boolean) => {
      const restored = restoring === u;
      restoring = undefined;
      if (sameDocument && current?.u === u) return;
      current = undefined;
      if (restored || u.length > 8192 || !/^https?:\/\//.test(u)) return;
      const url = new URL(u);
      if (url.username || url.password) return;
      const title = (sameDocument && wc.getTitle()) || url.hostname;
      current = { id: randomUUID(), c, u, title: title.slice(0, 512), at: Date.now() };
      visits.unshift(current);
      if (visits.length > capacity) {
        let count = 0;
        const last = visits.findIndex((v) => v.c === c && ++count > capacity);
        if (last !== -1) visits.splice(last, 1);
      }
      changed();
    };
    wc.on("did-navigate", (_, u) => record(u, false));
    wc.on("did-navigate-in-page", (_, u, main) => {
      if (main) record(u, true);
    });
    wc.on("page-title-updated", (_, title) => {
      const next = title.trim().slice(0, 512);
      if (current && next && current.title !== next && visits.includes(current)) {
        current.title = next;
        changed();
      }
    });
  });

  host.command("history", (_, c, request) => {
    if (!allowed(c) || typeof request?.query !== "string") throw Error("Invalid history query");
    const { page } = request;
    const needle = request.query.trim().toLowerCase();
    if (page !== "suggest" && (!Number.isSafeInteger(page) || page < 0))
      throw Error("Invalid history page");
    const distinct = page === "suggest" ? new Set<string>() : undefined;
    let skip = page === "suggest" ? 0 : page * historyPageSize;
    // One extra row tells the panel whether there is a next page.
    const limit = distinct ? suggestionLimit : historyPageSize + 1;
    const results: Visit[] = [];
    for (const v of visits) {
      if (v.c !== c || distinct?.has(v.u)) continue;
      if (needle && !v.title.toLowerCase().includes(needle) && !v.u.toLowerCase().includes(needle))
        continue;
      if (skip > 0) {
        skip--;
        continue;
      }
      distinct?.add(v.u);
      results.push(v);
      if (results.length === limit) break;
    }
    return JSON.stringify(results);
  });

  host.command("forget", (_, c, id) => {
    if (!allowed(c) || typeof id !== "string") throw Error("Invalid history selection");
    let keep = 0;
    for (const v of visits) {
      if (v.c !== c || (id !== "all" && v.id !== id)) visits[keep++] = v;
    }
    if (keep === visits.length) return;
    visits.length = keep;
    host.historyVersion++;
    flush();
  });
}
