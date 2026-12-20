import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  OLED_CONSOLE_HALF_HEIGHT,
  OLED_VIEWPORT_BOTTOM_MARGIN,
  OLED_WIDE_POSITION,
  getOledViewOffsetY,
} from "../src/visuals/oledLayout.ts";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const app = read("src/App.tsx");
const oled = read("src/OledConsole.tsx");
const styles = read("src/styles.css");
const types = read("src/gameTypes.ts");
const capture = read(".github/preview/capture.mjs");
const workflow = read(".github/workflows/photorealism-preview.yml");

test("four shared CPU levels include a deeper expert minimax search", () => {
  assert.match(types, /export type Difficulty = "easy" \| "normal" \| "hard" \| "expert"/);
  assert.match(types, /export type GameMode = "cpu" \| "local" \| "p2p"/);
  assert.match(app, /import type \{ Difficulty, GameMode, Player \} from "\.\/gameTypes"/);
  assert.deepEqual(
    [...oled.matchAll(/value: "(easy|normal|hard|expert)"/g)].map((match) => match[1]),
    ["easy", "normal", "hard", "expert"],
  );
  assert.match(app, /if \(difficulty === "easy"\) return moves\[Math\.floor\(Math\.random\(\) \* moves\.length\)\]/);
  assert.match(app, /const score = difficulty === "normal"[\s\S]*?evaluateBoard\(next, player\) \+ Math\.random\(\) \* 6/);
  assert.match(app, /difficulty === "expert" \? 4 : 3/);
});

test("one centered OLED replaces both score plaques in front of the board", () => {
  assert.equal([...app.matchAll(/<OledConsole/g)].length, 1);
  assert.doesNotMatch(app, /ScorePlaque|<Html/);
  assert.deepEqual(OLED_WIDE_POSITION, [0, -0.18, 5.9]);
  assert.match(app, /const \[diagnosticCapture\][\s\S]*?capture === "macro" \|\| capture === "disc"/);
  assert.match(app, /\{!diagnosticCapture && \(\n\s*<div className="oled-overlay">/);
  assert.match(app, /<div className="oled-overlay">[\s\S]*?<OledConsole/);
  assert.match(styles, /\.oled-overlay \{[\s\S]*?position: absolute;[\s\S]*?z-index: 15;[\s\S]*?left: 50%;[\s\S]*?transform: translateX\(-50%\)/);
  assert.match(styles, /\.oled-overlay \.oled-console \{[\s\S]*?width: 100%/);
  assert.match(styles, /\.oled-console \{[\s\S]*?width: min\(24rem, calc\(100vw - 24px\)\)/);
});

test("wide view offset reserves real pixel space without changing macro or portrait poses", () => {
  const projectedCenterY = 806.8833173614983;
  const offset = getOledViewOffsetY(projectedCenterY, 820);
  const expected = projectedCenterY - (820 - OLED_VIEWPORT_BOTTOM_MARGIN - OLED_CONSOLE_HALF_HEIGHT);
  assert.ok(Math.abs(offset - expected) < 1e-9);
  assert.ok(offset > 100 && offset < 101);
  assert.equal(getOledViewOffsetY(500, 820), 0);
  assert.equal(getOledViewOffsetY(Number.NaN, 820), 0);
  assert.equal(getOledViewOffsetY(500, 0), 0);
  assert.match(app, /perspective\.clearViewOffset\(\)/);
  assert.match(app, /if \(wide && !captureMacro && !captureDisc\)/);
  assert.match(app, /new Vector3\(\.\.\.OLED_WIDE_POSITION\)\.project\(camera\)/);
  assert.match(app, /perspective\.setViewOffset\(size\.width, size\.height, 0, offsetY, size\.width, size\.height\)/);
});

test("OLED scores, status, undo and difficulty buttons are wired to real game state", () => {
  assert.match(oled, /data-testid="oled-console"/);
  assert.match(oled, /data-current=\{current\}/);
  assert.match(oled, /data-move-number=\{moveNumber\}/);
  assert.match(oled, /data-testid="oled-undo"/);
  assert.match(oled, /data-testid=\{`oled-\$\{tone\}-score`\}/);
  assert.match(oled, /tone="light"[\s\S]*?value=\{lightScore\}/);
  assert.match(oled, /tone="dark"[\s\S]*?value=\{darkScore\}/);
  assert.match(oled, /data-value=\{value\}/);
  assert.match(oled, /aria-live="polite"/);
  assert.match(oled, /onClick=\{onUndo\}/);
  assert.match(oled, /disabled=\{mode === "p2p" \|\| !canUndo\}/);
  assert.match(oled, /aria-pressed=\{difficulty === option\.value\}/);
  assert.match(oled, /disabled=\{mode !== "cpu"\}/);
  assert.match(oled, /onClick=\{\(\) => onDifficultyChange\(option\.value\)\}/);
  assert.match(app, /canUndo=\{state\.history\.length > 0\}/);
  assert.match(app, /onUndo=\{undo\}/);
  assert.match(app, /onDifficultyChange=\{setDifficulty\}/);
  assert.match(app, /lightScore=\{scores\.light\}/);
  assert.match(app, /darkScore=\{scores\.dark\}/);
});

test("undo and difficulty leave the old UI and the active-game header dims", () => {
  const header = app.split("<header")[1].split("</header>")[0];
  assert.doesNotMatch(header, /onClick=\{undo\}|UndoIcon|difficulty/);
  assert.match(header, /gameInProgress \? " game-header-dimmed" : ""/);
  assert.match(app, /const gameInProgress = state\.moveNumber > 0 && !isGameOver && !menuOpen/);
  assert.doesNotMatch(app, /id="difficulty"|<select/);
  assert.match(styles, /\.game-header-dimmed \{[\s\S]*?opacity: 0\.42/);
  assert.match(styles, /\.game-header-dimmed:hover,\n\.game-header-dimmed:focus-within \{[\s\S]*?opacity: 1/);
});

test("browser CI checks close-up bounds, a real CPU move, header dimming and OLED undo", () => {
  assert.match(capture, /result\.closeUpOled/);
  assert.match(capture, /playing-real-move/);
  assert.match(capture, /page\.touchscreen\.tap\(moveX, moveY\)/);
  assert.match(capture, /result\.oledActiveScreenshot/);
  assert.match(capture, /undoing-through-oled/);
  assert.match(capture, /active\.headerDimmed !== true/);
  assert.match(capture, /undone\.headerDimmed !== false/);
  assert.match(capture, /result\.macroOledCount !== 0 \|\| result\.discOledCount !== 0/);
  assert.match(workflow, /OLED was clipped in close-up/);
  assert.match(workflow, /Active-game OLED or header dimming failed/);
  assert.match(workflow, /OLED undo failed/);
});

test("the studio background has charcoal stone, a light pool and reflective frame sides", () => {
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
  assert.match(styles, /\.oled-screen__scanlines/);
  assert.match(styles, /\.oled-screen__glare/);
  assert.match(styles, /\.oled-undo:focus-visible/);
});
