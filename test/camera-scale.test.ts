import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { createContext, runInContext } from "node:vm";

class Vector3 {
  x: number;
  y: number;
  z: number;
  constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
  sub(other: Vector3) { this.x -= other.x; this.y -= other.y; this.z -= other.z; return this; }
  add(other: Vector3) { this.x += other.x; this.y += other.y; this.z += other.z; return this; }
  multiplyScalar(value: number) { this.x *= value; this.y *= value; this.z *= value; return this; }
}

const app = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");
const functionSource = `function getCameraPose${app.split("function getCameraPose")[1].split("function FreeCamera")[0]}`;
const sandbox = { Vector3 };
createContext(sandbox);
runInContext(
  `${stripTypeScriptTypes(functionSource, { mode: "transform" })}\nthis.getCameraPose = getCameraPose;`,
  sandbox,
);
const getCameraPose = (sandbox as unknown as { getCameraPose: (aspect: number, scale?: number) => any }).getCameraPose;
const close = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} != ${expected}`);
const distance = (pose: any) => Math.hypot(
  pose.position.x - pose.target.x,
  pose.position.y - pose.target.y,
  pose.position.z - pose.target.z,
);

test("small portrait cameras stay close and wide framing includes the table console", () => {
  const portrait = getCameraPose(0.5);
  close(portrait.position.y, 25.0896);
  close(portrait.position.z, 15.4504);
  close(portrait.target.y, -0.1);
  close(portrait.target.z, 0.85);
  close(portrait.fov, 38);

  const square = getCameraPose(1);
  close(square.position.y, 15.5);
  close(square.position.z, 9.5);

  const wide = getCameraPose(1.6);
  close(wide.position.y, 11.5);
  close(wide.position.z, 10.5);
  close(wide.target.z, 2.55);
  close(wide.fov, 40);
});

test("camera distance experiment scales around the target without changing FOV", () => {
  for (const aspect of [0.5, 0.75, 1, 1.6]) {
    const original = getCameraPose(aspect);
    const scaled = getCameraPose(aspect, 0.9);
    close(scaled.target.x, original.target.x);
    close(scaled.target.y, original.target.y);
    close(scaled.target.z, original.target.z);
    close(scaled.fov, original.fov);
    close(scaled.position.x, original.target.x + (original.position.x - original.target.x) * 0.9);
    close(scaled.position.y, original.target.y + (original.position.y - original.target.y) * 0.9);
    close(scaled.position.z, original.target.z + (original.position.z - original.target.z) * 0.9);
    close(distance(scaled), distance(original) * 0.9);
  }
});
