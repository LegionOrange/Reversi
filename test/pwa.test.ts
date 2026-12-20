import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { createServiceWorkerSource } from "../scripts/service-worker.mjs";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const manifest = JSON.parse(read("public/manifest.webmanifest"));
const html = read("index.html");
const main = read("src/main.tsx");
const registration = read("src/pwa.ts");
const config = read("vite.config.ts");
const packageJson = read("package.json");
const capture = read(".github/preview/capture.mjs");
const workflow = read(".github/workflows/photorealism-preview.yml");

function createWorker(version: string, initialKeys: string[]) {
  const keys = [...initialKeys];
  const listeners: Record<string, (event: { waitUntil: (promise: Promise<unknown>) => void }) => void> = {};
  const deleted: string[] = [];
  const precache: string[][] = [];
  let claims = 0;
  let skipWaiting = 0;
  const cache = {
    addAll: async (urls: string[]) => { precache.push(urls); },
    put: async () => undefined,
  };
  const caches = {
    open: async (key: string) => {
      if (!keys.includes(key)) keys.push(key);
      return cache;
    },
    keys: async () => [...keys],
    delete: async (key: string) => {
      deleted.push(key);
      const index = keys.indexOf(key);
      if (index >= 0) keys.splice(index, 1);
      return true;
    },
    match: async () => undefined,
  };
  const self = {
    location: { href: "https://example.test/Reversi/sw.js", origin: "https://example.test" },
    clients: { claim: async () => { claims += 1; } },
    skipWaiting: async () => { skipWaiting += 1; },
    addEventListener: (type: string, listener: (event: never) => void) => { listeners[type] = listener; },
  };
  runInNewContext(createServiceWorkerSource(version, ["./", "./index.html", "./assets/index-hash.js", "./sw.js"]), {
    self,
    caches,
    URL,
    fetch: async () => new Response("ok"),
    Response,
  });

  return {
    keys,
    deleted,
    precache,
    get claims() { return claims; },
    get skipWaiting() { return skipWaiting; },
    dispatch: async (type: "install" | "activate") => {
      let pending: Promise<unknown> | undefined;
      listeners[type]({ waitUntil: (promise: Promise<unknown>) => { pending = promise; } });
      await pending;
    },
  };
}

test("the web app manifest and generated PNG icons meet home-screen install requirements", () => {
  assert.equal(manifest.id, "/Reversi/");
  assert.equal(manifest.start_url, "/Reversi/");
  assert.equal(manifest.scope, "/Reversi/");
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.theme_color, "#101513");
  assert.deepEqual(manifest.icons.map((icon: { sizes: string }) => icon.sizes), ["192x192", "512x512", "512x512"]);
  assert.ok(manifest.icons.some((icon: { purpose: string }) => icon.purpose === "maskable"));

  for (const icon of manifest.icons) {
    const path = `public${icon.src.slice("/Reversi".length)}`;
    const png = readFileSync(new URL(`../${path}`, import.meta.url));
    assert.equal(png.subarray(0, 8).toString("hex"), "89504e470d0a1a0a", icon.src);
    const [width, height] = icon.sizes.split("x").map(Number);
    assert.equal(png.readUInt32BE(16), width, icon.src);
    assert.equal(png.readUInt32BE(20), height, icon.src);
  }
  assert.match(html, /rel="manifest" href="\/Reversi\/manifest\.webmanifest"/);
  assert.match(html, /apple-mobile-web-app-capable/);
  assert.match(html, /apple-touch-icon/);
  assert.match(packageJson, /scripts\/generate-pwa-icons\.mjs/);
});

test("production registers a versioned worker and reloads only on controller changes", () => {
  assert.match(main, /if \(import\.meta\.env\.PROD\) registerReversiServiceWorker\(\)/);
  assert.match(registration, /navigator\.serviceWorker\.register\(`\$\{import\.meta\.env\.BASE_URL\}sw\.js`\)/);
  assert.match(registration, /addEventListener\("controllerchange"/);
  assert.match(registration, /window\.location\.reload\(\)/);
  assert.match(registration, /registration\.update\(\)/);
  assert.match(registration, /addEventListener\("visibilitychange", checkForUpdate\)/);
  assert.match(registration, /window\.setInterval\(checkForUpdate, PWA_UPDATE_INTERVAL_MS\)/);
  assert.match(registration, /PWA_UPDATE_INTERVAL_MS = 30000/);
  assert.match(config, /createHash\("sha256"\)/);
  assert.match(config, /fileName: "sw\.js"/);
  assert.match(config, /createServiceWorkerSource\(version, urls\)/);
});

test("first installation does not claim clients or cause a reload", async () => {
  const worker = createWorker("first", []);
  await worker.dispatch("install");
  assert.equal(worker.skipWaiting, 1);
  assert.equal(worker.precache.length, 1);
  assert.ok(worker.precache[0].every((url) => url.startsWith("https://example.test/Reversi/")));
  assert.ok(!worker.precache[0].some((url) => url.endsWith("sw.js")));
  await worker.dispatch("activate");
  assert.equal(worker.claims, 0);
  assert.deepEqual(worker.deleted, []);
});

test("a later version removes the old cache, claims clients and triggers reload", async () => {
  const worker = createWorker("second", ["reversi-first", "unrelated-cache"]);
  await worker.dispatch("activate");
  assert.equal(worker.claims, 1);
  assert.deepEqual(worker.deleted, ["reversi-first"]);
  assert.deepEqual(worker.keys, ["unrelated-cache"]);
  assert.match(registration, /controllerchange[\s\S]*?window\.location\.reload\(\)/);
});

test("loopback CI checks the actual manifest, icons and service worker", () => {
  assert.match(capture, /result\.pwa/);
  assert.match(capture, /serviceWorker/);
  assert.match(capture, /manifest/);
  assert.match(workflow, /PWA manifest or service worker failed/);
});
