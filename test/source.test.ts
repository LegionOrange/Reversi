import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const app = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");
const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");
const felt = app.slice(app.indexOf("function createFeltTexture"), app.indexOf("function getCameraPose"));
const plastic = app.slice(app.indexOf("function createPlasticTexture"), app.indexOf("function createFeltTexture"));
const discMaterials = app.slice(app.indexOf("const resources = useMemo<DiscResources>"), app.indexOf("const markerResources"));
const markerMaterials = app.slice(app.indexOf("const markerResources"), app.indexOf("const frameMaterial"));

function between(startMarker: string, endMarker: string) {
  const start = app.indexOf(startMarker);
  const end = app.indexOf(endMarker, start + startMarker.length);
  assert.ok(start >= 0 && end > start, `Missing source region ${startMarker}`);
  return app.slice(start, end);
}

test("public name is Reversi everywhere", () => {
  assert.doesNotMatch(app, /Ateljé|atelje/i);
  assert.match(html, /<title>Reversi<\/title>/);
  assert.match(html, /lang="sv"/);
  assert.match(readme, /^# Reversi$/m);
});

test("first-move lifecycle cannot call LOD dispose", () => {
  assert.doesNotMatch(app, /\blod\.dispose\s*\(/);
  assert.doesNotMatch(app, /\bmarker\.dispose\s*\(/);
  assert.match(app, /Object\.values\(resources\.geometries\)[\s\S]*?\.dispose\(\)/);
  assert.match(app, /resources\.materials\.forEach\(\(material\) => material\.dispose\(\)\)/);
});

test("felt is continuous, non-repeating and textured at mobile LODs", () => {
  assert.match(felt, /const size = 1024;/);
  assert.match(felt, /for \(let i = 0; i < 18000; i \+= 1\)/);
  assert.match(felt, /for \(let i = 0; i < 5000; i \+= 1\)/);
  assert.match(felt, /texture\.repeat\.set\(1, 1\)/);
  assert.match(felt, /normalMap\.repeat\.set\(1, 1\)/);
  assert.match(felt, /roughnessMap\.repeat\.set\(1, 1\)/);
  assert.match(felt, /const drawFiber =/);
  assert.match(felt, /texture\.userData\.roughnessMap = roughnessMap/);
  assert.match(felt, /texture\.userData\.normalMap = normalMap/);
  assert.match(felt, /ClampToEdgeWrapping/);
  assert.doesNotMatch(felt, /repeat\.set\(4, 4\)/);
  assert.match(app, /new BoxGeometry\(8, 0\.12, 8\)/);
  assert.doesNotMatch(app, /ringGeometry|circleGeometry|RingGeometry|CircleGeometry/);
  const board = between("function createBoardLod", "const FeltBoard");
  assert.match(board, /normalMap,/);
  assert.match(board, /roughnessMap: detailMap/);
  assert.match(board, /normalScale: new Vector2\(detail === "high" \? 0\.85 : 0\.65/);
  assert.match(board, /const lowMaterial = new MeshStandardMaterial\(\{[\s\S]*?map: green/);
});

test("plastic uses microstructure and dielectric satin reflections instead of scratches and chrome", () => {
  assert.match(plastic, /roughnessCanvas/);
  assert.match(plastic, /texture\.userData\.roughnessMap = roughnessMap/);
  assert.doesNotMatch(plastic, /quadraticCurveTo|context\.stroke\(/);
  const light = discMaterials.slice(discMaterials.indexOf("const light ="), discMaterials.indexOf("const dark ="));
  const dark = discMaterials.slice(discMaterials.indexOf("const dark ="));
  assert.match(light, /roughnessMap: textures\.discLight\.userData\.roughnessMap/);
  assert.match(light, /bumpScale: 0\.012/);
  assert.match(light, /roughness: 0\.58/);
  assert.match(light, /metalness: 0/);
  assert.match(light, /clearcoat: 0\.1/);
  assert.match(light, /clearcoatRoughness: 0\.58/);
  assert.match(light, /envMapIntensity: 0\.42/);
  assert.match(light, /ior: 1\.46/);
  assert.match(dark, /roughnessMap: textures\.discDark\.userData\.roughnessMap/);
  assert.match(dark, /roughness: 0\.56/);
  assert.match(dark, /metalness: 0/);
  assert.match(dark, /clearcoat: 0\.12/);
  assert.match(dark, /envMapIntensity: 0\.38/);
  assert.match(discMaterials, /darkMaterials: \[edgeDark, light, dark\]/);
  assert.match(discMaterials, /const edgeLight = new MeshPhysicalMaterial/);
  assert.match(discMaterials, /const edgeDark = new MeshPhysicalMaterial/);
  assert.match(markerMaterials, /clearcoat: 0\.32/);
  assert.match(markerMaterials, /clearcoat: 0\.42/);
  assert.match(markerMaterials, /clearcoat: 0\.3/);
  assert.doesNotMatch(markerMaterials, /clearcoat: 0\.95|clearcoat: 1,/);
});

test("portrait LOD distances preserve detail and shared maps are disposed once", () => {
  assert.match(app, /const BOARD_LOD_DISTANCES = \[0, 34, 58\] as const/);
  assert.match(app, /const DISC_LOD_DISTANCES = \[0, 26, 46\] as const/);
  assert.match(app, /const MARKER_LOD_DISTANCES = \[0, 22, 40\] as const/);
  assert.match(app, /const maps = new Set\(\[texture\.userData\.bumpMap, texture\.userData\.roughnessMap, texture\.userData\.normalMap\]\.filter\(Boolean\)\)/);
  assert.match(app, /maps\.forEach\(\(map\) => map\.dispose\(\)\)/);
});

test("photorealistic materials use supported soft shadows and closer contact", () => {
  assert.match(app, /PCFShadowMap/);
  assert.doesNotMatch(app, /PCFSoftShadowMap/);
  assert.match(app, /shadow-radius=\{4\}/);
  assert.match(app, /shadow-normalBias=\{0\.006\}/);
  assert.doesNotMatch(app, /<pointLight/);
});

test("previous PWA is linked to its verified archive", () => {
  assert.match(readme, /archive\/pre-react-main/);
  assert.match(readme, /e4f53a24122eac2d9ab02ab29fa53ccda208a686/);
});
