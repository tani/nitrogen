import fs from "node:fs";
import path from "node:path";
import electron from "electron";
import manifest from "../package.json" with { type: "json" };
if (process.platform !== "linux") throw Error("Linux required");
if (typeof electron !== "string") throw Error("Run the packager with Bun outside Electron");
const out = "release/nitrogen-browser-linux",
  dest = out + "/resources/app";
fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(path.dirname(electron), out, {
  recursive: true,
  filter: (p) =>
    !p.endsWith("/default_app.asar") &&
    (!p.includes("/locales/") || /\/(ja|en-US|en-GB)\.pak$/.test(p)),
});
fs.renameSync(out + "/electron", out + "/nitrogen-browser");
fs.copyFileSync("README.md", out + "/README.md");
fs.cpSync("apps/ui/dist", dest + "/apps/ui/dist", { recursive: true });
const { name, productName, version, main, type } = manifest;
fs.writeFileSync(
  dest + "/package.json",
  JSON.stringify({ name, productName, version, main, type }),
);
fs.cpSync("dist", dest + "/dist", { recursive: true });
const preload = "node_modules/@ghostery/adblocker-electron-preload";
fs.cpSync(preload, dest + "/" + preload, { recursive: true });
for (const [pkg, sub] of [
  ["onnxruntime-node", "dist"],
  ["onnxruntime-node", "bin/napi-v6/linux/" + process.arch],
  ["onnxruntime-common", "dist/cjs"],
]) {
  const base = "node_modules/" + pkg + "/";
  fs.cpSync(base + sub, dest + "/" + base + sub, {
    recursive: true,
    filter: (p) => !p.endsWith(".map") && !p.endsWith(".ts"),
  });
  fs.copyFileSync(base + "package.json", dest + "/" + base + "package.json");
}
for (const f of ["ORT-LICENSE.txt", "ORT-NOTICES.txt"])
  fs.copyFileSync("packages/translate/" + f, out + "/" + f);
// Read installed packages, including nested versions, without following workspace links.
const notices = [];
const manifests = new Bun.Glob("node_modules/**/package.json");
for (const file of manifests.scanSync(".")) {
  const dir = path.dirname(file);
  if (!/(?:^|[\\/])node_modules[\\/](?:@[^\\/]+[\\/])?[^\\/]+$/.test(dir)) continue;
  const meta = await Bun.file(file).json();
  const files = fs
    .readdirSync(dir)
    .filter(
      (f) =>
        /^(licen[cs]e|notice|copying)(\.|$)/i.test(f) && fs.statSync(path.join(dir, f)).isFile(),
    );
  if (files.length)
    notices.push(
      dir +
        " " +
        meta.version +
        "\n" +
        files.map((f) => fs.readFileSync(path.join(dir, f), "utf8")).join("\n"),
    );
}
fs.writeFileSync(out + "/THIRD_PARTY.txt", notices.join("\n\n"));
