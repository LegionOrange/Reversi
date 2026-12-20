import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { relative, resolve, sep } from "node:path";
import { defineConfig } from "vite";
import type { Plugin } from "vite";
import { createServiceWorkerSource } from "./scripts/service-worker.mjs";

const projectRoot = process.cwd();
const publicRoot = resolve(projectRoot, "public");

function listFiles(path: string): string[] {
  const absolute = resolve(projectRoot, path);
  if (!existsSync(absolute)) return [];
  if (statSync(absolute).isFile()) return [absolute];
  return readdirSync(absolute, { withFileTypes: true }).flatMap((entry) => (
    listFiles(relative(projectRoot, resolve(absolute, entry.name)))
  ));
}

const urlPath = (path: string) => path.split(sep).join("/");

function createVersion() {
  const hash = createHash("sha256");
  const roots = [
    "src",
    "public",
    "index.html",
    "package.json",
    "tsconfig.json",
    "vite.config.ts",
    "scripts/service-worker.mjs",
    "scripts/generate-pwa-icons.mjs",
  ];
  const files = [...new Set(roots.flatMap((root) => listFiles(root)))].sort();
  for (const file of files) {
    hash.update(urlPath(relative(projectRoot, file)));
    hash.update(readFileSync(file));
  }
  return hash.digest("hex").slice(0, 16);
}

function pwaServiceWorker(): Plugin {
  let version = "dev";
  return {
    name: "reversi-pwa-service-worker",
    apply: "build",
    buildStart() {
      version = createVersion();
    },
    generateBundle(_options, bundle) {
      const publicFiles = listFiles("public").map((file) => `./${urlPath(relative(publicRoot, file))}`);
      const bundleFiles = Object.keys(bundle).map((file) => `./${urlPath(file)}`);
      const urls = ["./", "./index.html", ...publicFiles, ...bundleFiles];
      this.emitFile({
        type: "asset",
        fileName: "sw.js",
        source: createServiceWorkerSource(version, urls),
      });
    },
  };
}

export default defineConfig({
  base: "/Reversi/",
  plugins: [pwaServiceWorker()],
});
