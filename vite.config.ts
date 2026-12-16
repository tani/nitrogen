import { defineConfig } from "vite-plus";

export default defineConfig({
  fmt: {
    printWidth: 100,
    tabWidth: 2,
    ignorePatterns: ["package-lock.json", "**/dist/**", "release/**"],
  },
  lint: {
    ignorePatterns: ["**/dist/**", "release/**"],
  },
});
