import test from "node:test";
import assert from "node:assert/strict";
import {
  FrameTimeSampler,
  PERFORMANCE_SAMPLE_CAPACITY,
} from "../src/visuals/performance.ts";

test("frame-time sampler handles empty and invalid input", () => {
  const sampler = new FrameTimeSampler();
  assert.deepEqual(sampler.snapshot(), {
    medianMs: null,
    p95Ms: null,
    sampleCount: 0,
    totalFrames: 0,
  });
  for (const value of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) sampler.add(value);
  assert.equal(sampler.snapshot().sampleCount, 0);
  assert.equal(sampler.snapshot().totalFrames, 0);
});

test("median and nearest-rank p95 are calculated from actual samples", () => {
  const even = new FrameTimeSampler();
  for (const value of [40, 10, 30, 20]) even.add(value);
  assert.deepEqual(even.snapshot(), {
    medianMs: 25,
    p95Ms: 40,
    sampleCount: 4,
    totalFrames: 4,
  });

  const odd = new FrameTimeSampler();
  for (const value of [30, 10, 20]) odd.add(value);
  assert.equal(odd.snapshot().medianMs, 20);
  assert.equal(odd.snapshot().p95Ms, 30);
});

test("rolling storage keeps the latest bounded window and the total frame count", () => {
  const sampler = new FrameTimeSampler();
  const total = PERFORMANCE_SAMPLE_CAPACITY + 10;
  for (let value = 1; value <= total; value += 1) sampler.add(value);
  const snapshot = sampler.snapshot();
  const expected = Array.from(
    { length: PERFORMANCE_SAMPLE_CAPACITY },
    (_, index) => index + 11,
  ).sort((a, b) => a - b);
  const middle = expected.length / 2;

  assert.equal(snapshot.sampleCount, PERFORMANCE_SAMPLE_CAPACITY);
  assert.equal(snapshot.totalFrames, total);
  assert.equal(snapshot.medianMs, (expected[middle - 1] + expected[middle]) / 2);
  assert.equal(snapshot.p95Ms, expected[Math.ceil(expected.length * 0.95) - 1]);
});
