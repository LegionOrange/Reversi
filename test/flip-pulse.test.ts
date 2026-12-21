import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  FLIP_PULSE_CELL_DELAY_SECONDS,
  FLIP_PULSE_ORIGIN_DELAY_SECONDS,
  flipProgress,
  flipPulseDelay,
  flipWaveAxis,
  flipWaveDistance,
} from "../src/visuals/motion.ts";

const app = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");
const disc = app.slice(app.indexOf("const Disc ="), app.indexOf("function TurnToken"));
const motion = readFileSync(new URL("../src/visuals/motion.ts", import.meta.url), "utf8");
const close = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-12, `${actual} != ${expected}`);
const closeAxis = (actual: [number, number, number], expected: [number, number, number]) => {
  actual.forEach((value, index) => close(value, expected[index]));
  close(Math.hypot(...actual), 1);
};

test("the flip wave follows Chebyshev distance along the move line", () => {
  assert.equal(FLIP_PULSE_ORIGIN_DELAY_SECONDS, 0.12);
  assert.equal(FLIP_PULSE_CELL_DELAY_SECONDS, 0.075);

  const orthogonal = flipPulseDelay(28, 20, false);
  const diagonal = flipPulseDelay(27, 20, false);
  const twoCellsAway = flipPulseDelay(36, 20, false);
  const twoDiagonalCellsAway = flipPulseDelay(2, 20, false);

  close(orthogonal, 0.12 + 0.075);
  close(diagonal, 0.12 + 0.075);
  close(twoCellsAway, 0.12 + 2 * 0.075);
  close(twoDiagonalCellsAway, 0.12 + 2 * 0.075);
  assert.equal(flipWaveDistance(27, 20), 1, "One diagonal step arrives with one orthogonal step");
  assert.equal(flipWaveDistance(2, 20), 2, "Two diagonal steps form the same directed wavefront");
  assert.doesNotMatch(motion, /Math\.hypot\(rowDistance, columnDistance\)/);
});

test("each disc rotates around the directed axis without snapping between moves", () => {
  closeAxis(flipWaveAxis(21, 20), [0, 0, -1]);
  closeAxis(flipWaveAxis(19, 20), [0, 0, 1]);
  closeAxis(flipWaveAxis(28, 20), [1, 0, 0]);
  closeAxis(flipWaveAxis(12, 20), [-1, 0, 0]);
  closeAxis(flipWaveAxis(27, 20), [Math.SQRT1_2, 0, Math.SQRT1_2]);
  closeAxis(flipWaveAxis(20, 20), [1, 0, 0]);
  closeAxis(flipWaveAxis(20, null), [1, 0, 0]);

  assert.match(app, /flipFrom\.current\.copy\(object\.quaternion\)/);
  assert.match(app, /flipAxis\.current\.set\(\.\.\.flipWaveAxis\(index, lastMove\)\)/);
  assert.match(app, /flipDelta\.current\.setFromAxisAngle\(flipAxis\.current, Math\.PI\)/);
  assert.match(app, /flipTo\.current\.premultiply\(flipDelta\.current\)/);
  assert.match(app, /rotation\.current = 0;\n\s*target\.current = Math\.PI/);
  assert.match(app, /object\.quaternion\.copy\(flipFrom\.current\)\.slerp\(flipTo\.current, progress\)/);
  assert.doesNotMatch(disc, /object\.quaternion\.setFromAxisAngle\(flipAxis\.current, rotation\.current\)/);
  assert.doesNotMatch(disc, /target\.current \+= Math\.PI/);
});

test("relative flip progress is stable at rest, during a wave and at completion", () => {
  assert.equal(flipProgress(0, 0), 1);
  assert.equal(flipProgress(0, Math.PI), 0);
  assert.equal(flipProgress(Math.PI / 2, Math.PI), 0.5);
  assert.equal(flipProgress(Math.PI, Math.PI), 1);
  assert.equal(flipProgress(Math.PI * 2, Math.PI), 1);
  assert.equal(flipProgress(-1, Math.PI), 0);
  assert.match(app, /const progress = flipProgress\(rotation\.current, target\.current\)/);
});

test("flip pulse delay is removed for reduced motion and non-move updates", () => {
  assert.equal(flipPulseDelay(28, null, false), 0);
  assert.equal(flipPulseDelay(28, 20, true), 0);
  assert.equal(flipPulseDelay(63, 0, true), 0);
});

test("discs wait for their directed start time without rotation or lift", () => {
  assert.match(app, /const isNewMove = moveNumber > previousMoveNumber\.current/);
  assert.match(app, /flipPulseDelay\(index, isNewMove \? lastMove : null, reducedMotion\)/);
  assert.match(app, /const flipStarted = reducedMotion \|\| flipStart\.current === null \|\| state\.clock\.elapsedTime >= flipStart\.current/);
  assert.match(app, /if \(flipStarted\) \{\n\s*rotation\.current = dampMotion/);
  assert.match(app, /const lift = flipStarted \? flipLift\(rotation\.current, target\.current, reducedMotion, 0\.38\) : 0/);
});

test("last move and move number are wired through the scene to every disc", () => {
  assert.match(app, /lastMove=\{state\.lastMove\}/);
  assert.match(app, /moveNumber=\{state\.moveNumber\}/);
  assert.match(app, /<Disc\n\s*key=\{index\}\n\s*index=\{index\}\n\s*color=\{cell\}\n\s*resources=\{resources\}\n\s*lastMove=\{lastMove\}\n\s*moveNumber=\{moveNumber\}/);
});
