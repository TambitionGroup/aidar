import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

const own = (path: string) => resolve(import.meta.dirname, path);

/** Writes the file list and the version of this build into the service worker, so that it stores nothing else. */
function listForServiceWorker(): Plugin {
  return {
    name: "aidar-service-worker-files",
    enforce: "post",
    generateBundle(_options, bundle) {
      const worker = bundle["sw.js"];
      if (worker?.type !== "chunk") throw new Error("the build has no service worker");
      const hash = createHash("sha256");
      const files = ["/"]; // the shell, under the address that needs no redirect
      for (const [name, file] of Object.entries(bundle).sort(([a], [b]) => (a < b ? -1 : 1))) {
        hash.update(name).update(file.type === "chunk" ? file.code : file.source);
        if (name !== "sw.js" && name !== "index.html") files.push(`/${name}`);
      }
      for (const name of readdirSync(own("public")).sort()) {
        hash.update(name).update(readFileSync(own(`public/${name}`)));
        if (name !== "_headers") files.push(`/${name}`);
      }
      const build = JSON.stringify({ files, version: hash.digest("hex").slice(0, 16) });
      const code = worker.code.replace(/["'`]__AIDAR_BUILD__["'`]/, () => build);
      if (code === worker.code) throw new Error("the service worker names no build");
      worker.code = code;
    },
  };
}

export default defineConfig({
  root: import.meta.dirname,
  logLevel: "warn",
  plugins: [react(), listForServiceWorker()],
  build: {
    outDir: own("../../dist/web"),
    emptyOutDir: true,
    target: "safari16.4",
    modulePreload: { polyfill: false },
    assetsInlineLimit: 0,
    rollupOptions: {
      input: { app: own("index.html"), sw: own("src/sw.ts") },
      output: { entryFileNames: ({ name }) => (name === "sw" ? "sw.js" : "assets/[name]-[hash].js") },
    },
  },
});
