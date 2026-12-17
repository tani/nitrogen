import fs from "node:fs";
import path from "node:path";
import electron from "electron";
import manifest from "../package.json" with { type: "json" };
import lock from "../package-lock.json" with { type: "json" };
if (process.platform !== "linux") throw Error("Linux required");
// Under Node the Electron package exports the executable path.
if (typeof electron !== "string") throw Error("Run the packager with Node.js");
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
// Keep shipped software notices, without shipping the compiler and the npm tree.
const notices = [];
for (const [dir, meta] of Object.entries(lock.packages)) {
  if (!dir.startsWith("node_modules/") || !fs.existsSync(dir) || "link" in meta) continue;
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
