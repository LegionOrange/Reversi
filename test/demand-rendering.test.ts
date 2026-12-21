import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const app = read("src/App.tsx");
const consoleSource = read("src/TableConsole.tsx");
const fibers = read("src/visuals/FeltLODSystem.tsx");
const diagnostics = read("src/visuals/PerformanceDiagnostics.tsx");
const clock = read("src/visuals/DemandClock.ts");
const capture = read(".github/preview/capture.mjs");
const workflow = read(".github/workflows/photorealism-preview.yml");
const readme = read("README.md");
const materialDoc = read("docs/material-model.md");

test("demand rendering wakes for camera, React state, textures and active animation", () => {
  assert.match(app, /frameloop="demand"/);
  assert.match(app, /<DemandClock \/>/);
  assert.match(app, /onChange=\{\(\) => invalidate\(\)\}/);
  assert.match(app, /useEffect\(\(\) => \{ invalidate\(\); \}, \[\s*board,/);
  assert.match(app, /discNeedsNextFrame\(/);
  assert.match(app, /const introductionComplete = useRef\(reducedMotion\)/);
  assert.match(app, /if \(reducedMotion \|\| age >= INTRODUCTION_DURATION_SECONDS\) introductionComplete\.current = true/);
  assert.match(app, /GHOST_REST_Y \+ GHOST_HOVER_LIFT/);
  assert.match(app, /motionNeedsNextFrame\(y, GHOST_REST_Y\) \|\| motionNeedsNextFrame\(yaw, 0\)/);
  assert.doesNotMatch(app, /ghostHeight\(state\.clock\.elapsedTime/);
  assert.equal((consoleSource.match(/texture\.needsUpdate = true;\s*invalidate\(\);/g) ?? []).length, 2);
  assert.match(consoleSource, /const popupKind = state\.difficultyOpen \? "difficulty" : state\.brightnessOpen \? "brightness" : null/);
  assert.match(app, /gl\.toneMappingExposure = visualSettings\.exposure \* visualSettings\.roomBrightness/);
  assert.match(consoleSource, /useEffect\(\(\) => \{ invalidate\(\); \}, \[invalidate, layout\]\)/);
  assert.match(fibers, /useEffect\(\(\) => \{ invalidate\(\); \}, \[distance, invalidate, system\]\)/);
});

test("the demand clock excludes idle time instead of snapping damping", () => {
  assert.match(clock, /addEffect\(\(timestamp\)/);
  assert.match(clock, /addTail\(\(\) => \{ running = false; \}\)/);
  assert.match(clock, /resetDemandClock\(clock, timestamp\)/);
});

test("browser CI proves zero idle frames and a camera-driven wake", () => {
  assert.match(diagnostics, /dataset\.perfFrames = String\(renderedFrames\.current\)/);
  assert.match(diagnostics, /renderedFrames\.current > 3/);
  assert.match(capture, /result\.idlePerformance = await measurePerfIdle\(page\)/);
  assert.match(capture, /result\.cameraWake = \{/);
  assert.match(capture, /result\.postCameraIdle = await measurePerfIdle\(page\)/);
  assert.match(capture, /result\.fullMotionIdle = await measurePerfIdle\(page, 800, 30000\)/);
  assert.match(capture, /result\.hoverWake = \{/);
  assert.match(capture, /result\.hoverIdle = await measurePerfIdle\(page, 800, 30000\)/);
  assert.match(capture, /result\.brightnessPopupIdle = await measurePerfIdle\(page, 800, 30000\)/);
  assert.match(capture, /const measurementStartedAt = Date\.now\(\)/);
  assert.match(capture, /await page\.waitForTimeout\(observationMs\)/);
  assert.match(capture, /await waitForHeaderOpacity\(false\);[\s\S]*result\.consoleUndo/);
  assert.match(capture, /result\.idlePerformance\.renderedFrames !== 0/);
  assert.match(capture, /result\.fullMotionIdle\.renderedFrames !== 0/);
  assert.match(capture, /result\.hoverIdle\.renderedFrames !== 0/);
  assert.match(capture, /result\.brightnessPopupIdle\.renderedFrames !== 0/);
  assert.match(workflow, /result\.brightnessPopupIdle\.renderedFrames !== 0/);
  assert.match(capture, /result\.normalMotionReducedMotion !== false/);
  assert.match(capture, /result\.cameraWake\.renderedFrames < 1/);
  assert.match(capture, /result\.postCameraIdle\.renderedFrames !== 0/);
  assert.match(workflow, /Idle WebGL rendering did not stop/);
  assert.match(workflow, /result\.hoverIdle\.renderedFrames !== 0/);
  assert.match(workflow, /Camera input did not wake demand rendering/);
  assert.match(workflow, /vibe\/demand-idle-performance/);
});

test("performance documentation describes demand rendering without promising CPU percentages", () => {
  assert.match(readme, /frameloop="demand"/);
  assert.match(readme, /data-perf-frames/);
  assert.match(readme, /inte en viss CPU-procent/);
  assert.doesNotMatch(readme, /Demand-rendering är inte aktiverat/);
  assert.match(materialDoc, /MOTION_REST_EPSILON = 0\.0001/);
  assert.match(materialDoc, /addEffect/);
  assert.match(materialDoc, /addTail/);
  assert.match(materialDoc, /inte förväxlas med isolerad GPU-tid, CPU-procent/);
});
