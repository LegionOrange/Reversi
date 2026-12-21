import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const app = read("src/App.tsx");
const motion = read("src/visuals/MotionPreference.tsx");
const diagnostics = read("src/visuals/PerformanceDiagnostics.tsx");
const styles = read("src/styles.css");
const capture = read(".github/preview/capture.mjs");
const workflow = read(".github/workflows/photorealism-preview.yml");
const debug = read("src/visuals/MaterialDebugPanel.tsx");
const scene = read("src/visuals/SceneSetup.tsx");

test("one media-query preference drives every 3D animation and camera damping", () => {
  assert.match(motion, /\(prefers-reduced-motion: reduce\)/);
  assert.match(motion, /media\.addEventListener\("change", update\)/);
  assert.match(app, /const reducedMotion = usePrefersReducedMotion\(\)/);
  assert.match(app, /<MotionPreferenceContext\.Provider value=\{reducedMotion\}>/);
  assert.equal((app.match(/React\.useContext\(MotionPreferenceContext\)/g) ?? []).length, 5);
  assert.match(app, /enableDamping=\{!reducedMotion\}/);
  assert.match(app, /data-reduced-motion=\{reducedMotion \? "true" : "false"\}/);
  assert.doesNotMatch(app, /MathUtils\.damp/);
  assert.match(styles, /@media \(prefers-reduced-motion: reduce\)/);
});

test("performance diagnostics are opt-in and read renderer information without quality thresholds", () => {
  assert.match(app, /new URLSearchParams\(window\.location\.search\)\.get\("perf"\) === "1"/);
  assert.match(app, /\{performanceDiagnostics && <PerformanceRecorder target=\{performanceTarget\} \/>\}/);
  assert.match(app, /\{performanceDiagnostics && <PerformancePanel target=\{performanceTarget\} \/>\}/);
  assert.match(diagnostics, /sampler\.add\(delta \* 1000\)/);
  assert.match(diagnostics, /info\.render\.calls/);
  assert.match(diagnostics, /info\.render\.triangles/);
  assert.match(diagnostics, /gl\.info\.autoReset = false/);
  assert.match(diagnostics, /info\.reset\(\)/);
  assert.match(diagnostics, /info\.memory\.geometries/);
  assert.match(diagnostics, /info\.memory\.textures/);
  assert.match(diagnostics, /gl\.getPixelRatio\(\)/);
  assert.match(diagnostics, /data-testid="performance-panel"/);
  assert.match(app, /frameloop="demand"/);
  assert.match(diagnostics, /dataset\.perfFrames/);
  assert.doesNotMatch(diagnostics, /setPixelRatio|setSize\(|shadowMapSize\s*=/);
});

test("loopback CI records reduced motion and performance without deploying", () => {
  assert.match(capture, /page\.emulateMedia\(\{ reducedMotion: 'reduce' \}\)/);
  assert.match(capture, /performanceUrl\.searchParams\.set\('perf', '1'\)/);
  assert.match(capture, /data-sample-count/);
  assert.match(capture, /result\.reducedMotionDom/);
  assert.match(capture, /result\.performanceScreenshot/);
  assert.match(workflow, /vibe\/graphics-implementation/);
  assert.match(workflow, /vibe\/graphics-feedback/);
  assert.match(workflow, /vibe\/flip-pulse/);
  assert.match(workflow, /vibe\/table-console/);
  assert.match(workflow, /vibe\/compact-console-pwa/);
  assert.match(workflow, /vibe\/napped-cloth/);
  assert.match(capture, /testing-console-gui/);
  assert.match(capture, /clickConsoleAction\('difficulty'\)/);
  assert.match(capture, /clickDifficultyAction\('expert'\)/);
  assert.doesNotMatch(capture, /waitForTimeout\((20000|15000|8000)\)/);
  assert.match(workflow, /3D console GUI interaction failed/);
  assert.match(workflow, /Missing performance samples/);
  assert.match(workflow, /Reduced motion was not active/);
  const verification = workflow.split("node --input-type=module -e '")[1]?.split("\n          '")[0];
  assert.ok(verification);
  assert.doesNotMatch(verification, /'/);
  assert.match(verification, /result\.reducedMotionDom !== "true"/);
  assert.match(workflow, /preview-verification\.txt/);
  assert.match(workflow, /Publish verification diagnostics/);
  assert.match(workflow, /Expected five single-variable captures/);
  assert.match(workflow, /timeout --kill-after=15s 900s node \.github\/preview\/capture\.mjs/);
  assert.match(workflow, /Deliberately no GitHub Pages or other deployment step/);
  for (const name of ["felt-bump", "disc-roughness", "disc-wear", "light-fill", "camera-distance"]) {
    assert.ok(capture.includes(`captureVariant('${name}'`), `Missing CI variant ${name}`);
  }
});

test("visual experiments have unchanged defaults and remain query-only", () => {
  assert.match(debug, /lightFill: 1/);
  assert.match(debug, /roomBrightness: 1/);
  assert.match(debug, /cameraDistance: 1/);
  assert.match(debug, /Ljus · fyllnad/);
  assert.match(debug, /Kamera · avstånd/);
  assert.match(debug, /Dölj/);
  assert.match(scene, /fillLight = 1/);
  assert.match(scene, /intensity=\{0\.35 \* fillLight \* roomBrightness\}/);
  assert.match(scene, /intensity=\{18 \* roomBrightness\}/);
  assert.match(scene, /position=\{\[2, 5, -2\]\}/);
  assert.match(scene, /angle=\{Math\.PI \/ 4\}/);
  assert.match(scene, /color="#fff8e7"/);
  assert.match(scene, /penumbra=\{0\.4\}/);
  assert.doesNotMatch(scene, /<hemisphereLight/);
  assert.match(app, /<FreeCamera resetKey=\{cameraResetKey\} distanceScale=\{visualSettings\.cameraDistance\} \/>/);
  assert.match(app, /getCameraPose\(size\.width \/ Math\.max\(1, size\.height\), distanceScale\)/);
  assert.match(app, /\{debugMaterials && <MaterialDebugPanel/);
});
