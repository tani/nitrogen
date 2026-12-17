import { app, session } from "electron";
import { mkdtemp, readFile, realpath, writeFile, rm } from "node:fs/promises";
import { rmSync } from "node:fs";
import { isAbsolute, join, relative, sep } from "node:path";
import { tmpdir } from "node:os";

// Load only the validated files. Never hand Electron a mutable source manifest or a
// directory containing background pages, native bridges or extra permissions.
function fields(value: unknown, allowed: string[]): asserts value is Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw Error("Invalid manifest");
  for (const key of Object.keys(value))
    if (!allowed.includes(key)) throw Error(`Unsupported MV3 field: ${key}`);
}

async function stageContent(source: string, dest: string) {
  const root = await realpath(source);
  async function read(file: string) {
    const path = await realpath(join(root, file));
    const local = relative(root, path);
    if (isAbsolute(local) || local === ".." || local.startsWith(".." + sep))
      throw Error("Outside extension directory");
    return readFile(path);
  }
  const manifest: unknown = JSON.parse((await read("manifest.json")).toString());
  fields(manifest, ["manifest_version", "name", "version", "description", "content_scripts"]);
  if (
    manifest.manifest_version !== 3 ||
    !Array.isArray(manifest.content_scripts) ||
    !manifest.content_scripts.length
  )
    throw Error("MV3 content_scripts required");
  let serial = 0;
  for (const rule of manifest.content_scripts) {
    fields(rule, [
      "matches",
      "exclude_matches",
      "include_globs",
      "exclude_globs",
      "run_at",
      "all_frames",
      "css",
      "js",
      "world",
    ]);
    if (rule.world !== undefined && rule.world !== "ISOLATED")
      throw Error("Isolated world required");
    if (
      !Array.isArray(rule.matches) ||
      !rule.matches.length ||
      rule.matches.some((m) => typeof m !== "string" || !/^(https?|\*):\/\//.test(m))
    )
      throw Error("Only HTTP(S) matches are allowed");
    for (const type of ["js", "css"]) {
      const files = rule[type];
      if (files === undefined) continue;
      if (!Array.isArray(files)) throw Error("Invalid content scripts");
      const names = [];
      for (const file of files) {
        if (typeof file !== "string" || !file.endsWith("." + type))
          throw Error(`Expected .${type} file`);
        const name = `${serial++}.${type}`;
        await writeFile(join(dest, name), await read(file));
        names.push(name);
      }
      rule[type] = names;
    }
  }
  await writeFile(join(dest, "manifest.json"), JSON.stringify(manifest));
}

export async function loadChrome(source: string) {
  const dir = await mkdtemp(join(tmpdir(), "nitrogen-browser-chrome-"));
  try {
    await stageContent(source, dir);
    await session.fromPartition("persist:personal").extensions.loadExtension(dir);
    app.once("quit", () => rmSync(dir, { recursive: true, force: true }));
  } catch (error) {
    await rm(dir, { recursive: true, force: true });
    console.warn("Chrome 拡張を読み込めませんでした:", error);
  }
}
