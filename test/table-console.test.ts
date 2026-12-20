import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  CONSOLE_ACTIONS,
  CONSOLE_BEZEL_HEIGHT,
  CONSOLE_BEZEL_RADIUS,
  CONSOLE_BEZEL_Y,
  CONSOLE_BODY_HEIGHT,
  CONSOLE_BODY_Y,
  CONSOLE_SCREEN_Y,
  DIFFICULTY_OPTIONS,
  consoleActionFromUv,
  getConsoleActionCenter,
  getConsoleActionWorldPoint,
  getTableConsoleLayout,
  isConsoleActionEnabled,
} from "../src/visuals/tableConsole.ts";
import type { TableConsoleState } from "../src/visuals/tableConsole.ts";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const app = read("src/App.tsx");
const consoleSource = read("src/TableConsole.tsx");
const styles = read("src/styles.css");
const types = read("src/gameTypes.ts");
const capture = read(".github/preview/capture.mjs");
const workflow = read(".github/workflows/photorealism-preview.yml");

const initialState: TableConsoleState = {
  lightScore: 2,
  darkScore: 2,
  lightLabel: "Du · ljus",
  darkLabel: "Datorn · mörk",
  current: "light",
  status: "Din tur · 4 möjliga drag",
  moveNumber: 0,
  mode: "cpu",
  difficulty: "normal",
  canUndo: false,
  isGameOver: false,
};

test("four shared CPU levels include a deeper expert minimax search", () => {
  assert.match(types, /export type Difficulty = "easy" \| "normal" \| "hard" \| "expert"/);
  assert.match(types, /export type GameMode = "cpu" \| "local" \| "p2p"/);
  assert.match(app, /import type \{ Difficulty, GameMode, Player \} from "\.\/gameTypes"/);
  assert.deepEqual(DIFFICULTY_OPTIONS.map((option) => option.value), ["easy", "normal", "hard", "expert"]);
  assert.match(app, /if \(difficulty === "easy"\) return moves\[Math\.floor\(Math\.random\(\) \* moves\.length\)\]/);
  assert.match(app, /const score = difficulty === "normal"[\s\S]*?evaluateBoard\(next, player\) \+ Math\.random\(\) \* 6/);
  assert.match(app, /difficulty === "expert" \? 4 : 3/);
});

test("the console is a physical mesh on the table and the camera frames it", () => {
  const wide = getTableConsoleLayout(1.6);
  const portrait = getTableConsoleLayout(0.5);
  assert.ok(wide.z - wide.depth / 2 > 4.5);
  assert.ok(portrait.z - portrait.depth / 2 > 4.5);
  assert.ok(wide.width < portrait.width);
  assert.ok(Math.abs((CONSOLE_BODY_Y - CONSOLE_BODY_HEIGHT / 2) - (-0.41)) < 1e-9);
  assert.ok(CONSOLE_SCREEN_Y > CONSOLE_BODY_Y + CONSOLE_BODY_HEIGHT / 2);
  assert.ok(CONSOLE_SCREEN_Y >= CONSOLE_BEZEL_Y + CONSOLE_BEZEL_HEIGHT / 2 + 0.019);
  assert.ok(CONSOLE_BEZEL_RADIUS <= CONSOLE_BEZEL_HEIGHT / 2);
  assert.match(consoleSource, /radius=\{CONSOLE_BEZEL_RADIUS\}/);
  assert.equal(getTableConsoleLayout(Number.NaN).z, wide.z);
  assert.match(app, /new Vector3\(0, -0\.1, 2\.55\)/);
  assert.match(app, /<TableConsole state=\{consoleState\} pickPlaneRef=\{consolePickPlane\}/);
  assert.doesNotMatch(app, /setViewOffset|oled-overlay|ScorePlaque|<Html/);
});

test("UV hit regions match every drawn button and respect game mode", () => {
  const layout = getTableConsoleLayout(1.6);
  for (const action of CONSOLE_ACTIONS) {
    const center = getConsoleActionCenter(action);
    assert.equal(consoleActionFromUv({ x: center.u, y: center.v }), action);
    const point = getConsoleActionWorldPoint(action, layout);
    assert.ok(point.every(Number.isFinite));
    assert.ok(Math.abs(point[1] - CONSOLE_SCREEN_Y) < 1e-9);
    assert.ok(Math.abs(point[2] - layout.z) <= layout.screenDepth / 2);
  }
  assert.equal(consoleActionFromUv({ x: 0.5, y: 0.5 }), null);
  assert.equal(consoleActionFromUv(null), null);
  assert.equal(isConsoleActionEnabled("undo", initialState), false);
  assert.equal(isConsoleActionEnabled("expert", initialState), true);
  assert.equal(isConsoleActionEnabled("undo", { ...initialState, canUndo: true }), true);
  assert.equal(isConsoleActionEnabled("undo", { ...initialState, mode: "p2p", canUndo: true }), false);
  assert.equal(isConsoleActionEnabled("expert", { ...initialState, mode: "local" }), false);
});

test("the clean canvas texture and projected controls are wired to real state", () => {
  assert.match(consoleSource, /new CanvasTexture\(canvas\)/);
  assert.match(consoleSource, /<RoundedBox/);
  assert.match(consoleSource, /name="table-console"/);
  assert.match(consoleSource, /<meshBasicMaterial map=\{texture\} toneMapped=\{false\} side=\{DoubleSide\}/);
  assert.match(consoleSource, /ref=\{pickPlaneRef\}[\s\S]*?name="table-console-screen"/);
  assert.doesNotMatch(consoleSource, /colorWrite=\{false\}/);
  assert.match(consoleSource, /dataset\.consoleActions/);
  assert.match(consoleSource, /drawTableConsole\(context, state\)/);
  assert.match(consoleSource, /#72c495/);
  assert.match(consoleSource, /#151d19/);
  assert.match(consoleSource, /#0d1210/);
  assert.doesNotMatch(consoleSource, /OLED|oled|scanlines|glare|STANDBY/);
  assert.match(app, /data-console-kind="3d"/);
  assert.match(app, /data-console-mounted=\{diagnosticCapture \? "false" : "true"\}/);
  assert.match(app, /consoleState=\{diagnosticCapture \? null : consoleState\}/);
  assert.match(app, /onConsoleAction=\{selectConsoleAction\}/);
});

test("keyboard alternatives remain available and the active-game header dims", () => {
  const header = app.split("<header")[1].split("</header>")[0];
  assert.doesNotMatch(header, /onClick=\{undo\}|UndoIcon|difficulty/);
  assert.match(header, /aria-live="polite"/);
  assert.match(header, /gameInProgress \? " game-header-dimmed" : ""/);
  assert.match(app, /const gameInProgress = state\.moveNumber > 0 && !isGameOver && !menuOpen/);
  assert.match(app, /data-testid="console-accessible"/);
  assert.match(app, /data-accessible-difficulty=\{option\.value\}/);
  assert.doesNotMatch(app, /id="difficulty"|<select/);
  assert.match(styles, /\.game-header-dimmed \{[\s\S]*?opacity: 0\.42/);
  assert.match(styles, /\.console-a11y-controls:focus-within/);
  assert.doesNotMatch(styles, /oled-|scanlines|glare/);
});

test("browser CI clicks projected 3D controls and a real board move", () => {
  assert.match(capture, /testing-console-gui/);
  assert.match(capture, /dataset\.consoleActions/);
  assert.match(capture, /dataset\.validMoves/);
  assert.match(capture, /clickConsoleAction\('expert'\)/);
  assert.match(capture, /clickConsoleAction\('undo'\)/);
  assert.match(capture, /result\.consoleActiveScreenshot/);
  assert.match(capture, /result\.consoleImagePixels/);
  assert.match(capture, /result\.consoleActiveImagePixels/);
  assert.match(capture, /console-texture\.png/);
  assert.match(capture, /textureFailed \|\| imageFailed/);
  assert.match(capture, /undoing-through-console/);
  assert.match(capture, /active\.headerDimmed !== true/);
  assert.match(capture, /undone\.headerDimmed !== false/);
  assert.match(capture, /result\.macroConsoleMounted !== 'false' \|\| result\.discConsoleMounted !== 'false'/);
  assert.match(workflow, /3D console GUI interaction failed/);
  assert.match(workflow, /Active-game console or header dimming failed/);
  assert.match(workflow, /Console undo failed/);
  assert.match(workflow, /Blank or unreadable 3D console texture/);
  assert.match(workflow, /Console GUI is not visibly rendered and updated/);
});

test("the studio background keeps its charcoal stone, light pool and reflective frame", () => {
  assert.match(app, /function createStudioPoolTexture\(\)/);
  assert.match(app, /createRadialGradient\(256, 256, 12, 256, 256, 252\)/);
  assert.match(app, /studioPool: createStudioPoolTexture\(\)/);
  assert.match(app, /textures\.studioPool\.dispose\(\)/);
  assert.match(app, /<color attach="background" args=\{\["#0b100f"\]\} \/>/);
  assert.match(app, /<fog attach="fog" args=\{\["#0b100f", 32, 82\]\} \/>/);
  assert.match(app, /<planeGeometry args=\{\[28, 22\]\} \/>/);
  assert.match(app, /map=\{textures\.studioPool\}/);
  assert.match(app, /roughness=\{0\.68\}[\s\S]*?clearcoat=\{0\.16\}[\s\S]*?envMapIntensity=\{0\.65\}/);
  assert.match(app, /roughness: 0\.48,[\s\S]*?metalness: 0\.16,[\s\S]*?clearcoat: 0\.32,[\s\S]*?envMapIntensity: 0\.9/);
});
