import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { Script } from "@sumi/shared/model.ts";
import compile from "./compile.ts";
import writeExtension from "./extension.ts";

type Draft = Omit<Script, "enabled">;
interface StoredScript extends Script {
  localId?: string;
  native?: boolean;
}

interface Extensions {
  loadExtension(dir: string): Promise<{ id: string }>;
  removeExtension(id: string): void;
}

interface ActiveScript {
  dir: string;
  loaded: [Extensions, string][];
  controller: AbortController;
}

export interface Registry {
  store(list: StoredScript[], draft: Draft, original?: Script): void;
  toggle(script: StoredScript): Promise<void>;
  remove(script: StoredScript): void;
  restore(list: StoredScript[], save: () => void): Promise<void>;
}

const validId = /^[a-f0-9-]{36}$/;

export function registry(
  root: string,
  session: { fromPartition(partition: string): { extensions: Extensions } },
): Registry {
  fs.mkdirSync(root, { mode: 0o700, recursive: true });
  const active = new Map<StoredScript, ActiveScript>();

  function store(list: StoredScript[], draft: Draft, original?: Script) {
    const { name, pattern } = compile(draft);
    const next: StoredScript = { name, pattern, code: draft.code, enabled: false };
    if (!original) {
      list.unshift(next);
      return;
    }
    const index = list.findIndex(
      (s) => s.name === original.name && s.pattern === original.pattern && s.code === original.code,
    );
    if (index < 0) throw Error("元のスクリプトが変更されました。選び直してください。");
    next.localId = list[index].localId;
    stop(list[index]);
    list[index] = next;
  }

  function stop(script: StoredScript) {
    const entry = active.get(script);
    if (!entry) return;
    active.delete(script);
    entry.controller.abort();
    for (const [extensions, id] of entry.loaded) extensions.removeExtension(id);
    fs.rmSync(entry.dir, { recursive: true, force: true });
  }
  async function start(script: StoredScript) {
    if (active.has(script)) throw Error("有効化中です");
    const compiled = compile(script);
    script.localId ??= randomUUID();
    if (!validId.test(script.localId)) throw Error("Invalid script ID");
    const dir = path.join(root, script.localId, "extension");
    fs.mkdirSync(dir, { recursive: true });
    const entry: ActiveScript = { dir, loaded: [], controller: new AbortController() };
    active.set(script, entry);
    try {
      await writeExtension(dir, compiled, entry.controller.signal);
      if (!active.has(script)) return;
      for (const c of ["personal", "work"]) {
        const { extensions } = session.fromPartition("persist:" + c);
        const { id } = await extensions.loadExtension(dir);
        if (!active.has(script)) {
          extensions.removeExtension(id);
          return;
        }
        entry.loaded.push([extensions, id]);
      }
      script.native = true;
      script.enabled = true;
    } catch (error) {
      stop(script);
      throw error;
    }
  }
  function remove(script: StoredScript) {
    stop(script);
    if (script.localId && validId.test(script.localId))
      fs.rmSync(path.join(root, script.localId), { recursive: true, force: true });
  }

  async function restore(list: StoredScript[], save: () => void) {
    for (const script of list) {
      if (!script.enabled) continue;
      try {
        // Legacy metadata was ignored; require review before expanding URL or frame scope.
        if (!script.native && script.code.includes("==UserScript==")) script.enabled = false;
        else await start(script);
      } catch (error) {
        console.warn(script.name, error instanceof Error ? error.message : error);
        script.enabled = false;
      }
      if (!script.enabled) save();
    }
  }

  async function toggle(script: StoredScript) {
    if (!script.enabled) return start(script);
    stop(script);
    script.enabled = false;
  }

  return { store, toggle, remove, restore };
}
