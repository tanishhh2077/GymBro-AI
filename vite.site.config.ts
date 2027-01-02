import { defineConfig } from "vite";
import { fileURLToPath, URL } from "node:url";

// The landing page is its own small site. It shares code with the app and is never part of the app's build.
export default defineConfig({
  root: fileURLToPath(new URL("./site", import.meta.url)),
  base: "./",
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  // The app's Tailwind setup would otherwise be picked up from the folder above.
  css: { postcss: { plugins: [] } },
  worker: { format: "es" },
  build: { outDir: "../dist-site", emptyOutDir: true },
  server: { port: 4183, strictPort: true },
  preview: { port: 4183, strictPort: true },
});
