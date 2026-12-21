import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { createContext, runInContext } from "node:vm";

class Vector2 { constructor(x, y) { this.x = x; this.y = y; } }
class Vector3 {
  constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
  set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
  distanceTo(other) { return Math.hypot(this.x - other.x, this.y - other.y, this.z - other.z); }
}
class Matrix4 {
  constructor() { this.elements = [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]; }
  makeRotationX(angle) {
    const c = Math.cos(angle), s = Math.sin(angle);
    this.elements = [1,0,0,0, 0,c,s,0, 0,-s,c,0, 0,0,0,1];
    return this;
  }
  scale(vector) {
    const e = this.elements;
    for (let i = 0; i < 4; i += 1) {
      e[i] *= vector.x;
      e[4 + i] *= vector.y;
      e[8 + i] *= vector.z;
    }
    return this;
  }
  setPosition(x, y, z) { this.elements[12] = x; this.elements[13] = y; this.elements[14] = z; return this; }
  clone() { const result = new Matrix4(); result.elements = [...this.elements]; return result; }
}
class Object3D {
  constructor() { this.position = new Vector3(); this.children = []; this.visible = true; this.name = ""; }
  add(...objects) { this.children.push(...objects); }
}
class Group extends Object3D {}
class Mesh extends Object3D {
  constructor(geometry, material) {
    super();
    this.geometry = geometry;
    this.material = material;
    this.castShadow = false;
    this.receiveShadow = false;
    this.renderOrder = 0;
  }
}
class InstancedMesh extends Mesh {
  constructor(geometry, material, count) {
    super(geometry, material);
    this.count = count;
    this.matrices = [];
    this.instanceMatrix = { needsUpdate: false };
  }
  setMatrixAt(index, matrix) { this.matrices[index] = matrix.clone(); }
  computeBoundingSphere() { this.boundingSphereComputed = true; }
}
class LOD extends Object3D {
  constructor() { super(); this.levels = []; this.autoUpdate = true; this.active = -1; }
  addLevel(object, distance) { this.levels.push({ object, distance }); this.add(object); }
  update(cameraPosition) {
    const distance = this.position.distanceTo(cameraPosition);
    let active = 0;
    this.levels.forEach((level, index) => { if (distance >= level.distance) active = index; });
    this.active = active;
    this.levels.forEach((level, index) => { level.object.visible = index === active; });
  }
}
class BufferAttribute {
  constructor(array, itemSize) {
    this.array = array;
    this.itemSize = itemSize;
    this.count = array.length / itemSize;
    this.needsUpdate = false;
  }
  getX(index) { return this.array[index * this.itemSize]; }
  getY(index) { return this.array[index * this.itemSize + 1]; }
  getZ(index) { return this.array[index * this.itemSize + 2]; }
  setXYZ(index, x, y, z) {
    const offset = index * this.itemSize;
    this.array[offset] = x;
    this.array[offset + 1] = y;
    this.array[offset + 2] = z;
  }
  setXY(index, x, y) {
    const offset = index * this.itemSize;
    this.array[offset] = x;
    this.array[offset + 1] = y;
  }
}
class LatheGeometry {
  constructor(profile, segments) {
    this.profile = profile;
    this.segments = segments;
    this.groups = [];
    this.userData = {};
    const positions = [];
    const uvs = [];
    for (let radial = 0; radial <= segments; radial += 1) {
      const phi = radial / segments * Math.PI * 2;
      for (let point = 0; point < profile.length; point += 1) {
        positions.push(profile[point].x * Math.sin(phi), profile[point].y, profile[point].x * Math.cos(phi));
        uvs.push(radial / segments, point / (profile.length - 1));
      }
    }
    this.attributes = { position: new BufferAttribute(positions, 3), uv: new BufferAttribute(uvs, 2) };
    const indices = [];
    for (let radial = 0; radial < segments; radial += 1) {
      for (let segment = 0; segment < profile.length - 1; segment += 1) {
        const a = segment + radial * profile.length;
        const b = segment + (radial + 1) * profile.length;
        const c = b + 1;
        const d = a + 1;
        indices.push(a, b, d, c, d, b);
      }
    }
    this.index = new BufferAttribute(indices, 1);
  }
  getAttribute(name) { return this.attributes[name]; }
  getIndex() { return this.index; }
  setIndex(index) { this.index = new BufferAttribute(index, 1); }
  clearGroups() { this.groups = []; }
  addGroup(start, count, materialIndex) { this.groups.push({ start, count, materialIndex }); }
  computeVertexNormals() { this.normalsComputed = true; }
  computeBoundingSphere() { this.boundingSphereComputed = true; }
  dispose() { this.disposed = true; }
}
class BoxGeometry {
  constructor(width, height, depth) { this.parameters = { width, height, depth }; }
  dispose() { this.disposed = true; }
}
class PlaneGeometry {
  constructor(width, height) { this.parameters = { width, height }; }
  dispose() { this.disposed = true; }
}
class CircleGeometry {
  constructor(radius, segments) { this.parameters = { radius, segments }; }
  dispose() { this.disposed = true; }
}
class Material {
  constructor(parameters = {}) { Object.assign(this, parameters); }
  dispose() { this.disposed = true; }
}
class MeshBasicMaterial extends Material {}
class MeshStandardMaterial extends Material {}
class MeshPhysicalMaterial extends MeshStandardMaterial {}

const app = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");
function runtimeModule(path) {
  return readFileSync(new URL(path, import.meta.url), "utf8")
    .replace(/^import[\s\S]*?from\s*["'][^"']+["'];\s*/gm, "")
    .replaceAll("export ", "");
}
function region(startMarker, endMarker) {
  const start = app.indexOf(startMarker);
  const end = app.indexOf(endMarker, start + startMarker.length);
  if (start < 0 || end < 0) throw new Error(`Missing production region ${startMarker}`);
  return app.slice(start, end);
}
const gridEnd = "const INTERSECTION_MARKER_RADIUS = 0.058;";
const gridStart = app.indexOf("const BOARD_TOP_Y");
const gridEndIndex = app.indexOf(gridEnd, gridStart);
if (gridStart < 0 || gridEndIndex < 0) throw new Error("Missing production grid constants");
const source = [
  runtimeModule("../src/visuals/pieces.ts"),
  runtimeModule("../src/visuals/felt.ts"),
  app.slice(gridStart, gridEndIndex + gridEnd.length),
  region("function writeGridLineInstances", "const FeltBoard = memo"),
].join("\n");
const sandbox = {
  Vector2,
  Vector3,
  Matrix4,
  Group,
  Mesh,
  InstancedMesh,
  LOD,
  LatheGeometry,
  BoxGeometry,
  PlaneGeometry,
  CircleGeometry,
  MeshBasicMaterial,
  MeshStandardMaterial,
  MeshPhysicalMaterial,
  RepeatWrapping: "repeat",
  SRGBColorSpace: "srgb",
  NoColorSpace: "linear",
  LinearMipmapLinearFilter: "linear-mipmap-linear",
};
createContext(sandbox);
runInContext(`${stripTypeScriptTypes(source, { mode: "transform" })}\nthis.production = {
  BOARD_TOP_Y, GRID_LINE_Y, GRID_LINE_WIDTH, DISC_HALF_HEIGHT, DISC_REST_Y, DISC_RADIUS, DISC_VARIANT_COUNT,
  BOARD_LOD_DISTANCES, DISC_LOD_DISTANCES, MARKER_LOD_DISTANCES, GRID_LINES,
  INTERSECTION_MARKERS, INTERSECTION_MARKER_RADIUS,
  createDiscProfile, createDiscGeometry, createDiscGeometryVariants, createDiscMaterials,
  createMarkerGeometries, createLatheLod, discYaw, discVariant, createIntersectionMarkerMesh, createBoardLod,
};`, sandbox);
const {
  BOARD_TOP_Y,
  GRID_LINE_Y,
  GRID_LINE_WIDTH,
  DISC_HALF_HEIGHT,
  DISC_REST_Y,
  DISC_RADIUS,
  DISC_VARIANT_COUNT,
  BOARD_LOD_DISTANCES,
  DISC_LOD_DISTANCES,
  MARKER_LOD_DISTANCES,
  GRID_LINES,
  INTERSECTION_MARKERS,
  INTERSECTION_MARKER_RADIUS,
  createDiscProfile,
  createDiscGeometry,
  createDiscGeometryVariants,
  createDiscMaterials,
  createMarkerGeometries,
  createLatheLod,
  discYaw,
  discVariant,
  createIntersectionMarkerMesh,
  createBoardLod,
} = sandbox.production;

const assert = (condition, message) => { if (!condition) throw new Error(message); };
const close = (actual, expected, message, tolerance = 1e-8) => assert(Math.abs(actual - expected) <= tolerance, `${message}: ${actual} != ${expected}`);

assert(GRID_LINES.length === 18, "Actual grid has eighteen lines");
close(GRID_LINE_WIDTH, 0.02, "Thin worn grid width");
function verifyGridMesh(mesh) {
  assert(mesh.count === 18 && mesh.matrices.length === 18, "All grid instances written");
  assert(!mesh.castShadow && mesh.receiveShadow && mesh.renderOrder === 1, "Painted lines do not cast shadows");
  GRID_LINES.forEach((line, index) => {
    const matrix = mesh.matrices[index];
    close(matrix.elements[12], line.position[0], `Line x ${index}`);
    close(matrix.elements[13], line.position[1], `Line y ${index}`);
    close(matrix.elements[14], line.position[2], `Line z ${index}`);
    for (let column = 0; column < 3; column += 1) {
      const length = Math.hypot(matrix.elements[column * 4], matrix.elements[column * 4 + 1], matrix.elements[column * 4 + 2]);
      close(length, line.scale[column], `Line scale ${index}:${column}`);
    }
    close(matrix.elements[8], 0, `Line normal x ${index}`);
    close(matrix.elements[9], 1, `Line normal y ${index}`);
    close(matrix.elements[10], 0, `Line normal z ${index}`);
  });
}
function verifyIntersectionMesh(mesh, material) {
  assert(mesh.count === 4 && mesh.matrices.length === 4, "All four flat intersection dots are written");
  assert(mesh.material === material, "Intersection dots share the exact grid material instance");
  assert(!mesh.castShadow && mesh.receiveShadow && mesh.renderOrder === 1, "Flat dots do not cast raised-plastic shadows");
  INTERSECTION_MARKERS.forEach(([x, z], index) => {
    const matrix = mesh.matrices[index];
    close(matrix.elements[12], x, `Intersection x ${index}`);
    close(matrix.elements[13], GRID_LINE_Y, `Intersection is flush at ${index}`);
    close(matrix.elements[14], z, `Intersection z ${index}`);
    close(matrix.elements[8], 0, `Intersection normal x ${index}`);
    close(matrix.elements[9], 1, `Intersection normal y ${index}`);
    close(matrix.elements[10], 0, `Intersection normal z ${index}`);
  });
}
console.log(JSON.stringify({ test: "production grid instances", instances: GRID_LINES.length, width: GRID_LINE_WIDTH, status: "passed" }));

const profile = createDiscProfile();
assert(profile.points.length === 31 && profile.materialIndices.length === 30, "Symmetric molded profile with thirty segments");
assert(profile.points[0].x === 0 && profile.points[30].x === 0, "Closed solid disc profile");
close(Math.max(...profile.points.map((point) => point.x)), DISC_RADIUS, "Disc radius and raised parting line");
close(Math.min(...profile.points.map((point) => point.y)), -DISC_HALF_HEIGHT, "Disc bottom");
close(Math.max(...profile.points.map((point) => point.y)), DISC_HALF_HEIGHT, "Disc top");
for (let index = 0; index < 15; index += 1) {
  const opposite = 30 - index;
  close(profile.points[index].x, profile.points[opposite].x, `Profile radius symmetry ${index}`);
  close(profile.points[index].y, -profile.points[opposite].y, `Profile height symmetry ${index}`);
}
close(profile.points[15].y, 0, "Equatorial mold parting line");
assert([0, 1, 2, 3].every((index) => profile.materialIndices.includes(index)), "Both faces and both rim halves have fixed material indices");
assert(profile.points[15].x > profile.points[14].x && profile.points[15].x > profile.points[16].x, "Parting line is a microscopic raised equator");
assert(profile.points.some((point) => Math.abs(point.y) === 0.0394) && profile.points.some((point) => Math.abs(point.y) === 0.046), "Recessed face groove and raised molding ring");
assert(profile.points.some((point) => Math.abs(point.y) === 0.0405), "Recessed center face");
close(DISC_REST_Y - DISC_HALF_HEIGHT - BOARD_TOP_Y, 0.003, "Disc rests just above the felt without floating");

const variants = createDiscGeometryVariants();
assert(variants.length === 4 && DISC_VARIANT_COUNT === 4, "Four shared micro-warped molds");
for (const [variantIndex, variant] of variants.entries()) {
  assert(variant.high.segments === 96 && variant.medium.segments === 48 && variant.low.segments === 24, "Disc LOD segments");
  for (const geometry of Object.values(variant)) {
    const segments = geometry.segments;
    assert(geometry.userData.variant === variantIndex && geometry.userData.profilePoints === 31, "Shared variant metadata");
    assert(geometry.groups.length === 4, "Four fixed two-sided disc material groups");
    assert(geometry.groups.map((group) => group.materialIndex).join(",") === "2,3,0,1", "Fixed dark face, dark rim, light rim and light face order");
    assert(geometry.groups.every((group) => group.count > 0 && group.count % (segments * 6) === 0), "Complete radial material groups");
    assert(geometry.groups.reduce((sum, group) => sum + group.count, 0) === segments * 180, "All thirty profile segments are indexed");
    assert(geometry.index.array.length === segments * 180, "Complete disc index");
    assert(geometry.getAttribute("position").count === (segments + 1) * 31, "Lathe position buffer");
    const uv = geometry.getAttribute("uv");
    close(uv.getX(0), 0, "Lathe UV seam start");
    close(uv.getX(segments * 31), 1, "Lathe UV seam end");
    close(uv.getY(0), uv.getY(segments * 31), "Lathe UV seam V");
    assert(uv.getY(30) - uv.getY(29) > 1.5 / 30, "Broad center face receives arc-length UV space");
    assert(geometry.normalsComputed && geometry.boundingSphereComputed, "Normals and bounds recomputed after warping");
    const positions = geometry.getAttribute("position");
    for (let point = 0; point < 31; point += 1) {
      const first = point;
      const seam = segments * 31 + point;
      close(positions.getX(first), positions.getX(seam), `UV seam x ${variantIndex}:${segments}:${point}`, 1e-7);
      close(positions.getY(first), positions.getY(seam), `UV seam y ${variantIndex}:${segments}:${point}`, 1e-7);
      close(positions.getZ(first), positions.getZ(seam), `UV seam z ${variantIndex}:${segments}:${point}`, 1e-7);
    }
  }
}
const highA = variants[0].high.getAttribute("position");
const highB = variants[1].high.getAttribute("position");
let variantDifference = 0;
for (let index = 0; index < highA.count; index += 1) {
  variantDifference = Math.max(variantDifference, Math.abs(highA.getX(index) - highB.getX(index)), Math.abs(highA.getY(index) - highB.getY(index)), Math.abs(highA.getZ(index) - highB.getZ(index)));
}
assert(variantDifference > 1e-5, "Different molds have organic asymmetry");
const repeated = createDiscGeometry(24, 2);
assert(Array.from(repeated.getAttribute("position").array).every((value, index) => value === variants[2].low.getAttribute("position").array[index]), "Mold warping is deterministic");
const raw = new LatheGeometry(profile.points, 24);
const warped = variants[0].low.getAttribute("position");
const rawPositions = raw.getAttribute("position");
let maxWarp = 0;
for (let index = 0; index < warped.count; index += 1) {
  maxWarp = Math.max(maxWarp, Math.hypot(warped.getX(index) - rawPositions.getX(index), warped.getY(index) - rawPositions.getY(index), warped.getZ(index) - rawPositions.getZ(index)));
}
assert(maxWarp > 0.00001 && maxWarp < 0.002, `Micro-warp remains sub-visible rather than deforming the disc: ${maxWarp}`);
console.log(JSON.stringify({ test: "production molded lathe geometry", variants: variants.length, discSegments: [96, 48, 24], profilePoints: 31, profileSegments: 30, materialGroups: [2, 3, 0, 1], maxWarp, uvSeamClosed: true, status: "passed" }));

const texture = (name) => ({ name, userData: { bumpMap: { name: `${name}-height` }, roughnessMap: { name: `${name}-roughness` } } });
const discTextures = { discLight: texture("ivory"), discDark: texture("black") };
const discMaterials = createDiscMaterials(discTextures);
assert(discMaterials.materials.length === 4 && !("darkMaterials" in discMaterials), "One fixed material set for a physical two-sided piece");
assert(discMaterials.materials[0].map === discTextures.discLight && discMaterials.materials[3].map === discTextures.discDark, "Light and dark rim halves remain fixed");
assert(discMaterials.materials[1].map === discTextures.discLight && discMaterials.materials[2].map === discTextures.discDark, "Light and dark faces remain fixed");
close(discMaterials.materials[1].roughness, 0.3, "Satin face roughness");
close(discMaterials.materials[0].roughness, 0.32, "Slightly rougher light molded edge");
close(discMaterials.materials[3].roughness, 0.32, "Slightly rougher dark molded edge");
close(discMaterials.materials[1].clearcoat, 0.5, "Dielectric clearcoat");
close(discMaterials.materials[0].clearcoat, 0.425, "Subtle molded-edge clearcoat");
close(discMaterials.materials[3].clearcoat, 0.425, "Matching dark molded-edge clearcoat");
assert(discMaterials.materials.every((material) => material.clearcoatRoughness === 0.24 && material.metalness === 0 && material.ior === 1.46), "Physical dielectric plastic response");
close(discMaterials.materials[2].envMapIntensity, 1.15, "Dark plastic retains readable studio reflections");
assert(discMaterials.materials[1].map === discTextures.discLight && discMaterials.materials[2].map === discTextures.discDark, "Warm ivory and black albedo maps");
assert(discMaterials.materials[1].bumpMap === discTextures.discLight.userData.bumpMap && discMaterials.materials[1].roughnessMap === discTextures.discLight.userData.roughnessMap, "Independent micro-wear maps");
const customMaterials = createDiscMaterials(discTextures, { roughness: 0.5, clearcoat: 0.6, envMapIntensity: 0.7 });
close(customMaterials.materials[1].roughness, 0.5, "Debug roughness slider reaches production material");
close(customMaterials.materials[1].clearcoat, 0.6, "Debug clearcoat slider reaches production material");
close(customMaterials.materials[1].envMapIntensity, 0.7, "Debug environment response");

const markerGeometries = createMarkerGeometries(0.072, 0.028);
assert(markerGeometries.high.segments === 32 && markerGeometries.medium.segments === 16 && markerGeometries.low.segments === 8, "Marker LOD segments");
const markerProfile = markerGeometries.high.profile;
assert(markerProfile[0].x === 0 && markerProfile[markerProfile.length - 1].x === 0, "Closed solid marker profile");
close(Math.max(...markerProfile.map((point) => point.x)), 0.072, "Marker radius");
assert(Math.min(...markerProfile.map((point) => point.y)) === -0.014 && Math.max(...markerProfile.map((point) => point.y)) === 0.014, "Marker height");
assert(markerProfile.some((point) => point.x === 0.072 * 0.92), "Rounded plastic bevel");

const plastic = new MeshPhysicalMaterial({ clearcoat: 0.32, transparent: false });
const markerLod = createLatheLod(markerGeometries, plastic, MARKER_LOD_DISTANCES);
assert(markerLod.autoUpdate && markerLod.levels.length === 3, "Engine LOD with three levels");
assert(markerLod.levels.every((level, index) => level.distance === MARKER_LOD_DISTANCES[index] && level.object.castShadow && level.object.receiveShadow), "Marker LOD distances and shadows");
for (const [distance, expected] of [[5, 0], [23, 1], [41, 2]]) {
  markerLod.update(new Vector3(distance, 0, 0));
  assert(markerLod.active === expected, `Marker LOD at ${distance}`);
  assert(markerLod.levels.filter((level) => level.object.visible).length === 1, "Only one marker LOD level visible");
}
const discLod = createLatheLod(variants[0], discMaterials.materials, DISC_LOD_DISTANCES);
for (const [distance, expected] of [[25, 0], [27, 1], [47, 2]]) {
  discLod.update(new Vector3(distance, 0, 0));
  assert(discLod.active === expected, `Disc LOD at ${distance}`);
}
assert(discLod.levels.every((level) => level.object.material === discMaterials.materials), "Every LOD keeps the same fixed materials throughout a physical flip");
assert(discYaw(20) === discYaw(20) && discYaw(20) >= 0 && discYaw(20) < Math.PI * 2, "Stable per-cell yaw");
assert(new Set(Array.from({ length: 16 }, (_, index) => discYaw(index))).size > 12, "Wear does not align artificially");
assert(Array.from({ length: 8 }, (_, index) => discVariant(index)).join(",") === "0,1,2,3,0,1,2,3", "Cells share four mold variants");
console.log(JSON.stringify({ test: "production plastic materials and LOD switching", markerDistances: Array.from(MARKER_LOD_DISTANCES), discDistances: Array.from(DISC_LOD_DISTANCES), fixedTwoSidedMaterials: true, stableYaw: true, status: "passed" }));

const albedoMap = { name: "felt-albedo" };
const detailMap = { name: "felt-roughness" };
const normalMap = { name: "felt-normal" };
const felt = { albedo: albedoMap, roughness: detailMap, normal: normalMap };
const board = createBoardLod(felt);
assert(board.lod.levels.length === 3 && board.lod.autoUpdate, "Board engine LOD");
assert(board.geometry.parameters.width === 8 && board.geometry.parameters.height === 0.12 && board.geometry.parameters.depth === 8, "One continuous board mesh");
assert(board.intersectionGeometry instanceof CircleGeometry, "Intersection dots use flat circle geometry");
close(board.intersectionGeometry.parameters.radius, INTERSECTION_MARKER_RADIUS, "Intersection dot radius");
assert(board.intersectionGeometry.parameters.segments === 32, "Smooth intersection circle segments");
assert(board.materials[0] instanceof MeshPhysicalMaterial && board.materials[1] instanceof MeshPhysicalMaterial && board.materials[2] instanceof MeshStandardMaterial && !(board.materials[2] instanceof MeshPhysicalMaterial), "Physical sheen only where it is visible");
for (const [index, normalScale] of [[0, 1.8], [1, 1.35], [2, 0.7]]) {
  const material = board.materials[index];
  assert(material.map === albedoMap, `Felt color map at LOD ${index}`);
  assert(material.normalMap === normalMap && material.roughnessMap === detailMap, `Felt retains normal and roughness at LOD ${index}`);
  close(material.normalScale.x, normalScale, `Felt normal strength at LOD ${index}`);
  close(material.normalScale.y, normalScale, `Felt normal Y at LOD ${index}`);
  assert(material.roughness === 1 && material.metalness === 0, `Non-metallic rough cloth at LOD ${index}`);
}
for (const [index, sheen] of [[0, 0.95], [1, 0.72]]) {
  const material = board.materials[index];
  close(material.sheen, sheen, `Soft fiber sheen at LOD ${index}`);
  assert(material.sheenColor === "#3b8c5a" && material.sheenRoughness === 0.88 && material.clearcoat === 0, "Wool sheen rather than plastic gloss");
}
board.lod.levels.forEach((level, index) => {
  assert(level.distance === BOARD_LOD_DISTANCES[index], "Board LOD distance");
  assert(level.object.children.length === 3, "Felt, painted grid and flat intersection dots");
  assert(level.object.children[0] instanceof Mesh && level.object.children[1] instanceof InstancedMesh && level.object.children[2] instanceof InstancedMesh, "Board, grid and intersection object types");
  assert(level.object.children[1].count === 18, "Grid present at every LOD level");
  verifyGridMesh(level.object.children[1]);
  assert(level.object.children[2].geometry === board.intersectionGeometry, "One shared flat circle geometry");
  verifyIntersectionMesh(level.object.children[2], board.lineMaterials[index]);
  assert(board.lineMaterials[index].polygonOffset && board.lineMaterials[index].polygonOffsetFactor === -2, "Grid anti-z-fighting");
  assert(board.lineMaterials[index] instanceof MeshBasicMaterial, "Unlit ink cannot turn white from grazing-angle Fresnel");
  assert(board.lineMaterials[index].color === "#101713" && board.lineMaterials[index].transparent === false && board.lineMaterials[index].opacity === 1 && board.lineMaterials[index].depthWrite === false, "Opaque uniform ink cannot compound into different colors at crossings or across LOD levels");
});
for (const [distance, expected] of [[5, 0], [35, 1], [59, 2]]) {
  board.lod.update(new Vector3(distance, 0, 0));
  assert(board.lod.active === expected, `Board LOD at ${distance}`);
  assert(board.lod.levels.filter((level) => level.object.visible).length === 1, "Only one board LOD level visible");
}
const portraitCamera = new Vector3(0, 25.0896, 15.4504);
const portraitDistance = portraitCamera.distanceTo(new Vector3());
board.lod.update(portraitCamera);
assert(portraitDistance < BOARD_LOD_DISTANCES[1] && board.lod.active === 0, "Default portrait camera keeps the high-detail felt");
board.lod.update(new Vector3(0, 31, 20));
assert(board.lod.active === 1 && board.materials[1].normalMap === normalMap, "Even medium distance keeps felt normal and roughness");
const adjusted = createBoardLod(felt, { normal: 2, sheen: 0.5 });
close(adjusted.materials[0].normalScale.x, 3.6, "Debug normal multiplier reaches high LOD");
close(adjusted.materials[0].sheen, 0.475, "Debug sheen multiplier reaches high LOD");
close(adjusted.materials[2].normalScale.x, 1.4, "Debug normal multiplier reaches low LOD");
console.log(JSON.stringify({ test: "production board LOD and mobile felt detail", distances: Array.from(BOARD_LOD_DISTANCES), portraitDistance, portraitActive: 0, mediumNormalScale: board.materials[1].normalScale.x, debugMultipliers: true, status: "passed" }));