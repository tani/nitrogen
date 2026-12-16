import { copyFileSync } from "node:fs";
import { buildSync } from "esbuild";

buildSync({
  entryPoints: ["apps/desktop/main.ts", "packages/translate/worker.ts"],
  entryNames: "[name]",
  outdir: "dist",
  outExtension: { ".js": ".mjs" },
  platform: "node",
  format: "esm",
  target: "node22",
  bundle: true,
  minify: true,
  legalComments: "external",
  external: ["electron", "@ghostery/adblocker-electron-preload", "onnxruntime-node"],
});

// Sandboxed Electron preloads run as classic scripts, not ES modules.
buildSync({
  entryPoints: ["apps/desktop/preload.ts", "apps/desktop/guest.ts"],
  outdir: "dist",
  format: "iife",
  platform: "browser",
  bundle: true,
  external: ["electron"],
});
copyFileSync("apps/desktop/scrollbars.css", "dist/scrollbars.css");
