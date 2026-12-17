import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import type { CompiledScript } from "./compile.ts";
import { background } from "./runtime.ts";

type Asset = { data: string; type: string };

async function assetBytes(dir: string, url: string, signal: AbortSignal): Promise<Asset> {
  const file = path.join(dir, createHash("sha256").update(url).digest("hex"));
  if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, "utf8"));
  const response = await fetch(url, {
    redirect: "error",
    signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
  });
  if (!response.ok || !response.body) throw Error(`${url}: ${response.status}`);
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > 8 * 1024 * 1024) throw Error("外部ファイルは 8 MiB までです");
    chunks.push(chunk);
  }
  const asset = {
    data: Buffer.concat(chunks, size).toString("base64"),
    type: response.headers.get("content-type")?.split(";")[0] || "application/octet-stream",
  };
  signal.throwIfAborted();
  fs.writeFileSync(file + ".tmp", JSON.stringify(asset));
  fs.renameSync(file + ".tmp", file);
  return asset;
}

function manifestFor({ rule, storage, connect }: CompiledScript) {
  let host_permissions: string[] | undefined;
  if (connect.length) {
    host_permissions = connect
      .filter((h) => h !== "self")
      .map((h) => `*://${h === "*" || /^[\d.]+$/.test(h) ? h : "*." + h}/*`);
    if (connect.includes("self")) host_permissions.push(...rule.matches);
  }
  return {
    manifest_version: 3,
    name: "Nitrogen Browser Script",
    version: "1",
    content_scripts: [rule],
    permissions: storage ? ["storage"] : undefined,
    host_permissions,
    background: connect.length ? { service_worker: "worker.js" } : undefined,
  };
}

export default async function writeExtension(
  dir: string,
  compiled: CompiledScript,
  signal: AbortSignal,
) {
  const { assets, render, connect } = compiled;
  const manifest = manifestFor(compiled);
  const required: string[] = [];
  const resources: Record<string, string> = Object.create(null);
  for (const { url, key } of assets) {
    const { type, data } = await assetBytes(path.dirname(dir), url, signal);
    if (key) resources[key] = `data:${type};base64,${data}`;
    else required.push(Buffer.from(data, "base64").toString());
  }
  signal.throwIfAborted();
  const source = render(required, resources);
  if (manifest.background) {
    fs.writeFileSync(
      path.join(dir, "worker.js"),
      `(${background.toString()})(${JSON.stringify(connect)})`,
    );
  }
  fs.writeFileSync(path.join(dir, "manifest.json"), JSON.stringify(manifest));
  fs.writeFileSync(path.join(dir, "script.js"), source);
}
