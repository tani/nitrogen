import { Script } from "node:vm";
import type { Script as UserScript } from "@sumi/shared/model.ts";
import { runtime } from "./runtime.ts";

export interface CompiledScript {
  name: string;
  pattern: string;
  render(required?: string[], resources?: Record<string, string>): string;
  rule: {
    matches: string[];
    exclude_matches: string[];
    include_globs?: string[];
    exclude_globs?: string[];
    run_at: string;
    all_frames: boolean;
    js: string[];
  };
  storage: boolean;
  connect: string[];
  assets: { url: string; key?: string }[];
}

type Metadata = Map<string, string[]>;
interface ScriptInfo {
  scriptHandler: string;
  script: { name: string; version?: string; matches: string[] };
}

const methods = [
  "getValue",
  "setValue",
  "listValues",
  "deleteValue",
  "getResourceText",
  "getResourceURL",
  "getResourceUrl",
  "xmlHttpRequest",
];
const legacy = (method: string) =>
  "GM_" + (method === "xmlHttpRequest" ? "xmlhttpRequest" : method);
const allowed = new Set([
  "none",
  "GM_addStyle",
  "GM.addStyle",
  "GM_info",
  "GM.info",
  ...methods.flatMap((m) => [legacy(m), "GM." + m]),
]);

function metadata(code: string) {
  const header = code.match(
    /^\s*\/\/[ \t]*==UserScript==[ \t]*\r?\n([\s\S]*?)^[ \t]*\/\/[ \t]*==\/UserScript==[ \t]*$/m,
  )?.[1];
  if (!header && code.includes("==UserScript==")) throw Error("UserScript ヘッダーが不正です");
  const meta: Metadata = new Map();
  for (const line of (header || "").split("\n")) {
    const m = /^\s*\/\/\s*@([\w-]+)\b(.*)$/.exec(line.trimEnd());
    if (!m) continue;
    const values = meta.get(m[1]);
    const value = m[2].trim();
    if (values) values.push(value);
    else meta.set(m[1], [value]);
  }
  for (const key of ["sandbox", "inject-into"])
    if (meta.has(key)) throw Error(`@${key} は未対応です`);
  const grants = new Set(meta.get("grant"));
  for (const grant of grants)
    if (!allowed.has(grant) || (grant === "none" && grants.size > 1))
      throw Error(`@grant ${grant} は利用できません`);
  return { meta, grants, hasHeader: !!header };
}

function injectionRule(meta: Metadata, pattern: string, hasHeader: boolean) {
  const matches =
    meta.get("match") || (meta.has("include") ? ["*://*/*"] : pattern.trim().split(/\s+/));
  const exclude_matches = meta.get("exclude-match") || [];
  for (const p of [...matches, ...exclude_matches])
    if (!/^(?:https?|\*):\/\/(?:\*|(?:\*\.)?[\w.-]+)\/\S*$/.test(p))
      throw Error(`URL パターンが不正です: ${p}`);
  const globs = (key: string) =>
    meta.get(key)?.map((p) => {
      if (!p || p.startsWith("/")) throw Error(`@${key} はグロブのみ対応です`);
      return p;
    });
  const run_at = (
    meta.get("run-at")?.[0] || (hasHeader ? "document-idle" : "document-end")
  ).replace("-", "_");
  if (!["document_start", "document_end", "document_idle"].includes(run_at))
    throw Error("@run-at が不正です");
  return {
    matches,
    exclude_matches,
    include_globs: globs("include"),
    exclude_globs: globs("exclude"),
    run_at,
    all_frames: hasHeader && !meta.has("noframes"),
    js: ["script.js"],
  };
}

function dependencies(meta: Metadata) {
  const assets: CompiledScript["assets"] = [
    ...(meta.get("require") || []).map((url) => ({ url })),
    ...(meta.get("resource") || []).map((line) => {
      const match = /^(\S+)\s+(\S+)$/.exec(line);
      if (!match) throw Error("@resource が不正です");
      return { key: match[1], url: match[2] };
    }),
  ];
  for (const asset of assets) {
    const u = new URL(asset.url);
    if (
      u.protocol !== "https:" &&
      !(u.protocol === "http:" && ["localhost", "127.0.0.1"].includes(u.hostname))
    )
      throw Error("外部依存には HTTPS が必要です");
  }
  return assets;
}

function renderer(
  code: string,
  grants: Set<string>,
  info: ScriptInfo,
  storage: boolean,
  needsRuntime: boolean,
) {
  const bindings: string[] = [];
  if (grants.has("GM_info")) bindings.push(`const GM_info=${JSON.stringify(info)};`);
  const style = `css=>{const s=document.createElement('style');s.textContent=css;(document.head||document.documentElement).append(s);return s}`;
  if (grants.has("GM_addStyle")) bindings.push(`const GM_addStyle=${style};`);
  const gm = [];
  if (grants.has("GM.addStyle")) gm.push(`addStyle:async ${style}`);
  if (grants.has("GM.info")) gm.push(`info:${JSON.stringify(info)}`);
  for (const m of methods) {
    if (grants.has(legacy(m))) bindings.push(`const ${legacy(m)}=api.${m};`);
    if (grants.has("GM." + m))
      gm.push(
        `${m}:${m === "xmlHttpRequest" ? "" : "async (...args)=>"}api.${m}${m === "xmlHttpRequest" ? "" : "(...args)"}`,
      );
  }
  if (gm.length) bindings.push(`const GM={${gm.join(",")}};`);
  return function render(required: string[] = [], resources: Record<string, string> = {}) {
    const init = needsRuntime
      ? `const api=${storage ? "await " : ""}(${runtime.toString()})(JSON.parse(${JSON.stringify(JSON.stringify(resources))}),${storage});`
      : "";
    const source = `(async()=>{\n${init}\n${bindings.join("\n")}\nawait (async()=>{\n${required.join("\n;\n")}\n${required.length ? ";" : ""}\n${code}\n})();\n})();`;
    new Script(source);
    return source;
  };
}

export default function compile({
  name: title,
  pattern,
  code,
}: Omit<UserScript, "enabled">): CompiledScript {
  const { meta, grants, hasHeader } = metadata(code);
  const name = title.trim() || meta.get("name")?.[0];
  if (!name || !code.trim()) throw Error("名前とコードが必要です");
  const rule = injectionRule(meta, pattern, hasHeader);
  const { matches } = rule;
  const info = {
    scriptHandler: "Sumi",
    script: { name, version: meta.get("version")?.[0], matches },
  };
  const uses = (m: string) => grants.has(legacy(m)) || grants.has("GM." + m);
  const storage = methods.some((m) => m.includes("Value") && uses(m));
  const connect = uses("xmlHttpRequest")
    ? (meta.get("connect") || ["self"]).map((h) => h.toLowerCase().replace(/^\*\./, ""))
    : [];
  for (const host of connect)
    if (!/^(?:\*|[\w.-]+)$/.test(host)) throw Error("@connect が不正です");
  const assets = dependencies(meta);
  const render = renderer(code, grants, info, storage, methods.some(uses));
  render();
  return { name, pattern: matches.join(" "), render, rule, storage, connect, assets };
}
