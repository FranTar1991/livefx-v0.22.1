import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, externalizeDepsPlugin } from "electron-vite";
import react from "@vitejs/plugin-react";

const projectRoot = fileURLToPath(new URL(".", import.meta.url));
const rendererDirectory = resolve(projectRoot, "src/renderer");

export default defineConfig({
  // electron-vite's defaults compile these to out/main/index.js and
  // out/preload/index.js, matching package.json and the preload path.
  main: {
    plugins: [externalizeDepsPlugin()],
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
  },
  renderer: {
    assetsInclude: ["**/*.glb"],
    plugins: [react()],
    build: {
      rollupOptions: {
        input: {
          control: resolve(rendererDirectory, "control.html"),
          output: resolve(rendererDirectory, "output.html"),
        },
      },
    },
  },
});
