import { defineConfig, mergeConfig } from "vitest/config";
import viteConfig from "./vite.config";

export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      environment: "jsdom",
      setupFiles: ["src/testSetup.ts"],
      include: ["src/**/*.test.{ts,tsx}", "site/**/*.test.ts", "scripts/**/*.test.mjs", "tests/browser/**/*.test.ts", "tests/coach/**/*.test.ts"],
      // Vitest's default starts one worker per logical CPU minus one, and every worker
      // waits on the one Vite server in the main process for module transforms. When
      // other builds or test runs share the machine, that oversubscription stretched
      // heavy tests past their fixed timeouts; half the CPUs finished as fast when idle.
      maxWorkers: "50%",
    },
  }),
);
