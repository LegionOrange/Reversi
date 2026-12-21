import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import test from "node:test";
import { createContext, runInContext } from "node:vm";

class Vector3 {
  x: number;
  y: number;
  z: number;
  constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
  set(x: number, y: number, z: number) { this.x = x; this.y = y; this.z = z; return this; }
  distanceTo(other: Vector3) { return Math.hypot(this.x - other.x, this.y - other.y, this.z - other.z); }
}
class Quaternion {
  angle = 0;
  setFromAxisAngle(_axis: Vector3, angle: number) { this.angle = angle; return this; }
}
class Matrix4 {
  position?: Vector3;
  quaternion?: Quaternion;
  scale?: Vector3;
  compose(position: Vector3, quaternion: Quaternion, scale: Vector3) {
    this.position = { ...position } as Vector3;
    this.quaternion = { ...quaternion } as Quaternion;
    this.scale = { ...scale } as Vector3;
    return this;
  }
}
class Color {
  value: unknown;
  constructor(value: unknown) { this.value = value; }
  copy(other: Color) { this.value = other.value; return this; }
  lerp(other: Color, t: number) { this.value = { from: this.value, to: other.value, t }; return this; }
}
class Float32BufferAttribute {
  array: number[];
  itemSize: number;
  count: number;
  constructor(array: number[], itemSize: number) {
    this.array = array;
    this.itemSize = itemSize;
    this.count = array.length / itemSize;
  }
}
class BufferGeometry {
  attributes: Record<string, Float32BufferAttribute> = {};
  index: number[] = [];
  disposed = false;
  normalsComputed = false;
  boundingSphereComputed = false;
  setAttribute(name: string, attribute: Float32BufferAttribute) { this.attributes[name] = attribute; return this; }
  setIndex(index: number[]) { this.index = index; return this; }
  computeVertexNormals() { this.normalsComputed = true; }
  computeBoundingSphere() { this.boundingSphereComputed = true; }
  dispose() { this.disposed = true; }
}
class MeshStandardMaterial {
  disposed = false;
  constructor(parameters: Record<string, unknown>) { Object.assign(this, parameters); }
  dispose() { this.disposed = true; }
}
class Group {
  name = "";
  children: InstancedMesh[] = [];
  add(...objects: InstancedMesh[]) { this.children.push(...objects); }
}
class InstancedMesh {
  geometry: BufferGeometry;
  material: MeshStandardMaterial;
  count: number;
  matrices: Matrix4[] = [];
  colors: Color[] = [];
  instanceMatrix = { needsUpdate: false };
  instanceColor: { needsUpdate: boolean } | null = null;
  visible = true;
  castShadow = false;
  receiveShadow = false;
  frustumCulled = false;
  renderOrder = 0;
  name = "";
  boundingSphereComputed = false;
  constructor(geometry: BufferGeometry, material: MeshStandardMaterial, capacity: number) {
    this.geometry = geometry;
    this.material = material;
    this.count = capacity;
  }
  setMatrixAt(index: number, matrix: Matrix4) {
    // Real InstancedMesh copies into its instance buffer instead of retaining
    // the reusable matrix object passed by the caller.
    this.matrices[index] = {
      ...matrix,
      position: { ...matrix.position! },
      quaternion: { ...matrix.quaternion! },
      scale: { ...matrix.scale! },
    } as Matrix4;
  }
  setColorAt(index: number, color: Color) {
    this.colors[index] = { ...color } as Color;
    this.instanceColor ||= { needsUpdate: false };
  }
  computeBoundingSphere() { this.boundingSphereComputed = true; }
}

const source = readFileSync(new URL("../src/visuals/FeltLODSystem.tsx", import.meta.url), "utf8")
  .split("/** React ownership")[0]
  .replace(/^import[\s\S]*?from\s*["'][^"']+["'];\s*/gm, "")
  .replaceAll("export ", "");
const sandbox = {
  Vector3,
  Quaternion,
  Matrix4,
  Color,
  Float32BufferAttribute,
  BufferGeometry,
  MeshStandardMaterial,
  Group,
  InstancedMesh,
  DoubleSide: "double",
};
createContext(sandbox);
runInContext(`${stripTypeScriptTypes(source, { mode: "transform" })}\nthis.api = {
  FELT_FIBER_CHUNK_COUNT, FELT_FIBERS_PER_CHUNK, FELT_FIBER_GEOMETRY_VARIANTS,
  createFeltFiberSystem, updateFeltFiberLOD, disposeFeltFiberSystem,
};`, sandbox);
const api = (sandbox as unknown as { api: any }).api;

test("fiber LOD has a bounded deterministic 4x4 instance budget", () => {
  const system = api.createFeltFiberSystem(0.06, { density: 1 });
  assert.equal(api.FELT_FIBER_CHUNK_COUNT, 4);
  assert.equal(api.FELT_FIBERS_PER_CHUNK, 2304);
  assert.equal(api.FELT_FIBER_GEOMETRY_VARIANTS, 6);
  assert.equal(system.chunks.length, 16);
  assert.equal(system.group.children.length, 16);
  assert.equal(system.geometries.length, 6);
  assert.equal(system.chunks.reduce((sum: number, chunk: any) => sum + chunk.capacity, 0), 36864);
  for (const chunk of system.chunks) {
    assert.equal(chunk.capacity, 2304);
    assert.equal(chunk.mesh.matrices.length, 2304);
    assert.equal(chunk.mesh.colors.length, 2304);
    assert.equal(chunk.mesh.count, 0);
    assert.equal(chunk.mesh.visible, false);
    assert.equal(chunk.mesh.frustumCulled, true);
    assert.equal(chunk.mesh.boundingSphereComputed, true);
    assert.equal(chunk.mesh.geometry.index.length, 24, "Four segments make eight triangles per ribbon");
  }
  const lengths = system.chunks[0].mesh.matrices.map((matrix: Matrix4) => matrix.scale?.x || 0);
  assert(Math.min(...lengths) < 0.02 && Math.max(...lengths) > 0.055, "Short and long fibers enrich the macro layer");
  assert(lengths.some((length: number) => length >= 0.032 && length <= 0.052), "Medium fibers add length variation");
  const repeated = api.createFeltFiberSystem(0.06, { density: 1 });
  assert.deepEqual(system.chunks[0].mesh.matrices[0], repeated.chunks[0].mesh.matrices[0], "Fiber placement is deterministic");
  api.disposeFeltFiberSystem(system);
  api.disposeFeltFiberSystem(repeated);
});

test("fiber LOD is absent at overview and fades in only near the camera", () => {
  const system = api.createFeltFiberSystem(0.06, { density: 1 });
  api.updateFeltFiberLOD(system, new Vector3(0, 20, 20), 8);
  assert(system.chunks.every((chunk: any) => !chunk.mesh.visible && chunk.mesh.count === 0 && chunk.material.opacity === 0), "Overview has no fiber draw calls");
  api.updateFeltFiberLOD(system, new Vector3(0, 0.72, 1.1), 8);
  const visible = system.chunks.filter((chunk: any) => chunk.mesh.visible);
  assert(visible.length > 0, "Macro view activates the fiber layer");
  assert(visible.every((chunk: any) => chunk.mesh.count > 0 && chunk.material.opacity > 0), "Active chunks have visible instances and fade opacity");
  assert(system.chunks.some((chunk: any) => chunk.mesh.count === chunk.capacity), "The nearest chunk reaches full density");
  assert(system.chunks.some((chunk: any) => chunk.mesh.count < chunk.capacity), "More distant chunks fade their instance count");
  assert(system.chunks.every((chunk: any) => chunk.mesh.frustumCulled), "Three.js frustum culling skips off-screen chunks");
  const disabled = api.createFeltFiberSystem(0.06, { density: 0 });
  api.updateFeltFiberLOD(disabled, new Vector3(0, 0.72, 1.1), 8);
  assert(disabled.chunks.every((chunk: any) => !chunk.mesh.visible && chunk.mesh.count === 0), "Zero density disables the layer");
  api.disposeFeltFiberSystem(system);
  api.disposeFeltFiberSystem(disabled);
});

test("fiber resources are disposed with their shared owners", () => {
  const system = api.createFeltFiberSystem(0.06, { density: 0.5 });
  api.disposeFeltFiberSystem(system);
  assert(system.geometries.every((geometry: BufferGeometry) => geometry.disposed), "Shared fiber geometries are disposed");
  assert(system.chunks.every((chunk: any) => chunk.material.disposed), "Chunk materials are disposed");
});