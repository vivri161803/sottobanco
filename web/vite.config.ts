import { defineConfig } from "vite";
import { resolve } from "node:path";

export default defineConfig({
  base: process.env.VITE_BASE ?? "/relate-hackaton/",
  build: {
    rollupOptions: {
      input: {
        app: resolve(__dirname, "index.html"),
        gallery: resolve(__dirname, "gallery.html"),
        relateCheck: resolve(__dirname, "relate-check.html"),
        webllmCheck: resolve(__dirname, "webllm-check.html"),
        eval: resolve(__dirname, "eval.html"),
      },
    },
  },
  worker: {
    format: "es",
  },
  assetsInclude: ["**/*.wasm"],
});
