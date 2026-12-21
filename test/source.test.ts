import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const app = read("src/App.tsx");
const html = read("index.html");
const readme = read("README.md");
const packageJson = read("package.json");
const felt = read("src/visuals/felt.ts");
const plastic = read("src/visuals/plastic.ts");
const pieces = read("src/visuals/pieces.ts");
const scene = read("src/visuals/SceneSetup.tsx");
const debug = read("src/visuals/MaterialDebugPanel.tsx");
const capture = read(".github/preview/capture.mjs");
const workflow = read(".github/workflows/photorealism-preview.yml");

test("public name is Reversi everywhere", () => {
  assert.doesNotMatch(app, /Ateljé|atelje/i);
  assert.match(html, /<title>Reversi<\/title>/);
  assert.match(html, /lang="sv"/);
  assert.match(readme, /^# Reversi$/m);
});

test("first-move lifecycle cannot call LOD dispose and shared resources have distinct owners", () => {
  assert.doesNotMatch(app, /\blod\.dispose\s*\(/);
  assert.doesNotMatch(app, /\bmarker\.dispose\s*\(/);
  assert.match(app, /discGeometries\.forEach\(\(variant\)[\s\S]*?Object\.values\(variant\)\.forEach\(\(geometry\) => geometry\.dispose\(\)\)/);
  assert.match(app, /discMaterials\.materials\.forEach\(\(material\) => material\.dispose\(\)\)/);
  assert.match(app, /disposePlasticTexture\(discTextures\.discLight\)/);
  assert.match(app, /disposePlasticTexture\(discTextures\.discDark\)/);
  assert.match(app, /Object\.values\(felt\)\.forEach\(\(texture\) => texture\.dispose\(\)\)/);
  assert.match(app, /\}, \[discTextures\]\);/);
  assert.match(app, /\}, \[discMaterials\]\);/);
});

test("felt matches the supplied napped cloth example at every LOD", () => {
  assert.match(felt, /NAP = Math\.PI \* 0\.25/);
  assert.match(felt, /FELT_TEXTURE_SIZE = 512/);
  assert.match(felt, /FELT_TEXTURE_REPEAT = 8/);
  assert.match(felt, /FELT_FIBER_COUNT = 12000/);
  assert.match(felt, /random\(\) < 0\.8/);
  assert.match(felt, /NAP \+ \(random\(\) - 0\.5\) \* 1\.2/);
  assert.match(felt, /texture\.wrapS = RepeatWrapping/);
  assert.match(felt, /texture\.wrapT = RepeatWrapping/);
  assert.match(felt, /texture\.repeat\.set\(FELT_TEXTURE_REPEAT, FELT_TEXTURE_REPEAT\)/);
  assert.match(felt, /texture\.generateMipmaps = true/);
  assert.match(felt, /texture\.minFilter = LinearMipmapLinearFilter/);
  assert.match(felt, /textures\.albedo\.colorSpace = SRGBColorSpace/);
  assert.match(felt, /textures\.bump\.colorSpace = NoColorSpace/);
  assert.match(felt, /textures\.roughness\.colorSpace = NoColorSpace/);
  assert.match(felt, /bumpMap: textures\.bump/);
  assert.match(felt, /bumpScale: 0\.015 \* bumpMultiplier/);
  assert.match(felt, /roughnessMap: textures\.roughness/);
  assert.match(felt, /sheenColor: "#52c478"/);
  assert.match(felt, /sheenRoughness: 0\.65/);
  assert.match(felt, /clearcoat: 0/);
  assert.match(felt, /envMapIntensity: 0/);
  assert.doesNotMatch(app, /useTexture\(FELT_TEXTURE_URLS\)|felt-normal\.webp/);
  assert.ok(app.includes("createFeltTextures(512, Math.min(8, gl.capabilities.getMaxAnisotropy())"));
  assert.match(app, /<Suspense fallback=\{null\}>/);
  assert.match(app, /new BoxGeometry\(8, 0\.12, 8\)/);
  assert.match(app, /new CircleGeometry\(INTERSECTION_MARKER_RADIUS, 32\)/);
  assert.match(app, /createIntersectionMarkerMesh\(intersectionGeometry, lineMaterials\[index\]\)/);
  assert.match(app, /matrix\.setPosition\(x, GRID_LINE_Y, z\)/);
  assert.doesNotMatch(app, /IntersectionMarkers|intersection-plastic-marker/);
  assert.match(app, /createFeltMaterial\(felt, "high", settings\)/);
  assert.match(app, /createFeltMaterial\(felt, "medium", settings\)/);
  assert.match(app, /createFeltMaterial\(felt, "low", settings\)/);
});

test("legacy close-up fiber ribbons remain optional and are disabled for the example default", () => {
  assert.match(app, /import \{ FeltFiberLOD \} from "\.\/visuals\/FeltLODSystem"/);
  assert.match(app, /<FeltFiberLOD[\s\S]*?density=\{visualSettings\.fiberDensity\}[\s\S]*?distance=\{visualSettings\.fiberDistance\}/);
  assert.match(debug, /fiberDensity: 0/);
  assert.match(debug, /fiberDistance: 8/);
  assert.match(debug, /Fibrer · densitet/);
  assert.match(debug, /Fibrer · LOD-avstånd/);
});

test("plastic pieces use molded geometry, circular micro-wear and dielectric satin reflections", () => {
  assert.match(plastic, /export function createPlasticTexture/);
  assert.match(plastic, /new Path2D\(\)/);
  assert.match(plastic, /roughnessMap/);
  assert.match(plastic, /bumpMap/);
  assert.match(plastic, /albedo\.colorSpace = SRGBColorSpace/);
  assert.match(plastic, /bumpMap\.colorSpace = NoColorSpace/);
  assert.match(pieces, /export function createDiscProfile/);
  assert.match(pieces, /materials: \[edgeLight, light, dark, edgeDark\]/);
  assert.match(pieces, /for \(const materialIndex of \[2, 3, 0, 1\]\)/);
  assert.doesNotMatch(pieces, /darkMaterials|updateDiscMaterials/);
  assert.doesNotMatch(app, /darkMaterials|updateDiscMaterials/);
  assert.match(pieces, /new LatheGeometry\(points, segments\)/);
  assert.match(pieces, /applyArcLengthUVs\(geometry, points, segments\)/);
  assert.match(pieces, /smoothLatheNormals\(geometry, points, segments\)/);
  assert.match(pieces, /DISC_VARIANT_COUNT = 4/);
  assert.match(pieces, /roughness = settings\.roughness \?\? 0\.3/);
  assert.match(pieces, /clearcoat = settings\.clearcoat \?\? 0\.5/);
  assert.match(pieces, /clearcoatRoughness: 0\.24/);
  assert.match(pieces, /clearcoatRoughnessMap: texture\.userData\.roughnessMap/);
  assert.match(pieces, /metalness: 0/);
  assert.match(pieces, /export function discYaw/);
  assert.match(app, /#ebe7de/);
  assert.match(app, /#16171a/);
  assert.doesNotMatch(pieces, /transmission\s*:|thickness\s*:/);
});

test("studio lighting, contact occlusion and debug controls are modular and query-only", () => {
  assert.match(scene, /<Environment resolution=\{256\} frames=\{1\}>/);
  assert.match(scene, /<Lightformer/);
  assert.match(scene, /export function DiscContactShadows/);
  assert.match(scene, /new InstancedMesh\(geometry, material, 64\)/);
  assert.match(scene, /export function FeltEdgeOcclusion/);
  assert.match(scene, /edge \/ 0\.12/);
  assert.match(scene, /\* 0\.12;/);
  assert.match(scene, /roomBrightness = 1/);
  assert.match(debug, /roomBrightness: 1/);
  assert.match(app, /<StudioLighting\n\s*shadowMapSize=\{shadowMapSize\}\n\s*fillLight=\{visualSettings\.lightFill\}\n\s*roomBrightness=\{visualSettings\.roomBrightness\}\n\s*\/>/);
  assert.match(app, /<DiscContactShadows/);
  assert.match(app, /PCFShadowMap/);
  assert.doesNotMatch(app, /PCFSoftShadowMap/);
  assert.match(app, /ACESFilmicToneMapping/);
  assert.match(app, /new URLSearchParams\(window\.location\.search\)\.get\("debug"\) === "1"/);
  assert.match(debug, /type="range"/);
  assert.match(debug, /feltBump/);
  assert.match(debug, /plasticClearcoat/);
  assert.doesNotMatch(packageJson, /lil-gui/);
});

test("portrait LOD distances preserve detail and preview requires true macro captures", () => {
  assert.match(app, /const BOARD_LOD_DISTANCES = \[0, 34, 58\] as const/);
  assert.match(pieces, /const DISC_LOD_DISTANCES = \[0, 26, 46\] as const/);
  assert.match(pieces, /const MARKER_LOD_DISTANCES = \[0, 22, 40\] as const/);
  assert.match(capture, /capturing-macro/);
  assert.match(capture, /macroUrl\.searchParams\.set\('capture', 'macro'\)/);
  assert.match(capture, /capturing-disc-macro/);
  assert.match(capture, /discUrl\.searchParams\.set\('capture', 'disc'\)/);
  assert.match(app, /get\("capture"\) === "macro"/);
  assert.match(app, /get\("capture"\) === "disc"/);
  assert.match(capture, /macroScreenshot = `preview-\$\{target\.key\}-macro\.jpg`/);
  assert.match(capture, /discScreenshot = `preview-\$\{target\.key\}-disc\.jpg`/);
  assert.match(workflow, /Missing macro screenshot/);
  assert.match(workflow, /Missing disc macro screenshot/);
  assert.match(workflow, /Deliberately no GitHub Pages or other deployment step/);
});

test("previous PWA is linked to its verified archive", () => {
  assert.match(readme, /archive\/pre-react-main/);
  assert.match(readme, /e4f53a24122eac2d9ab02ab29fa53ccda208a686/);
});