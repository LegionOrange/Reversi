import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  OLED_CONSOLE_HALF_HEIGHT,
  OLED_PORTRAIT_POSITION,
  OLED_VIEWPORT_BOTTOM_MARGIN,
  OLED_WIDE_POSITION,
  getOledViewOffsetY,
} from "../src/visuals/oledLayout.ts";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const app = read("src/App.tsx");
const oled = read("src/OledConsole.tsx");
const styles = read("src/styles.css");
const types = read("src/gameTypes.ts");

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
  assert.doesNotMatch(app, /ScorePlaque/);
  assert.match(app, /<Html\n\s+position=\{wide \? OLED_WIDE_POSITION : OLED_PORTRAIT_POSITION\}/);
  assert.deepEqual(OLED_WIDE_POSITION, [0, -0.18, 5.9]);
  assert.deepEqual(OLED_PORTRAIT_POSITION, [0, -0.18, 7.2]);
  assert.match(app, /<Html[\s\S]*?center\n\s+wrapperClass="oled-html"/);
  assert.match(app, /zIndexRange=\{\[15, 0\]\}/);
  assert.match(styles, /\.oled-html \{[\s\S]*?pointer-events: auto/);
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
