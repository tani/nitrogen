import { cp, rm } from "node:fs/promises";

const clean = { recursive: true, force: true };
await Promise.all([rm("dist", clean), rm("apps/ui/dist", clean)]);

await Promise.all([
  Bun.build({
    entrypoints: ["apps/ui/index.html"],
    outdir: "apps/ui/dist",
    target: "browser",
    publicPath: "./",
    loader: { ".svg": "dataurl" },
    splitting: true,
    minify: true,
  }),
  Bun.build({
    entrypoints: ["apps/desktop/main.ts", "packages/translate/worker.ts"],
    outdir: "dist",
    target: "node",
    format: "esm",
    naming: { entry: "[name].mjs", chunk: "[name]-[hash].mjs" },
    external: ["electron", "@ghostery/adblocker-electron-preload", "onnxruntime-node"],
    splitting: true,
    minify: true,
  }),
  // Sandboxed preloads can require Electron, but not local chunks.
  Bun.build({
    entrypoints: ["apps/desktop/preload.ts", "apps/desktop/guest.ts"],
    outdir: "dist",
    target: "node",
    format: "cjs",
    naming: "[name].js",
    external: ["electron"],
    splitting: false,
  }),
  cp("apps/desktop/content", "dist/content", { recursive: true }),
  cp("apps/desktop/icon.png", "dist/icon.png"),
]);
