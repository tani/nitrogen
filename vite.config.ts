import { resolve } from "node:path";
import { cp } from "node:fs/promises";
import { defineConfig } from "vite-plus";

const outDir = resolve("dist");
const external = ["electron", "@ghostery/adblocker-electron-preload", "onnxruntime-node"];

// Each sandboxed preload can require Electron but not other local chunks.
function preload(name: "preload" | "guest") {
  return {
    consumer: "server" as const,
    build: {
      outDir,
      emptyOutDir: false,
      target: "node22",
      rolldownOptions: {
        input: resolve(`apps/desktop/${name}.ts`),
        external: ["electron"],
        output: { format: "cjs" as const, entryFileNames: "[name].js", codeSplitting: false },
      },
    },
  };
}

export default defineConfig({
  root: "apps/ui",
  base: "./",
  test: {
    root: resolve("."),
    include: ["apps/desktop/**/*.test.ts"],
    testTimeout: 15_000,
  },
  builder: {
    async buildApp({ build, environments }) {
      await build(environments.client);
      await build(environments.desktop);
      await build(environments.preload);
      await build(environments.guest);
      await cp("apps/desktop/content", resolve(outDir, "content"), { recursive: true });
      await cp("apps/desktop/icon.png", resolve(outDir, "icon.png"));
    },
  },
  environments: {
    desktop: {
      consumer: "server",
      resolve: { noExternal: true, external },
      build: {
        outDir,
        emptyOutDir: true,
        target: "node22",
        minify: true,
        rolldownOptions: {
          input: {
            main: resolve("apps/desktop/main.ts"),
            worker: resolve("packages/translate/worker.ts"),
          },
          external,
          output: {
            format: "es",
            entryFileNames: "[name].mjs",
            chunkFileNames: "[name]-[hash].mjs",
          },
        },
      },
    },
    preload: preload("preload"),
    guest: preload("guest"),
    client: {
      build: {
        rolldownOptions: {
          plugins: [
            {
              name: "nitrogen-browser:hoist-use-client",
              transform: {
                filter: { id: /\/node_modules\/.*\.[cm]?js$/, code: /["']use client["']/ },
                handler(code) {
                  for (const node of this.parse(code).body) {
                    if (node.type !== "ExpressionStatement" || !node.directive) break;
                    if (node.directive === "use client") {
                      return code.slice(0, node.start) + code.slice(node.end);
                    }
                  }
                },
              },
              // All renderer chunks are client-side. Vite prepends preload helpers
              // after output.banner, so emit the directive after that step.
              generateBundle: {
                order: "post",
                handler(_, bundle) {
                  for (const chunk of Object.values(bundle)) {
                    if (chunk.type === "chunk") chunk.code = '"use client";\n' + chunk.code;
                  }
                },
              },
            },
          ],
        },
      },
    },
  },
  fmt: {
    printWidth: 100,
    tabWidth: 2,
    ignorePatterns: ["package-lock.json", "**/dist/**", "release/**"],
  },
  lint: {
    ignorePatterns: ["**/dist/**", "release/**"],
  },
});
