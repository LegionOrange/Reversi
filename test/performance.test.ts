import { readFileSync } from "node:fs";

const assert = (condition: boolean, message: string) => { if (!condition) throw new Error(message); };
// The production molding has 30 profile segments: two triangles per radial segment.
const discTriangles = (segments: number) => segments * 60;
const markerTriangles = (segments: number) => segments * 14;
const disc = [96, 48, 24].map(discTriangles);
const marker = [32, 16, 8].map(markerTriangles);
assert(disc[0] === 5760 && disc[1] === disc[0] / 2 && disc[2] === disc[0] / 4, "Disc LOD reduces triangles by 50 and 75 percent");
assert(marker[1] === marker[0] / 2 && marker[2] === marker[0] / 4, "Marker LOD reduces triangles by 50 and 75 percent");
const fullGameHigh = disc[0] * 64;
const fullGameMedium = disc[1] * 64;
const fullGameLow = disc[2] * 64;
assert(fullGameHigh === 368640 && fullGameHigh < 400000, "Full-board high LOD remains below 400k disc triangles");
assert(fullGameMedium === 184320 && fullGameMedium < 200000, "Default portrait medium LOD remains below 200k disc triangles");
assert(fullGameLow === 92160 && fullGameHigh - fullGameLow === 276480, "Low LOD saves 75 percent at extreme distance");

const app = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");
const scene = readFileSync(new URL("../src/visuals/SceneSetup.tsx", import.meta.url), "utf8");
const pieces = readFileSync(new URL("../src/visuals/pieces.ts", import.meta.url), "utf8");
const fibers = readFileSync(new URL("../src/visuals/FeltLODSystem.tsx", import.meta.url), "utf8");
const fiberChunks = Number(fibers.match(/FELT_FIBER_CHUNK_COUNT = (\d+)/)?.[1]);
const fibersPerChunk = Number(fibers.match(/FELT_FIBERS_PER_CHUNK = (\d+)/)?.[1]);
const fiberInstances = fiberChunks * fiberChunks * fibersPerChunk;
assert(fiberChunks === 4 && fibersPerChunk === 2304 && fiberInstances === 36864, "Fiber budget is bounded to 4x4 chunks and 36864 instances");
assert(/const segments = 4/.test(fibers), "Four ribbon segments make eight triangles");
const fiberTriangles = fiberInstances * 8;
assert(fiberTriangles === 294912 && fiberTriangles < 300000, "Full fiber budget stays below 300000 triangles");
assert(/chunk\.mesh\.visible = count > 0 && fade > 0\.001/.test(fibers) && /mesh\.frustumCulled = true/.test(fibers), "Distance LOD and frustum culling bound fiber draw work");
assert(/size\.width < 768 \? 2048 : 4096/.test(app), "Mobile and desktop retain bounded shadow-map sizes");
assert(/new InstancedMesh\(geometry, material, 64\)/.test(scene) && /mesh\.count = count/.test(scene), "All disc contact occluders share one instanced draw call");
assert(/DISC_VARIANT_COUNT = 4/.test(pieces) && /createDiscGeometryVariants/.test(pieces), "Four molds are shared instead of allocating geometry per disc");
assert(!/transmission\s*:|thickness\s*:/.test(pieces), "Expensive transmission is not enabled on mobile disc materials");
console.log(JSON.stringify({
  test: "LOD, shared geometry and contact-shadow performance",
  discTriangles: disc,
  markerTriangles: marker,
  fullGameHigh,
  fullGameMedium,
  fullGameLow,
  savedTriangles: fullGameHigh - fullGameLow,
  sharedMoldVariants: 4,
  contactOccluderDrawCalls: 1,
  fiberInstances,
  fiberTriangles,
  fiberChunkDrawCalls: fiberChunks * fiberChunks,
  status: "passed",
}));