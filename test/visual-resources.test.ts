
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
    for (let i = 0; i < 4; i += 1) { e[i] *= vector.x; e[4+i] *= vector.y; e[8+i] *= vector.z; }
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
  constructor(geometry, material) { super(); this.geometry = geometry; this.material = material; this.castShadow = false; this.receiveShadow = false; this.renderOrder = 0; }
}
class InstancedMesh extends Mesh {
  constructor(geometry, material, count) { super(geometry, material); this.count = count; this.matrices = []; this.instanceMatrix = { needsUpdate: false }; }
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
    this.profile = profile; this.segments = segments; this.groups = [];
    this.index = { array: Array.from({ length: segments * (profile.length - 1) * 6 }, (_, index) => index), getX(index) { return this.array[index]; } };
  }
  getIndex() { return this.index; }
  setIndex(index) { this.index.array = index; }
  clearGroups() { this.groups = []; }
  addGroup(start, count, materialIndex) { this.groups.push({ start, count, materialIndex }); }
  computeBoundingSphere() { this.boundingSphereComputed = true; }
  dispose() { this.disposed = true; }
}
class BoxGeometry { constructor(width, height, depth) { this.parameters = { width, height, depth }; } dispose() {} }
class PlaneGeometry { constructor(width, height) { this.parameters = { width, height }; } dispose() {} }
class Material { constructor(parameters = {}) { Object.assign(this, parameters); } dispose() { this.disposed = true; } }
class MeshBasicMaterial extends Material {}
class MeshStandardMaterial extends Material {}
class MeshPhysicalMaterial extends MeshStandardMaterial {}
const useMemo = (factory) => factory();
const BOARD_TOP_Y = 0.06;
const GRID_LINE_Y = 0.0615;
const GRID_LINE_WIDTH = 0.032;
const BOARD_LOD_DISTANCES = [0, 24, 40] as const;
const DISC_LOD_DISTANCES = [0, 18, 36] as const;
const MARKER_LOD_DISTANCES = [0, 14, 28] as const;
const LOD_KEYS = ["high", "medium", "low"] as const;

function createGridLineInstances(): GridLineInstance[] {
  const lines: GridLineInstance[] = [];
  for (let index = 0; index <= 8; index += 1) {
    const offset = -4 + index;
    lines.push(
      { position: [0, GRID_LINE_Y, offset], scale: [8, GRID_LINE_WIDTH, 1] },
      { position: [offset, GRID_LINE_Y, 0], scale: [GRID_LINE_WIDTH, 8, 1] },
    );
  }
  return lines;
}

const GRID_LINES = createGridLineInstances();

// De fyra gridkors som är inringade i användarens referensbild.
const INTERSECTION_MARKERS = [
  [-2, -2],
  [2, -2],
  [-2, 2],
  [2, 2],
] as const;

function createDiscGeometry(segments: number) {
  const profile = [
    new Vector2(0, -0.05),
    new Vector2(0.3, -0.05),
    new Vector2(0.35, -0.043),
    new Vector2(0.38, -0.02),
    new Vector2(0.38, 0.02),
    new Vector2(0.35, 0.043),
    new Vector2(0.3, 0.05),
    new Vector2(0, 0.05),
  ];
  const geometry = new LatheGeometry(profile, segments);
  const materialIndices = [2, 2, 0, 0, 0, 1, 1];
  const source = geometry.getIndex()!;
  const reordered: number[] = [];
  for (let segment = 0; segment < materialIndices.length; segment += 1) {
    for (let radial = 0; radial < segments; radial += 1) {
      const start = (radial * materialIndices.length + segment) * 6;
      for (let offset = 0; offset < 6; offset += 1) {
        reordered.push(source.getX(start + offset));
      }
    }
  }
  geometry.setIndex(reordered);
  geometry.clearGroups();
  geometry.addGroup(0, segments * 12, 2);
  geometry.addGroup(segments * 12, segments * 18, 0);
  geometry.addGroup(segments * 30, segments * 12, 1);
  geometry.computeBoundingSphere();
  return geometry;
}

function createDiscGeometries(): LodGeometries {
  return {
    high: createDiscGeometry(96),
    medium: createDiscGeometry(48),
    low: createDiscGeometry(24),
  };
}

function createMarkerGeometry(radius: number, height: number, segments: number) {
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

function createMarkerGeometries(radius: number, height: number): LodGeometries {
  return {
    high: createMarkerGeometry(radius, height, 32),
    medium: createMarkerGeometry(radius, height, 16),
    low: createMarkerGeometry(radius, height, 8),
  };
}

function createLatheLod(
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
  // LOD-omslaget äger inga GPU-resurser. Delade geometrier och material städas av GameScene.
  return lod;
}

function writeGridLineInstances(mesh: InstancedMesh) {
  const matrix = new Matrix4();
  const scale = new Vector3();
  GRID_LINES.forEach((line, index) => {
    matrix.makeRotationX(-Math.PI / 2);
    scale.set(line.scale[0], line.scale[1], line.scale[2]);
    matrix.scale(scale);
    matrix.setPosition(line.position[0], line.position[1], line.position[2]);
    mesh.setMatrixAt(index, matrix);
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
}

function createGridLineMesh(geometry: PlaneGeometry, material: MeshStandardMaterial | MeshBasicMaterial) {
  const mesh = new InstancedMesh(geometry, material, GRID_LINES.length);
  mesh.name = "painted-grid";
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  mesh.renderOrder = 1;
  writeGridLineInstances(mesh);
  return mesh;
}

function createBoardLod(green: CanvasTexture): BoardLodResources {
  const geometry = new BoxGeometry(8, 0.12, 8);
  const lineGeometry = new PlaneGeometry(1, 1);
  const createFeltMaterial = (detail: "high" | "medium") => new MeshPhysicalMaterial({
    map: green,
    bumpMap: detail === "high" ? green.userData.bumpMap : null,
    bumpScale: detail === "high" ? 0.022 : 0,
    color: "#ffffff",
    roughness: detail === "high" ? 0.94 : 0.96,
    metalness: 0,
    clearcoat: 0,
    envMapIntensity: detail === "high" ? 0.2 : 0.16,
    sheen: detail === "high" ? 0.26 : 0.12,
    sheenColor: "#789c86",
    sheenRoughness: 0.95,
  });
  const lowMaterial = new MeshStandardMaterial({
    color: "#0a5c3c",
    roughness: 1,
    metalness: 0,
    envMapIntensity: 0.12,
  });
  const materials: BoardLodResources["materials"] = [
    createFeltMaterial("high"),
    createFeltMaterial("medium"),
    lowMaterial,
  ];
  const lineParameters = {
    color: "#030605",
    roughness: 0.88,
    metalness: 0,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    depthWrite: false,
    toneMapped: false,
  };
  const lineMaterials: BoardLodResources["lineMaterials"] = [
    new MeshStandardMaterial(lineParameters),
    new MeshStandardMaterial(lineParameters),
    new MeshBasicMaterial({
      color: "#030605",
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      depthWrite: false,
      toneMapped: false,
    }),
  ];
  const lod = new LOD();
  lod.name = "felt-board-lod";
  lod.autoUpdate = true;

  LOD_KEYS.forEach((key, index) => {
    const group = new Group();
    group.name = `board-${key}`;
    const board = new Mesh(geometry, materials[index]);
    board.name = `felt-${key}`;
    board.castShadow = true;
    board.receiveShadow = true;
    const lines = createGridLineMesh(lineGeometry, lineMaterials[index]);
    group.add(board, lines);
    lod.addLevel(group, BOARD_LOD_DISTANCES[index]);
  });

  return { lod, geometry, lineGeometry, materials, lineMaterials };
}


const assert = (condition, message) => { if (!condition) throw new Error(message); };
const close = (actual, expected, message) => assert(Math.abs(actual - expected) < 1e-8, `${message}: ${actual} != ${expected}`);
assert(GRID_LINES.length === 18, "Actual grid has eighteen lines");
const gridGeometry = new PlaneGeometry(1, 1);
const gridMaterial = new MeshStandardMaterial({ color: "#030605" });
const gridMesh = createGridLineMesh(gridGeometry, gridMaterial);
assert(gridMesh.count === 18 && gridMesh.matrices.length === 18, "All grid instances written");
assert(!gridMesh.castShadow && gridMesh.receiveShadow && gridMesh.renderOrder === 1, "Painted lines do not cast shadows");
GRID_LINES.forEach((line, index) => {
  const matrix = gridMesh.matrices[index];
  close(matrix.elements[12], line.position[0], `Line x ${index}`);
  close(matrix.elements[13], line.position[1], `Line y ${index}`);
  close(matrix.elements[14], line.position[2], `Line z ${index}`);
  for (let column = 0; column < 3; column += 1) {
    const length = Math.hypot(matrix.elements[column*4], matrix.elements[column*4+1], matrix.elements[column*4+2]);
    close(length, line.scale[column], `Line scale ${index}:${column}`);
  }
  close(matrix.elements[8], 0, `Line normal x ${index}`);
  close(matrix.elements[9], 1, `Line normal y ${index}`);
  close(matrix.elements[10], 0, `Line normal z ${index}`);
});
console.log(JSON.stringify({ test: "actual grid matrices", instances: gridMesh.matrices.length, status: "passed" }));

const discGeometries = createDiscGeometries();
assert(discGeometries.high.segments === 96 && discGeometries.medium.segments === 48 && discGeometries.low.segments === 24, "Disc LOD segments");
for (const geometry of Object.values(discGeometries)) {
  const segments = geometry.segments;
  assert(geometry.groups.length === 3, "Three disc material groups");
  assert(geometry.groups[0].count === segments * 12 && geometry.groups[1].count === segments * 18 && geometry.groups[2].count === segments * 12, "Disc group sizes");
  assert(geometry.groups.map((group) => group.materialIndex).join(",") === "2,0,1", "Reversible disc material order");
  assert(geometry.index.array.length === segments * 42, "Complete disc index");
}
const markerGeometries = createMarkerGeometries(0.072, 0.028);
assert(markerGeometries.high.segments === 32 && markerGeometries.medium.segments === 16 && markerGeometries.low.segments === 8, "Marker LOD segments");
const profile = markerGeometries.high.profile;
assert(profile[0].x === 0 && profile[profile.length - 1].x === 0, "Closed solid marker profile");
assert(Math.max(...profile.map((point) => point.x)) === 0.072, "Marker radius");
assert(Math.min(...profile.map((point) => point.y)) === -0.014 && Math.max(...profile.map((point) => point.y)) === 0.014, "Marker height");
assert(profile.some((point) => point.x === 0.072 * 0.92), "Rounded plastic bevel");
console.log(JSON.stringify({ test: "actual lathe geometry", discSegments: [96,48,24], markerSegments: [32,16,8], status: "passed" }));

const plastic = new MeshPhysicalMaterial({ clearcoat: 0.95, transparent: false });
const markerLod = createLatheLod(markerGeometries, plastic, MARKER_LOD_DISTANCES);
assert(markerLod.autoUpdate && markerLod.levels.length === 3, "Engine LOD with three levels");
assert(markerLod.levels.every((level, index) => level.distance === MARKER_LOD_DISTANCES[index] && level.object.castShadow && level.object.receiveShadow), "Marker LOD distances and shadows");
for (const [distance, expected] of [[5,0], [15,1], [30,2]]) {
  markerLod.update(new Vector3(distance, 0, 0));
  assert(markerLod.active === expected, `Marker LOD at ${distance}`);
  assert(markerLod.levels.filter((level) => level.object.visible).length === 1, "Only one marker LOD level visible");
}
console.log(JSON.stringify({ test: "actual marker LOD switching", distances: MARKER_LOD_DISTANCES, status: "passed" }));

const green = { userData: { bumpMap: { name: "felt-bump" } } };
const board = createBoardLod(green);
assert(board.lod.levels.length === 3 && board.lod.autoUpdate, "Board engine LOD");
assert(board.geometry.parameters.width === 8 && board.geometry.parameters.height === 0.12 && board.geometry.parameters.depth === 8, "One continuous board mesh");
assert(board.materials[0].map === green && board.materials[0].bumpMap === green.userData.bumpMap && board.materials[0].bumpScale === 0.022, "High felt material");
assert(board.materials[1].map === green && board.materials[1].bumpMap === null, "Medium felt material drops bump");
assert(!board.materials[2].map && board.materials[2].roughness === 1, "Low felt material drops texture");
board.lod.levels.forEach((level, index) => {
  assert(level.distance === BOARD_LOD_DISTANCES[index], "Board LOD distance");
  assert(level.object.children.length === 2, "Felt first and painted grid second");
  assert(level.object.children[0] instanceof Mesh && level.object.children[1] instanceof InstancedMesh, "Board and grid object types");
  assert(level.object.children[1].count === 18, "Grid present at every LOD level");
  assert(board.lineMaterials[index].polygonOffset && board.lineMaterials[index].polygonOffsetFactor === -2, "Grid anti-z-fighting");
  assert(board.lineMaterials[index].color === "#030605" && board.lineMaterials[index].depthWrite === false, "Black painted line material");
});
for (const [distance, expected] of [[5,0], [25,1], [45,2]]) {
  board.lod.update(new Vector3(distance, 0, 0));
  assert(board.lod.active === expected, `Board LOD at ${distance}`);
  assert(board.lod.levels.filter((level) => level.object.visible).length === 1, "Only one board LOD level visible");
}
console.log(JSON.stringify({ test: "actual board LOD and layer order", distances: BOARD_LOD_DISTANCES, status: "passed" }));

const textures = {
  discLight: { userData: { bumpMap: {} } },
  discDark: { userData: { bumpMap: {} } },
};
  const resources = useMemo<DiscResources>(() => {
    const edge = new MeshPhysicalMaterial({
      color: "#151a18",
      metalness: 0.02,
      roughness: 0.38,
      clearcoat: 0.28,
      clearcoatRoughness: 0.34,
      envMapIntensity: 0.65,
    });
    const light = new MeshPhysicalMaterial({
      map: textures.discLight,
      bumpMap: textures.discLight.userData.bumpMap,
      bumpScale: 0.0045,
      color: "#ffffff",
      roughness: 0.32,
      metalness: 0.02,
      clearcoat: 0.48,
      clearcoatRoughness: 0.28,
      envMapIntensity: 0.85,
    });
    const dark = new MeshPhysicalMaterial({
      map: textures.discDark,
      bumpMap: textures.discDark.userData.bumpMap,
      bumpScale: 0.0045,
      color: "#ffffff",
      roughness: 0.34,
      metalness: 0.04,
      clearcoat: 0.42,
      clearcoatRoughness: 0.3,
      envMapIntensity: 0.75,
    });
    return { geometries: createDiscGeometries(), materials: [edge, light, dark] };
  }, [textures]);

  const markerResources = useMemo<{ move: MarkerResources; intersection: MarkerResources }>(() => {
    const moveMaterial = new MeshPhysicalMaterial({
      color: "#c7d8cc",
      roughness: 0.2,
      metalness: 0,
      clearcoat: 0.95,
      clearcoatRoughness: 0.12,
      envMapIntensity: 1.15,
      transparent: false,
    });
    const moveActiveMaterial = new MeshPhysicalMaterial({
      color: "#f4fff6",
      roughness: 0.16,
      metalness: 0,
      clearcoat: 1,
      clearcoatRoughness: 0.08,
      envMapIntensity: 1.25,
      transparent: false,
    });
    const intersectionMaterial = new MeshPhysicalMaterial({
      color: "#101a15",
      roughness: 0.2,
      metalness: 0,
      clearcoat: 0.95,
      clearcoatRoughness: 0.12,
      envMapIntensity: 1.1,
      transparent: false,
    });
    return {
      move: {
        geometries: createMarkerGeometries(0.072, 0.028),
        material: moveMaterial,
        activeMaterial: moveActiveMaterial,
      },
      intersection: {
        geometries: createMarkerGeometries(0.058, 0.024),
        material: intersectionMaterial,
      },
    };
  }, []);


assert(resources.geometries.high.segments === 96 && resources.materials.length === 3, "Current disc resources");
assert(resources.materials[1].clearcoat === 0.48 && resources.materials[2].clearcoat === 0.42, "Satin reversible disc faces without chrome reflections");
assert(markerResources.move.material.clearcoat >= 0.95 && markerResources.move.material.transparent === false, "Solid move-marker plastic");
assert(markerResources.move.activeMaterial.clearcoat === 1 && markerResources.move.activeMaterial.transparent === false, "Solid active-marker plastic");
assert(markerResources.intersection.material.clearcoat >= 0.95 && markerResources.intersection.material.transparent === false, "Solid intersection-marker plastic");
assert(markerResources.move.geometries.high.segments === 32 && markerResources.intersection.geometries.high.segments === 32, "Current marker geometry resources");
console.log(JSON.stringify({ test: "current production materials", discClearcoats: [0.48,0.42], markerClearcoats: [0.95,1,0.95], status: "passed" }));
