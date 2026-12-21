import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const build = read(".github/workflows/build.yml");
const preview = read(".github/workflows/photorealism-preview.yml");
const capture = read(".github/preview/capture.mjs");
const app = read("src/App.tsx");
const previewPackage = read(".github/preview/package.json");

test("main deploy prepares generated assets once and reuses the npm cache", () => {
  assert.equal((build.match(/decode-textures\.mjs/g) ?? []).length, 1);
  assert.equal((build.match(/generate-pwa-icons\.mjs/g) ?? []).length, 1);
  assert.match(build, /cache: npm/);
  assert.match(build, /cache-dependency-path: package\.json/);
  assert.match(build, /npm install --no-audit --no-fund --prefer-offline/);
  assert.match(build, /npm test --ignore-scripts/);
  assert.match(build, /npm run build --ignore-scripts/);
  assert.ok(build.indexOf("Prepare generated assets") < build.indexOf("npm test"));
});

test("image CI waits for rendered scenes instead of fixed initialization delays", () => {
  assert.match(app, /dataset\.sceneReady = "true"/);
  assert.match(app, /readyFrames\.current === 3/);
  assert.match(capture, /dataset\.sceneReady === 'true'/);
  assert.match(capture, /waitForSceneReady\(page\)/);
  assert.match(capture, /settleFrames\(page\)/);
  assert.doesNotMatch(capture, /waitForTimeout\((20000|15000|8000)\)/);
  assert.match(capture, /waitForTimeout\(1400\)/, "The CPU move and directed flip still get time to settle");
  assert.match(capture, /idlePerformance/);
  assert.match(capture, /cameraWake/);
  assert.match(capture, /postCameraIdle/);
  assert.match(capture, /fullMotionIdle/);
  assert.match(capture, /hoverWake/);
  assert.match(capture, /hoverIdle/);
  assert.match(capture, /waitForHeaderOpacity/);
});

test("image CI avoids debug actionability stalls and scales console accent checks", () => {
  assert.match(capture, /getByRole\('button', \{ name: 'Dölj', exact: true \}\)\.evaluate\(\(button\) => button\.click\(\)\)/);
  assert.doesNotMatch(capture, /getByRole\('button', \{ name: 'Dölj', exact: true \}\)\.click\(\)/);
  assert.match(capture, /\{ label, expected: expectedOutput \}, \{ timeout: 60000 \}\)/);
  assert.doesNotMatch(capture, /timeout: 10000/);
  for (const source of [capture, preview]) {
    assert.match(source, /initialPixels\.accentPixels > 2/);
    assert.match(source, /activePixels\.accentPixels > 2/);
    assert.match(source, /popupPixels\.accentPixels > 15/);
    assert.doesNotMatch(source, /initialPixels\.accentPixels > 15|activePixels\.accentPixels > 15/);
  }
});

test("image CI caches pinned browsers and publishes only failures before final diagnostics", () => {
  assert.match(previewPackage, /"playwright": "1\.66\.1"/);
  assert.match(preview, /actions\/cache@0057852bfaa89a56745cba8c7296529d2fc39830/);
  assert.match(preview, /path: ~\/\.cache\/ms-playwright/);
  assert.match(preview, /hashFiles\('\.\github\/preview\/package\.json'\)/);
  assert.match(preview, /cache: npm/);
  assert.doesNotMatch(preview, /Checkout complete/);
  const lines = preview.split("\n");
  for (const [label, step] of [["build", "build"], ["browser installer", "browsers"], ["capture", "capture"]]) {
    const index = lines.findIndex((line) => line.includes(`Publish ${label} diagnostics`));
    assert.ok(index >= 0, label);
    assert.equal(lines[index + 1].trim(), `if: always() && steps.${step}.outcome == 'failure'`, label);
  }
  assert.match(preview, /Publish verification diagnostics\n\s+if: always\(\)/);
  assert.match(preview, /npm test --ignore-scripts && npm run build --ignore-scripts/);
});
