import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const app = read("src/App.tsx");
const styles = read("src/styles.css");
const debug = read("src/visuals/MaterialDebugPanel.tsx");
const consoleSource = read("src/TableConsole.tsx");
const consoleModel = read("src/visuals/tableConsole.ts");
const scene = read("src/visuals/SceneSetup.tsx");

test("Safari cannot select or callout the board while text inputs remain selectable", () => {
  assert.match(app, /<main className="game-surface relative min-h-0 flex-1">/);
  assert.match(styles, /\.game-surface,\n\.game-surface canvas \{/);
  assert.match(styles, /-webkit-user-select: none/);
  assert.match(styles, /user-select: none/);
  assert.match(styles, /-webkit-touch-callout: none/);
  assert.match(styles, /-webkit-tap-highlight-color: transparent/);
  assert.match(styles, /-webkit-user-drag: none/);
  assert.match(styles, /touch-action: none/);
  assert.match(styles, /\.game-surface input,[\s\S]*?-webkit-user-select: text/);
  assert.match(styles, /\.game-surface input,[\s\S]*?user-select: text/);
});

test("the complete tone-mapped scene uses a modestly brighter default exposure", () => {
  assert.match(debug, /exposure: 1\.20/);
  assert.match(app, /gl\.toneMappingExposure = visualSettings\.exposure \* visualSettings\.roomBrightness/);
  assert.match(app, /gl\.toneMappingExposure = DEFAULT_VISUAL_SETTINGS\.exposure/);
});

test("the four intersection dots are flat grid ink rather than separate plastic props", () => {
  assert.match(app, /const INTERSECTION_MARKER_RADIUS = 0\.058/);
  assert.match(app, /new CircleGeometry\(INTERSECTION_MARKER_RADIUS, 32\)/);
  assert.match(app, /matrix\.setPosition\(x, GRID_LINE_Y, z\)/);
  assert.match(app, /createIntersectionMarkerMesh\(intersectionGeometry, lineMaterials\[index\]\)/);
  assert.match(app, /group\.add\(board, lines, intersections\)/);
  assert.match(app, /color: "#101713"/);
  assert.match(app, /transparent: false,\n\s*opacity: 1/);
  assert.doesNotMatch(app, /opacity: 0\.62|opacity: 0\.58|opacity: 0\.5/);
  assert.match(app, /resources\.intersectionGeometry\.dispose\(\)/);
  assert.doesNotMatch(app, /intersectionMaterial|intersection-plastic-marker|createMarkerGeometries\(0\.058/);
});

test("console feedback keeps menus on screen, shortens the stand and softens felt corners", () => {
  assert.match(consoleModel, /CONSOLE_SCREEN_Y = 0\.08/);
  assert.match(consoleModel, /CONSOLE_POPUP_LOCAL_Y = CONSOLE_SCREEN_LOCAL_Y \+ 0\.001/);
  assert.match(consoleModel, /CONSOLE_POPUP_LOCAL_Z = 0/);
  assert.match(consoleModel, /popupWidth: screenWidth/);
  assert.match(consoleModel, /popupDepth: screenDepth/);
  assert.match(consoleSource, /function drawUndoIcon/);
  assert.match(consoleSource, /function drawResetIcon/);
  assert.match(consoleSource, /function drawBrightnessIcon/);
  assert.match(consoleSource, /RUMMETS LJUSSTYRKA/);
  assert.doesNotMatch(consoleSource, /transparent\n\s*opacity=\{0\.96\}/);
  assert.match(consoleModel, /brightness: 0\.6/);
  assert.match(consoleModel, /brightness: 1\.4/);
  assert.match(consoleModel, /brightness: 1\.8/);
  assert.match(app, /setDifficultyOpen\(\(value\) => !value\);\n\s*setBrightnessOpen\(false\)/);
  assert.match(app, /setBrightnessOpen\(\(value\) => !value\);\n\s*setDifficultyOpen\(false\)/);
  assert.match(scene, /edge \/ 0\.12/);
  assert.match(scene, /\* 0\.12;/);
  assert.match(scene, /opacity=\{0\.62\}/);
});
