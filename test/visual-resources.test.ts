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
class LatheGeometry {
  constructor(profile, segments) {
    this.profile = profile;
    this.segments = segments;
    this.groups = [];
    this.index = {
      array: Array.from({ length: segments * (profile.length - 1) * 6 }, (_, index) => index),
      getX(index) { return this.array[index]; },
    };
  }
  getIndex() { return this.index; }
  setIndex(index) { this.index.array = index; }
  clearGroups() { this.groups = []; }
  addGroup(start, count, materialIndex) { this.groups.push({ start, count, materialIndex }); }
  computeBoundingSphere() { this.boundingSphereComputed = true; }
  dispose() { this.disposed = true; }
}
class BoxGeometry {
  constructor(width, height, depth) { this.parameters = { width, height, depth }; }
  dispose() {}
}
class PlaneGeometry {
  constructor(width, height) { this.parameters = { width, height }; }
  dispose() {}
}
class Material {
  constructor(parameters = {}) { Object.assign(this, parameters); }
  dispose() { this.disposed = true; }
}
class MeshBasicMaterial extends Material {}
class MeshStandardMaterial extends Material {}
class MeshPhysicalMaterial extends MeshStandardMaterial {}

const app = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");
const feltModule = readFileSync(new URL("../src/visuals/felt.ts", import.meta.url), "utf8");
const feltMaterialStart = feltModule.indexOf("export function createFeltMaterial");
if (feltMaterialStart < 0) throw new Error("Missing production felt material");
const feltMaterialSource = feltModule.slice(feltMaterialStart).replace("export function", "function");
function region(startMarker, endMarker) {
  const start = app.indexOf(startMarker);
  const end = app.indexOf(endMarker, start + startMarker.length);
  if (start < 0 || end < 0) throw new Error(`Missing production region ${startMarker}`);
  return app.slice(start, end);
}
const gridEnd = "const GRID_LINES = createGridLineInstances();";
const gridStart = app.indexOf("const BOARD_TOP_Y");
const gridEndIndex = app.indexOf(gridEnd, gridStart);
if (gridStart < 0 || gridEndIndex < 0) throw new Error("Missing production grid constants");
const source = [
  feltMaterialSource,
  app.slice(gridStart, gridEndIndex + gridEnd.length),
  region("function createDiscGeometry", "const Disc = memo"),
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
  MeshBasicMaterial,
  MeshStandardMaterial,
  MeshPhysicalMaterial,
};
createContext(sandbox);
runInContext(`${stripTypeScriptTypes(source, { mode: "transform" })}\nthis.production = {
  BOARD_TOP_Y, GRID_LINE_Y, GRID_LINE_WIDTH, DISC_HALF_HEIGHT, DISC_REST_Y,
  BOARD_LOD_DISTANCES, DISC_LOD_DISTANCES, MARKER_LOD_DISTANCES, GRID_LINES,
  createDiscGeometries, createMarkerGeometries, createLatheLod, updateDiscMaterials, createBoardLod,
};`, sandbox);
const {
  BOARD_TOP_Y,
  DISC_HALF_HEIGHT,
  DISC_REST_Y,
  BOARD_LOD_DISTANCES,
  DISC_LOD_DISTANCES,
  MARKER_LOD_DISTANCES,
  GRID_LINES,
  createDiscGeometries,
  createMarkerGeometries,
  createLatheLod,
  updateDiscMaterials,
  createBoardLod,
} = sandbox.production;

const assert = (condition, message) => { if (!condition) throw new Error(message); };
const close = (actual, expected, message) => assert(Math.abs(actual - expected) < 1e-8, `${message}: ${actual} != ${expected}`);

assert(GRID_LINES.length === 18, "Actual grid has eighteen lines");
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
console.log(JSON.stringify({ test: "production grid instances", instances: GRID_LINES.length, status: "passed" }));

const discGeometries = createDiscGeometries();
assert(discGeometries.high.segments === 96 && discGeometries.medium.segments === 48 && discGeometries.low.segments === 24, "Disc LOD segments");
for (const geometry of Object.values(discGeometries)) {
  const segments = geometry.segments;
  const profile = geometry.profile;
  assert(profile.length === 18, "Symmetric molded profile with seventeen segments");
  assert(geometry.groups.length === 3, "Three disc material groups");
  assert(geometry.groups.map((group) => group.count).join(",") === [segments * 36, segments * 30, segments * 36].join(","), "Disc group sizes follow the production profile");
  assert(geometry.groups.map((group) => group.materialIndex).join(",") === "2,0,1", "Reversible disc material order");
  assert(geometry.index.array.length === segments * 102, "Complete disc index");
  close(Math.max(...profile.map((point) => point.x)), 0.38, "Disc radius");
  close(Math.min(...profile.map((point) => point.y)), -DISC_HALF_HEIGHT, "Disc bottom");
  close(Math.max(...profile.map((point) => point.y)), DISC_HALF_HEIGHT, "Disc top");
  assert(profile[0].x === 0 && profile[profile.length - 1].x === 0, "Closed solid disc profile");
  for (let index = 0; index < 9; index += 1) {
    const opposite = profile.length - 1 - index;
    close(profile[index].x, profile[opposite].x, `Profile radius symmetry ${index}`);
    close(profile[index].y, -profile[opposite].y, `Profile height symmetry ${index}`);
  }
  assert(profile.some((point) => Math.abs(point.y) === 0.039) && profile.some((point) => Math.abs(point.y) === 0.046), "Deep molded groove and raised ring");
  assert(profile.some((point) => Math.abs(point.y) === 0.04) && profile.some((point) => Math.abs(point.y) === 0.045), "Recessed center and outer molding ring");
}
close(DISC_REST_Y - DISC_HALF_HEIGHT - BOARD_TOP_Y, 0.006, "Disc rests just above the felt without floating");
console.log(JSON.stringify({ test: "production molded lathe geometry", discSegments: [96, 48, 24], profilePoints: 18, materialGroups: [2, 0, 1], status: "passed" }));

const markerGeometries = createMarkerGeometries(0.072, 0.028);
assert(markerGeometries.high.segments === 32 && markerGeometries.medium.segments === 16 && markerGeometries.low.segments === 8, "Marker LOD segments");
const markerProfile = markerGeometries.high.profile;
assert(markerProfile[0].x === 0 && markerProfile[markerProfile.length - 1].x === 0, "Closed solid marker profile");
assert(Math.max(...markerProfile.map((point) => point.x)) === 0.072, "Marker radius");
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
const discLod = createLatheLod(discGeometries, [new MeshPhysicalMaterial(), new MeshPhysicalMaterial(), new MeshPhysicalMaterial()], DISC_LOD_DISTANCES);
for (const [distance, expected] of [[25, 0], [27, 1], [47, 2]]) {
  discLod.update(new Vector3(distance, 0, 0));
  assert(discLod.active === expected, `Disc LOD at ${distance}`);
}
const lightMaterials = [{ name: "light-edge" }, { name: "light-face" }, { name: "dark-face" }];
const darkMaterials = [{ name: "dark-edge" }, lightMaterials[1], lightMaterials[2]];
const materialLod = { levels: [{ object: { material: lightMaterials } }] };
const materialResources = { materials: lightMaterials, darkMaterials };
updateDiscMaterials(materialLod, materialResources, 0);
assert(materialLod.levels[0].object.material === lightMaterials, "Light face uses a light molded edge");
updateDiscMaterials(materialLod, materialResources, Math.PI * 0.75);
assert(materialLod.levels[0].object.material === darkMaterials, "Dark face uses a dark molded edge at the flip midpoint");
updateDiscMaterials(materialLod, materialResources, Math.PI * 2);
assert(materialLod.levels[0].object.material === lightMaterials, "The same LOD returns to the light edge after a flip");
console.log(JSON.stringify({ test: "production marker and disc LOD switching", markerDistances: Array.from(MARKER_LOD_DISTANCES), discDistances: Array.from(DISC_LOD_DISTANCES), matchingEdgeMaterials: true, status: "passed" }));

const albedoMap = { name: "felt-albedo" };
const detailMap = { name: "felt-roughness" };
const normalMap = { name: "felt-normal" };
const felt = { albedo: albedoMap, roughness: detailMap, normal: normalMap };
const board = createBoardLod(felt);
assert(board.lod.levels.length === 3 && board.lod.autoUpdate, "Board engine LOD");
assert(board.geometry.parameters.width === 8 && board.geometry.parameters.height === 0.12 && board.geometry.parameters.depth === 8, "One continuous board mesh");
for (const [index, normalScale] of [[0, 1.8], [1, 1.4]]) {
  const material = board.materials[index];
  assert(material.map === albedoMap, `Felt color map at LOD ${index}`);
  assert(material.normalMap === normalMap && material.roughnessMap === detailMap, `Felt retains normal and roughness at LOD ${index}`);
  assert(material.normalScale.x === normalScale && material.normalScale.y === normalScale && material.roughness === 1, `Felt detail strength at LOD ${index}`);
  assert(material.metalness === 0 && material.clearcoat === 0, `Non-metallic cloth at LOD ${index}`);
  assert(material.sheen > 0 && material.sheenRoughness === 0.9, `Soft fiber sheen at LOD ${index}`);
}
assert(board.materials[2].map === albedoMap && board.materials[2].normalMap === normalMap && board.materials[2].roughness === 1, "Even the distant low LOD retains felt texture");
assert(board.materials[2].normalScale.x === 0.85, "Distant felt keeps a restrained normal strength");
board.lod.levels.forEach((level, index) => {
  assert(level.distance === BOARD_LOD_DISTANCES[index], "Board LOD distance");
  assert(level.object.children.length === 2, "Felt first and painted grid second");
  assert(level.object.children[0] instanceof Mesh && level.object.children[1] instanceof InstancedMesh, "Board and grid object types");
  assert(level.object.children[1].count === 18, "Grid present at every LOD level");
  verifyGridMesh(level.object.children[1]);
  assert(board.lineMaterials[index].polygonOffset && board.lineMaterials[index].polygonOffsetFactor === -2, "Grid anti-z-fighting");
  assert(board.lineMaterials[index].color === "#030605" && board.lineMaterials[index].depthWrite === false, "Black painted line material");
});
for (const [distance, expected] of [[5, 0], [35, 1], [59, 2]]) {
  board.lod.update(new Vector3(distance, 0, 0));
  assert(board.lod.active === expected, `Board LOD at ${distance}`);
  assert(board.lod.levels.filter((level) => level.object.visible).length === 1, "Only one board LOD level visible");
}
const portraitCamera = new Vector3(0, 27.28, 16.72);
const portraitDistance = portraitCamera.distanceTo(new Vector3());
board.lod.update(portraitCamera);
assert(portraitDistance < BOARD_LOD_DISTANCES[1] && board.lod.active === 0, "Default portrait camera keeps the high-detail felt");
board.lod.update(new Vector3(0, 31, 20));
assert(board.lod.active === 1 && board.materials[1].normalMap === normalMap, "Even medium distance keeps felt normal and roughness");
console.log(JSON.stringify({ test: "production board LOD and mobile felt detail", distances: Array.from(BOARD_LOD_DISTANCES), portraitDistance, portraitActive: 0, mediumNormalScale: board.materials[1].normalScale.x, status: "passed" }));
