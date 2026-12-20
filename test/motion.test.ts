import test from "node:test";
import assert from "node:assert/strict";
import {
  CAMERA_DAMPING_FACTOR,
  DISC_FLIP_LAMBDA,
  GHOST_BOB_FREQUENCY,
  GHOST_YAW_SPEED,
  INTRODUCTION_DURATION_SECONDS,
  MARKER_MOTION_LAMBDA,
  TURN_TOKEN_FLIP_LAMBDA,
  dampMotion,
  flipLift,
  ghostHeight,
  ghostYaw,
  introductionEase,
} from "../src/visuals/motion.ts";

const originalDamp = (current: number, target: number, lambda: number, delta: number) => {
  const blend = 1 - Math.exp(-lambda * delta);
  return current + (target - current) * blend;
};

const originalLift = (rotation: number, target: number, height: number) => {
  const remaining = Math.abs(target - rotation);
  const progress = Math.min(1, Math.max(0, 1 - remaining / Math.PI));
  return Math.sin(progress * Math.PI) * height;
};

test("full-motion damping and flip lift preserve the mathematical frame sequence", () => {
  let originalRotation = 0;
  let originalTarget = 0;
  let rotation = 0;
  let target = 0;

  for (let frame = 0; frame < 120; frame += 1) {
    if (frame === 5 || frame === 70) {
      originalTarget += Math.PI;
      target += Math.PI;
    }
    const delta = 1 / 60;
    originalRotation = originalDamp(originalRotation, originalTarget, DISC_FLIP_LAMBDA, delta);
    rotation = dampMotion(rotation, target, DISC_FLIP_LAMBDA, delta, false);
    assert.ok(Math.abs(rotation - originalRotation) < 1e-12, `Rotation matches at frame ${frame}`);
    assert.ok(
      Math.abs(flipLift(rotation, target, false, 0.38) - originalLift(originalRotation, originalTarget, 0.38)) < 1e-12,
      `Lift matches at frame ${frame}`,
    );
  }
});

test("reduced motion reaches functional end states without introductory or continuous movement", () => {
  assert.equal(dampMotion(0.2, Math.PI, 9, 1 / 60, true), Math.PI);
  assert.equal(introductionEase(0, true), 1);
  assert.equal(flipLift(0, Math.PI, true, 0.38), 0);
  assert.equal(ghostHeight(1, true), ghostHeight(9, true));
  assert.equal(ghostYaw(1, true), ghostYaw(9, true));
  assert.equal(ghostHeight(1, true), 0.43);
  assert.equal(ghostYaw(1, true), 0);
});

test("full-motion introduction and ghost use the slower timing", () => {
  assert.equal(INTRODUCTION_DURATION_SECONDS, 0.56);
  assert.equal(introductionEase(0, false), 0);
  assert.equal(introductionEase(INTRODUCTION_DURATION_SECONDS, false), 1);
  assert.equal(introductionEase(2, false), 1);
  assert.notEqual(ghostHeight(0, false), ghostHeight(0.5, false));
  assert.notEqual(ghostYaw(0, false), ghostYaw(0.5, false));
});

test("gameplay animation defaults are modestly slower than the previous version", () => {
  assert.ok(DISC_FLIP_LAMBDA < 9);
  assert.ok(TURN_TOKEN_FLIP_LAMBDA < 8);
  assert.ok(MARKER_MOTION_LAMBDA < 12);
  assert.ok(CAMERA_DAMPING_FACTOR < 0.08);
  assert.ok(GHOST_BOB_FREQUENCY < 3);
  assert.ok(GHOST_YAW_SPEED < 0.35);
  assert.ok(INTRODUCTION_DURATION_SECONDS > 0.42);

  const delta = 1 / 60;
  const previous = dampMotion(0, Math.PI, 9, delta, false);
  const current = dampMotion(0, Math.PI, DISC_FLIP_LAMBDA, delta, false);
  assert.ok(current < previous, "A flip covers less angular distance in the first frame");
});
