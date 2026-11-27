import { copyFileSync, mkdirSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const ENCODER_RUNTIME_FILES = ["ort-wasm-simd-threaded.asyncify.mjs", "ort-wasm-simd-threaded.asyncify.wasm"];

export function copyOrt(srcDir, destDir, only) {
  mkdirSync(destDir, { recursive: true });
  for (const name of readdirSync(srcDir)) {
    if (only && !only.includes(name)) continue;
    if (name.startsWith("ort-wasm") && (name.endsWith(".wasm") || name.endsWith(".mjs"))) {
      copyFileSync(join(srcDir, name), join(destDir, name));
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const web = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  copyOrt(join(web, "node_modules", "onnxruntime-web", "dist"), join(web, "public", "ort"), ENCODER_RUNTIME_FILES);
}
