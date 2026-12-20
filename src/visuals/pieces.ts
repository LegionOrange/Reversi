import {
  LatheGeometry,
  LOD,
  Mesh,
  MeshPhysicalMaterial,
  Vector2,
} from "three";
import type { BufferAttribute } from "three";
import type { PlasticTexture } from "./plastic";

export const DISC_HALF_HEIGHT = 0.046;
export const DISC_RADIUS = 0.382;
export const DISC_VARIANT_COUNT = 4;
export const DISC_LOD_DISTANCES = [0, 26, 46] as const;
export const MARKER_LOD_DISTANCES = [0, 22, 40] as const;
export const LOD_KEYS = ["high", "medium", "low"] as const;

export type LodGeometries = {
  high: LatheGeometry;
  medium: LatheGeometry;
  low: LatheGeometry;
};

export type DiscResources = {
  /** Four shared micro-warped molds; individual discs never recreate geometry. */
  geometries: LodGeometries[];
  /** Light edge plus the two reversible faces. */
  materials: MeshPhysicalMaterial[];
  /** The same faces with a dark edge, switched at the flip midpoint. */
  darkMaterials: MeshPhysicalMaterial[];
};

export type MarkerResources = {
  geometries: LodGeometries;
  material: MeshPhysicalMaterial;
  activeMaterial?: MeshPhysicalMaterial;
};

export type DiscMaterialSettings = {
  roughness?: number;
  clearcoat?: number;
  envMapIntensity?: number;
};

export function createDiscMaterials(
  textures: { discLight: PlasticTexture; discDark: PlasticTexture },
  settings: DiscMaterialSettings = {},
): Pick<DiscResources, "materials" | "darkMaterials"> {
  const roughness = settings.roughness ?? 0.3;
  const clearcoat = settings.clearcoat ?? 0.5;
  const environment = settings.envMapIntensity ?? 1;
  const material = (texture: PlasticTexture, edge: boolean, dark: boolean) => new MeshPhysicalMaterial({
    map: texture,
    bumpMap: texture.userData.bumpMap,
    roughnessMap: texture.userData.roughnessMap,
    clearcoatRoughnessMap: texture.userData.roughnessMap,
    bumpScale: edge ? 0.0016 : 0.0022,
    color: "#ffffff",
    roughness: edge ? Math.min(1, roughness + 0.02) : roughness,
    metalness: 0,
    clearcoat: edge ? clearcoat * 0.85 : clearcoat,
    clearcoatRoughness: 0.24,
    envMapIntensity: environment * (dark ? 1.15 : 1) * (edge ? 0.9 : 1),
    ior: 1.46,
    specularIntensity: 0.5,
    emissive: !edge && !dark ? "#2b251d" : "#000000",
    emissiveIntensity: !edge && !dark ? 0.025 : 0,
  });
  const edgeLight = material(textures.discLight, true, false);
  const edgeDark = material(textures.discDark, true, true);
  const light = material(textures.discLight, false, false);
  const dark = material(textures.discDark, false, true);
  return {
    materials: [edgeLight, light, dark],
    darkMaterials: [edgeDark, light, dark],
  };
}

/** A closed, reversible molding with a recessed face groove and rounded rim. */
export function createDiscProfile() {
  const half: [number, number][] = [
    [0, 0.0405],
    [0.2, 0.0405],
    [0.265, 0.0408],
    [0.288, 0.0418],
    [0.3, 0.0412],
    [0.307, 0.0398],
    [0.317, 0.0394],
    [0.326, 0.041],
    [0.339, 0.0438],
    [0.352, DISC_HALF_HEIGHT],
    [0.365, 0.04],
    [0.375, 0.03],
    [0.38, 0.018],
    [0.381, 0.006],
    [0.381, 0.0015],
  ];
  const bottom = half.map(([x, y]) => new Vector2(x, -y));
  const top = [...half].reverse().map(([x, y]) => new Vector2(x, y));
  // The slightly raised equator is the microscopic mold parting line.
  const points = [...bottom, new Vector2(DISC_RADIUS, 0), ...top];
  const materialIndices = points.slice(0, -1).map((point, index) => {
    const next = points[index + 1];
    const radius = (point.x + next.x) * 0.5;
    const y = (point.y + next.y) * 0.5;
    if (radius > 0.358 || Math.abs(y) < 0.004) return 0;
    return y < 0 ? 2 : 1;
  });
  return { points, materialIndices };
}

function applyArcLengthUVs(geometry: LatheGeometry, points: Vector2[], segments: number) {
  const uv = geometry.getAttribute("uv") as BufferAttribute | undefined;
  if (!uv) return;
  const distances = [0];
  for (let index = 1; index < points.length; index += 1) {
    distances.push(distances[index - 1] + Math.hypot(
      points[index].x - points[index - 1].x,
      points[index].y - points[index - 1].y,
    ));
  }
  const total = distances[distances.length - 1];
  if (total <= 0) return;
  for (let radial = 0; radial <= segments; radial += 1) {
    for (let point = 0; point < points.length; point += 1) {
      uv.setXY(radial * points.length + point, radial / segments, distances[point] / total);
    }
  }
  uv.needsUpdate = true;
}

/** Average the duplicated lathe seam and center normals after micro-warping. */
function smoothLatheNormals(geometry: LatheGeometry, points: Vector2[], segments: number) {
  const normals = geometry.getAttribute("normal") as BufferAttribute | undefined;
  if (!normals) return;
  const averagePair = (first: number, second: number) => {
    const x = normals.getX(first) + normals.getX(second);
    const y = normals.getY(first) + normals.getY(second);
    const z = normals.getZ(first) + normals.getZ(second);
    const length = Math.hypot(x, y, z) || 1;
    normals.setXYZ(first, x / length, y / length, z / length);
    normals.setXYZ(second, x / length, y / length, z / length);
  };
  for (let point = 0; point < points.length; point += 1) {
    if (points[point].x > 1e-7) {
      averagePair(point, segments * points.length + point);
      continue;
    }
    // All radial vertices at the axis represent the same molded point.
    let x = 0;
    let y = 0;
    let z = 0;
    for (let radial = 0; radial <= segments; radial += 1) {
      const index = radial * points.length + point;
      x += normals.getX(index);
      y += normals.getY(index);
      z += normals.getZ(index);
    }
    const length = Math.hypot(x, y, z) || 1;
    for (let radial = 0; radial <= segments; radial += 1) {
      normals.setXYZ(radial * points.length + point, x / length, y / length, z / length);
    }
  }
  normals.needsUpdate = true;
}

export function createDiscGeometry(segments: number, variant = 0) {
  const { points, materialIndices } = createDiscProfile();
  const geometry = new LatheGeometry(points, segments);
  // Lathe's default V is point-index based. Arc length gives the broad face
  // enough texels for orange peel, handling marks and circular hairlines.
  applyArcLengthUVs(geometry, points, segments);
  const source = geometry.getIndex();
  if (!source) throw new Error("Lathe-geometrin saknar index.");
  const reordered: number[] = [];
  const groups: { start: number; count: number; materialIndex: number }[] = [];

  for (const materialIndex of [2, 0, 1]) {
    const start = reordered.length;
    for (let segment = 0; segment < materialIndices.length; segment += 1) {
      if (materialIndices[segment] !== materialIndex) continue;
      for (let radial = 0; radial < segments; radial += 1) {
        const sourceStart = (radial * materialIndices.length + segment) * 6;
        for (let offset = 0; offset < 6; offset += 1) {
          reordered.push(source.getX(sourceStart + offset));
        }
      }
    }
    groups.push({ start, count: reordered.length - start, materialIndex });
  }

  geometry.setIndex(reordered);
  geometry.clearGroups();
  groups.forEach((group) => geometry.addGroup(group.start, group.count, group.materialIndex));

  // Deterministic sub-0.05 mm molding warp. It is a function of position, so
  // the UV seam stays closed. Four shared variants avoid per-disc allocations.
  const positions = geometry.getAttribute("position") as BufferAttribute;
  const phase = variant * 1.618033;
  for (let index = 0; index < positions.count; index += 1) {
    const x = positions.getX(index);
    const y = positions.getY(index);
    const z = positions.getZ(index);
    const radius = Math.hypot(x, z);
    if (radius < 1e-7) continue;
    const angle = Math.atan2(z, x);
    const envelope = Math.min(1, radius / DISC_RADIUS);
    const radial = 1 + envelope * (
      Math.sin(angle * 2 + phase) * 0.0012
      + Math.sin(angle * 5 - phase) * 0.0005
    );
    const warp = envelope * (
      Math.sin(angle * 3 + phase) + 0.45 * Math.sin(angle * 7 - phase * 1.3)
    ) * 0.00055 * (0.3 + 0.7 * Math.abs(y) / DISC_HALF_HEIGHT);
    positions.setXYZ(index, x * radial, y + warp, z * radial);
  }
  positions.needsUpdate = true;
  geometry.computeVertexNormals();
  smoothLatheNormals(geometry, points, segments);
  geometry.computeBoundingSphere();
  geometry.userData.variant = variant;
  geometry.userData.profilePoints = points.length;
  return geometry;
}

export function createDiscGeometryVariants(): LodGeometries[] {
  return Array.from({ length: DISC_VARIANT_COUNT }, (_, variant) => ({
    high: createDiscGeometry(96, variant),
    medium: createDiscGeometry(48, variant),
    low: createDiscGeometry(24, variant),
  }));
}

export function createMarkerGeometry(radius: number, height: number, segments: number) {
  const profile = [
    new Vector2(0, -height / 2),
    new Vector2(radius * 0.72, -height / 2),
    new Vector2(radius * 0.92, -height * 0.38),
    new Vector2(radius, -height * 0.12),
    new Vector2(radius, height * 0.18),
    new Vector2(radius * 0.92, height * 0.38),
    new Vector2(radius * 0.68, height / 2),
    new Vector2(0, height / 2),
  ];
  const geometry = new LatheGeometry(profile, segments);
  geometry.computeBoundingSphere();
  return geometry;
}

export function createMarkerGeometries(radius: number, height: number): LodGeometries {
  return {
    high: createMarkerGeometry(radius, height, 32),
    medium: createMarkerGeometry(radius, height, 16),
    low: createMarkerGeometry(radius, height, 8),
  };
}

export function createLatheLod(
  geometries: LodGeometries,
  material: MeshPhysicalMaterial | MeshPhysicalMaterial[],
  distances: readonly number[],
) {
  const lod = new LOD();
  lod.autoUpdate = true;
  LOD_KEYS.forEach((key, index) => {
    const mesh = new Mesh(geometries[key], material);
    mesh.name = key;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    lod.addLevel(mesh, distances[index]);
  });
  // Shared geometries and materials are disposed by GameScene, not by LOD.
  return lod;
}

export function updateDiscMaterials(lod: LOD, resources: DiscResources, rotation: number) {
  const materials = Math.cos(rotation) >= 0 ? resources.materials : resources.darkMaterials;
  lod.levels.forEach((level) => {
    const mesh = level.object as Mesh;
    if (mesh.material !== materials) mesh.material = materials;
  });
}

/** Stable per-cell yaw keeps wear from aligning without random remount pops. */
export function discYaw(index: number) {
  const value = Math.sin(index * 12.9898 + 78.233) * 43758.5453;
  return (value - Math.floor(value)) * Math.PI * 2;
}

export function discVariant(index: number) {
  return index % DISC_VARIANT_COUNT;
}
