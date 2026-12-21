import { useEffect, useMemo } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import {
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  Quaternion,
  Vector3,
} from "three";

export const FELT_FIBER_CHUNK_COUNT = 4;
export const FELT_FIBERS_PER_CHUNK = 2304;
export const FELT_FIBER_GEOMETRY_VARIANTS = 6;

const BOARD_SIZE = 8;
const UP = new Vector3(0, 1, 0);
const FIBER_DARK = new Color("#1b4c33");
const FIBER_LIGHT = new Color("#467354");

export type FeltFiberSettings = {
  /** Multiplier for the close-up instance budget. Zero disables the layer. */
  density?: number;
  /** Distance at which the close-up layer has completely faded out. */
  distance?: number;
};

export type FeltFiberChunk = {
  mesh: InstancedMesh;
  material: MeshStandardMaterial;
  center: Vector3;
  capacity: number;
};

export type FeltFiberSystem = {
  group: Group;
  chunks: FeltFiberChunk[];
  geometries: BufferGeometry[];
  enabled: boolean;
};

function createRandom(seed: number) {
  let value = seed >>> 0;
  return () => {
    value = (value + 0x6d2b79f5) >>> 0;
    let result = value;
    result = Math.imul(result ^ (result >>> 15), result | 1);
    result ^= result + Math.imul(result ^ (result >>> 7), result | 61);
    return ((result ^ (result >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * A tiny tapered ribbon, not a tube or a transparent shell. Its local X axis
 * is one world-unit long before instancing; the shallow arch and crimp keep
 * the silhouette organic when the macro camera looks across the felt.
 */
function createFiberGeometry(variant: number) {
  const segments = 4;
  const positions: number[] = [];
  const indices: number[] = [];
  const phase = variant * 1.37;
  const frequency = 1.1 + variant * 0.23;
  for (let step = 0; step <= segments; step += 1) {
    const t = step / segments;
    const envelope = Math.sin(Math.PI * t);
    const taper = 0.12 + 0.88 * envelope;
    const curve = Math.sin(t * Math.PI * 2 * frequency + phase) * envelope * 0.1;
    const arch = envelope * (0.78 + variant * 0.07)
      + Math.sin(t * Math.PI * 4 + phase) * envelope * 0.12;
    for (const side of [-1, 1]) {
      positions.push(t - 0.5, arch, curve + side * taper * 0.018);
    }
  }
  for (let step = 0; step < segments; step += 1) {
    const a = step * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices.push(a, c, b, b, c, d);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

/** Build the complete 4x4 chunk grid without allocating per-frame objects. */
export function createFeltFiberSystem(
  boardTopY: number,
  settings: FeltFiberSettings = {},
): FeltFiberSystem {
  const density = Math.max(0, settings.density ?? 1);
  const capacity = Math.max(1, Math.round(FELT_FIBERS_PER_CHUNK * density));
  const geometries = Array.from(
    { length: FELT_FIBER_GEOMETRY_VARIANTS },
    (_, variant) => createFiberGeometry(variant),
  );
  const group = new Group();
  group.name = "felt-fiber-lod";
  const chunks: FeltFiberChunk[] = [];
  const chunkSize = BOARD_SIZE / FELT_FIBER_CHUNK_COUNT;

  for (let row = 0; row < FELT_FIBER_CHUNK_COUNT; row += 1) {
    for (let column = 0; column < FELT_FIBER_CHUNK_COUNT; column += 1) {
      const chunkIndex = row * FELT_FIBER_CHUNK_COUNT + column;
      const center = new Vector3(
        -BOARD_SIZE / 2 + (column + 0.5) * chunkSize,
        boardTopY,
        -BOARD_SIZE / 2 + (row + 0.5) * chunkSize,
      );
      const material = new MeshStandardMaterial({
        color: "#ffffff",
        roughness: 1,
        metalness: 0,
        side: DoubleSide,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      });
      const mesh = new InstancedMesh(
        geometries[chunkIndex % FELT_FIBER_GEOMETRY_VARIANTS],
        material,
        capacity,
      );
      mesh.name = `felt-fiber-chunk-${chunkIndex}`;
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      mesh.frustumCulled = true;
      mesh.renderOrder = 2;

      const random = createRandom(20261220 + chunkIndex * 97);
      const matrix = new Matrix4();
      const quaternion = new Quaternion();
      const position = new Vector3();
      const scale = new Vector3();
      const color = new Color();
      for (let index = 0; index < capacity; index += 1) {
        // Three length classes and six crimp variants break up the repetitive
        // macro pattern without adding work to the ordinary overview.
        const lengthClass = random();
        const length = lengthClass < 0.002
          ? 0.055 + random() * 0.025
          : lengthClass < 0.08
            ? 0.032 + random() * 0.02
            : 0.014 + random() * 0.024;
        const height = 0.0006 + random() * 0.0014;
        const widthFactor = 0.65 + random() * 0.65;
        position.set(
          center.x + (random() - 0.5) * chunkSize * 0.96,
          boardTopY + 0.00012 + random() * 0.00028,
          center.z + (random() - 0.5) * chunkSize * 0.96,
        );
        quaternion.setFromAxisAngle(UP, random() * Math.PI * 2);
        scale.set(length, height, length * widthFactor);
        matrix.compose(position, quaternion, scale);
        mesh.setMatrixAt(index, matrix);
        color.copy(FIBER_DARK).lerp(FIBER_LIGHT, random() * 0.86);
        mesh.setColorAt(index, color);
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      // Compute bounds for the full budget before hiding the initial count.
      mesh.count = capacity;
      mesh.computeBoundingSphere();
      mesh.count = 0;
      mesh.visible = false;
      group.add(mesh);
      chunks.push({ mesh, material, center, capacity });
    }
  }

  return { group, chunks, geometries, enabled: density > 0 };
}

/** Smooth distance LOD: no fiber draw calls in the ordinary overview. */
export function updateFeltFiberLOD(
  system: FeltFiberSystem,
  cameraPosition: Vector3,
  distance = 8,
) {
  const far = Math.max(4, distance);
  const near = far * 0.38;
  for (const chunk of system.chunks) {
    if (!system.enabled) {
      chunk.mesh.visible = false;
      chunk.mesh.count = 0;
      continue;
    }
    const chunkDistance = cameraPosition.distanceTo(chunk.center);
    const t = Math.max(0, Math.min(1, (chunkDistance - near) / (far - near)));
    const fade = 1 - t * t * (3 - 2 * t);
    const count = Math.floor(chunk.capacity * fade);
    chunk.mesh.count = count;
    chunk.mesh.visible = count > 0 && fade > 0.001;
    chunk.material.opacity = fade * 0.8;
  }
}

export function disposeFeltFiberSystem(system: FeltFiberSystem) {
  new Set(system.geometries).forEach((geometry) => geometry.dispose());
  system.chunks.forEach((chunk) => chunk.material.dispose());
}

/** React ownership is limited to the group; game and camera state stay outside. */
export function FeltFiberLOD({
  boardTopY,
  density = 1,
  distance = 8,
}: {
  boardTopY: number;
  density?: number;
  distance?: number;
}) {
  const system = useMemo(
    () => createFeltFiberSystem(boardTopY, { density }),
    [boardTopY, density],
  );
  const invalidate = useThree((state) => state.invalidate);
  useFrame(({ camera }) => updateFeltFiberLOD(system, camera.position, distance));
  useEffect(() => { invalidate(); }, [distance, invalidate, system]);
  useEffect(() => () => disposeFeltFiberSystem(system), [system]);
  return <primitive object={system.group} />;
}