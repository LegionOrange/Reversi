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
  dampMotionToRest,
  discNeedsNextFrame,
  flipLift,
  ghostHeight,
  ghostYaw,
  introductionEase,
  motionNeedsNextFrame,
  resetDemandClock,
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

test("demand motion reaches an exact rest state in bounded time", () => {
  let rotation = 0;
  const target = Math.PI;
  let frames = 0;
  while (motionNeedsNextFrame(rotation, target) && frames < 240) {
    rotation = dampMotionToRest(rotation, target, DISC_FLIP_LAMBDA, 1 / 60, false);
    frames += 1;
  }
  assert.equal(rotation, target);
  assert.equal(motionNeedsNextFrame(rotation, target), false);
  assert.ok(frames > 30 && frames < 180, `Flip should settle smoothly in bounded time, got ${frames} frames`);
  assert.equal(dampMotionToRest(0, target, DISC_FLIP_LAMBDA, 1 / 60, true), target);
});

test("disc frame requests cover introduction, directed delay, rotation and rest", () => {
  assert.equal(discNeedsNextFrame(true, 0, null, 0, 0, false), true);
  assert.equal(discNeedsNextFrame(false, 1, 1.2, 0, Math.PI, false), true);
  assert.equal(discNeedsNextFrame(false, 1.3, 1.2, 0.2, Math.PI, false), true);
  assert.equal(discNeedsNextFrame(false, 2, 1.2, Math.PI, Math.PI, false), false);
  assert.equal(discNeedsNextFrame(true, 0, null, 0, Math.PI, true), false);
});

test("demand clock discards idle time and ignores invalid timestamps", () => {
  const clock = { oldTime: 10 };
  resetDemandClock(clock, 1000);
  assert.equal(clock.oldTime, 1000);
  resetDemandClock(clock, Number.NaN);
  assert.equal(clock.oldTime, 1000);
});
