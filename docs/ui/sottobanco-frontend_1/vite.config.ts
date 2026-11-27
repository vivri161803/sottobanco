import { defineConfig } from "vite";
import { resolve } from "node:path";

// Two pages: the app (index.html) and the component gallery (gallery.html).
export default defineConfig({
  build: {
    rollupOptions: {
      input: {
        app: resolve(__dirname, "index.html"),
        gallery: resolve(__dirname, "gallery.html"),
      },
    },
  },
});
