import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  FLIP_PULSE_CELL_DELAY_SECONDS,
  FLIP_PULSE_ORIGIN_DELAY_SECONDS,
  flipPulseDelay,
} from "../src/visuals/motion.ts";

const app = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");
const close = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-12, `${actual} != ${expected}`);

test("flip pulse radiates with Euclidean distance from the placed disc", () => {
  assert.equal(FLIP_PULSE_ORIGIN_DELAY_SECONDS, 0.12);
  assert.equal(FLIP_PULSE_CELL_DELAY_SECONDS, 0.075);

  const orthogonal = flipPulseDelay(28, 20, false);
  const diagonal = flipPulseDelay(27, 20, false);
  const twoCellsAway = flipPulseDelay(36, 20, false);

  close(orthogonal, 0.12 + 0.075);
  close(diagonal, 0.12 + Math.SQRT2 * 0.075);
  close(twoCellsAway, 0.12 + 2 * 0.075);
  assert.ok(orthogonal < diagonal && diagonal < twoCellsAway, "The wave must reach nearer discs first");
});

test("flip pulse delay is removed for reduced motion and non-move updates", () => {
  assert.equal(flipPulseDelay(28, null, false), 0);
  assert.equal(flipPulseDelay(28, 20, true), 0);
  assert.equal(flipPulseDelay(63, 0, true), 0);
});

test("discs wait for their radial start time without rotation or lift", () => {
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
