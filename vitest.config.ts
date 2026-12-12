import { defineConfig, mergeConfig } from "vitest/config";
import viteConfig from "./vite.config";

export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      environment: "jsdom",
      setupFiles: ["src/testSetup.ts"],
      include: ["src/**/*.test.{ts,tsx}", "scripts/**/*.test.mjs", "tests/browser/**/*.test.ts", "tests/coach/**/*.test.ts"],
    },
  }),
);
