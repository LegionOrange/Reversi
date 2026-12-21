import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  CONSOLE_ACTIONS,
  CONSOLE_BEZEL_RADIUS,
  CONSOLE_BEZEL_HEIGHT,
  CONSOLE_BODY_HEIGHT,
  CONSOLE_SCALE,
  CONSOLE_SCREEN_Y,
  CONSOLE_SUPPORT_HEIGHT,
  CONSOLE_TILT_DEGREES,
  CONSOLE_TILT_RADIANS,
  DIFFICULTY_OPTIONS,
  POPUP_ACTIONS,
  consoleActionFromUv,
  difficultyActionFromUv,
  getConsoleActionCenter,
  getConsoleActionWorldPoint,
  getConsoleCenterWorldPoint,
  getDifficultyActionCenter,
  getDifficultyActionWorldPoint,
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
const close = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} != ${expected}`);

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
  difficultyOpen: false,
  canUndo: false,
  canReset: true,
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
  assert.deepEqual(DIFFICULTY_OPTIONS.map((option) => option.detail), [
    "Slump",
    "Evaluering + slump",
    "Minimax · djup 3",
    "Minimax · djup 4",
  ]);
});

test("the compact physical console is 40 percent as large and tilts its back edge upward", () => {
  const wide = getTableConsoleLayout(1.6);
  const portrait = getTableConsoleLayout(0.5);
  close(CONSOLE_SCALE, 0.4);
  close(wide.width, 5.4 * 0.4);
  close(wide.depth, 2.7 * 0.4);
  close(portrait.width, 8.2 * 0.4);
  close(portrait.depth, 3.9 * 0.4);
  assert.equal(CONSOLE_TILT_DEGREES, 12);
  close(CONSOLE_SCREEN_Y, 0.22);
  close(CONSOLE_TILT_RADIANS, 12 * Math.PI / 180);
  assert.ok(wide.z - wide.depth / 2 * Math.cos(CONSOLE_TILT_RADIANS) > 4.5);
  assert.ok(portrait.z - portrait.depth / 2 * Math.cos(CONSOLE_TILT_RADIANS) > 4.5);
  assert.ok(wide.width < portrait.width);
  close(getConsoleCenterWorldPoint(wide)[1], CONSOLE_SCREEN_Y);
  assert.ok(CONSOLE_SCREEN_Y > 0.06, "The screen center stays above the board surface");
  assert.ok(CONSOLE_SUPPORT_HEIGHT > 0);
  assert.ok(
    getConsoleActionWorldPoint("difficulty", wide)[1] > getConsoleActionWorldPoint("reset", wide)[1],
    "The back edge toward the board is lifted",
  );
  assert.ok(CONSOLE_BEZEL_RADIUS <= CONSOLE_BEZEL_HEIGHT / 2);
  assert.ok(CONSOLE_BODY_HEIGHT < 0.18);
  assert.equal(getTableConsoleLayout(Number.NaN).z, wide.z);
  assert.match(app, /new Vector3\(0, -0\.1, 2\.55\)/);
  assert.match(app, /<TableConsole\n\s*state=\{consoleState\}\n\s*pickPlaneRef=\{consolePickPlane\}\n\s*popupPickPlaneRef=\{consolePopupPickPlane\}/);
  assert.doesNotMatch(app, /setViewOffset|oled-overlay|ScorePlaque|<Html/);
});

test("main and popup UV regions match their drawn controls and game mode", () => {
  const layout = getTableConsoleLayout(1.6);
  for (const action of CONSOLE_ACTIONS) {
    const center = getConsoleActionCenter(action);
    assert.equal(consoleActionFromUv({ x: center.u, y: center.v }), action);
    const point = getConsoleActionWorldPoint(action, layout);
    assert.ok(point.every(Number.isFinite));
  }
  for (const action of POPUP_ACTIONS) {
    const center = getDifficultyActionCenter(action);
    assert.equal(difficultyActionFromUv({ x: center.u, y: center.v }), action);
    const point = getDifficultyActionWorldPoint(action, layout);
    assert.ok(point.every(Number.isFinite));
  }
  assert.equal(consoleActionFromUv({ x: 0.5, y: 0.5 }), null);
  assert.equal(consoleActionFromUv(null), null);
  assert.equal(difficultyActionFromUv({ x: 0.5, y: 0.5 }), null);
  assert.equal(isConsoleActionEnabled("undo", initialState), false);
  assert.equal(isConsoleActionEnabled("reset", initialState), true);
  assert.equal(isConsoleActionEnabled("difficulty", initialState), true);
  assert.equal(isConsoleActionEnabled("expert", initialState), false);
  assert.equal(isConsoleActionEnabled("expert", { ...initialState, difficultyOpen: true }), true);
  assert.equal(isConsoleActionEnabled("undo", { ...initialState, canUndo: true }), true);
  assert.equal(isConsoleActionEnabled("undo", { ...initialState, mode: "p2p", canUndo: true }), false);
  assert.equal(isConsoleActionEnabled("reset", { ...initialState, mode: "p2p", canReset: false }), false);
  assert.equal(isConsoleActionEnabled("difficulty", { ...initialState, mode: "local" }), false);
});

test("the clean canvas textures, transparent popup and projected controls use real state", () => {
  assert.match(consoleSource, /new CanvasTexture\(canvas\)/);
  assert.match(consoleSource, /<RoundedBox/);
  assert.match(consoleSource, /name="table-console"/);
  assert.match(consoleSource, /<meshBasicMaterial map=\{texture\} toneMapped=\{false\} side=\{DoubleSide\}/);
  assert.match(consoleSource, /ref=\{pickPlaneRef\}[\s\S]*?name="table-console-screen"/);
  assert.match(consoleSource, /name="table-console-difficulty"/);
  assert.match(consoleSource, /transparent\n\s*opacity=\{0\.96\}\n\s*depthWrite=\{false\}/);
  assert.match(consoleSource, /dataset\.consolePopupActions/);
  assert.match(consoleSource, /dataset\.reversiTexture = kind/);
  assert.match(consoleSource, /drawTableConsole\(context, state\)/);
  assert.match(consoleSource, /drawDifficultyPopup\(context, state\)/);
  assert.match(consoleSource, /context\.rect\(x, y, width, height\)/);
  assert.match(consoleSource, /fillText\("STÄNG"/);
  assert.match(consoleSource, /for \(const action of POPUP_ACTIONS\)/);
  assert.doesNotMatch(consoleSource, /roundedRectPath|TRYCK UTANFÖR/);
  assert.match(consoleSource, /rotation=\{\[CONSOLE_TILT_RADIANS, 0, 0\]\}/);
  assert.match(consoleSource, /#72c495/);
  assert.match(consoleSource, /#151d19/);
  assert.match(consoleSource, /#0d1210/);
  assert.doesNotMatch(consoleSource, /OLED|oled|scanlines|glare|STANDBY|CameraIcon/);
  assert.match(app, /data-console-kind="3d"/);
  assert.match(app, /data-console-mounted=\{diagnosticCapture \? "false" : "true"\}/);
  assert.match(app, /data-difficulty-open=\{difficultyOpen \? "true" : "false"\}/);
  assert.match(app, /consoleState=\{diagnosticCapture \? null : consoleState\}/);
  assert.match(app, /onConsoleAction=\{selectConsoleAction\}/);
  assert.match(app, /difficultyActionFromUv\(hit\.uv\)/);
  assert.match(app, /Outside clicks are ignored/);
  assert.doesNotMatch(app, /consoleHit\.dismiss|TRYCK UTANFÖR/);
});

test("keyboard alternatives remain available and camera and menu stay outside", () => {
  const header = app.split("<header")[1].split("</header>")[0];
  assert.doesNotMatch(header, /onClick=\{undo\}|onClick=\{reset\}|UndoIcon|difficulty/);
  assert.match(header, /aria-live="polite"/);
  assert.match(header, /gameInProgress \? " game-header-dimmed" : ""/);
  assert.match(app, /const gameInProgress = state\.moveNumber > 0 && !isGameOver && !menuOpen/);
  assert.match(app, /data-testid="console-accessible"/);
  assert.match(app, /data-testid="console-reset-accessible"/);
  assert.match(app, /data-testid="console-difficulty-accessible"/);
  assert.match(app, /aria-expanded=\{difficultyOpen\}/);
  assert.match(app, /difficultyOpen && DIFFICULTY_OPTIONS\.map/);
  assert.match(app, /data-accessible-difficulty=\{option\.value\}/);
  assert.match(app, /data-testid="console-close-difficulty-accessible"/);
  assert.match(app, /<IconButton label="Återställ kamera"/);
  assert.doesNotMatch(app, /id="difficulty"|<select/);
  assert.match(styles, /\.game-header-dimmed \{[\s\S]*?opacity: 0\.42/);
  assert.match(styles, /\.console-a11y-controls:focus-within/);
  assert.doesNotMatch(styles, /oled-|scanlines|glare/);
});

test("browser CI clicks projected main and popup controls plus real board moves", () => {
  assert.match(capture, /testing-console-gui/);
  assert.match(capture, /dataset\.consoleActions/);
  assert.match(capture, /dataset\.consolePopupActions/);
  assert.match(capture, /dataset\.validMoves/);
  assert.match(capture, /clickConsoleAction\('difficulty'\)/);
  assert.match(capture, /clickDifficultyAction\('expert'\)/);
  assert.match(capture, /clickDifficultyAction\('closeDifficulty'\)/);
  assert.match(capture, /consolePopupOutside/);
  assert.match(capture, /popupDismissalFailed/);
  assert.match(capture, /clickConsoleAction\('undo'\)/);
  assert.match(capture, /clickConsoleAction\('reset'\)/);
  assert.match(capture, /result\.consoleActiveScreenshot/);
  assert.match(capture, /result\.consoleImagePixels/);
  assert.match(capture, /result\.consoleActiveImagePixels/);
  assert.match(capture, /console-texture\.png/);
  assert.match(capture, /difficulty-texture\.png/);
  assert.match(capture, /textureFailed \|\| imageFailed/);
  assert.match(capture, /undoing-through-console/);
  assert.match(capture, /resetting-through-console/);
  assert.match(capture, /active\.headerDimmed !== true/);
  assert.match(capture, /undone\.headerDimmed !== false/);
  assert.match(capture, /result\.macroConsoleMounted !== 'false' \|\| result\.discConsoleMounted !== 'false'/);
  assert.match(workflow, /3D console GUI interaction failed/);
  assert.match(workflow, /Popup outside click or explicit close failed/);
  assert.match(workflow, /Active-game console or header dimming failed/);
  assert.match(workflow, /Console undo failed/);
  assert.match(workflow, /Console reset failed/);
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
