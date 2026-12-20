import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { createContext, runInContext } from "node:vm";

const canvases = [];
class Path2D {
  constructor() { this.commands = []; }
  moveTo(x, y) { this.commands.push(["move", x, y]); }
  lineTo(x, y) { this.commands.push(["line", x, y]); }
}
class FakeContext {
  constructor() {
    this.putImageDataCalls = 0;
    this.paths = [];
    this.rectangles = [];
  }
  createImageData(width, height) { return { width, height, data: new Uint8ClampedArray(width * height * 4) }; }
  putImageData(image) { this.image = image; this.putImageDataCalls += 1; }
  stroke(path) { this.paths.push(path); }
  fillRect(...args) { this.rectangles.push(args); }
}
class FakeCanvas {
  constructor() {
    this.width = 0;
    this.height = 0;
    this.context = new FakeContext();
    canvases.push(this);
  }
  getContext() { return this.context; }
}
class CanvasTexture {
  constructor(canvas) {
    this.canvas = canvas;
    this.userData = {};
    this.repeat = { x: 1, y: 1, set(x, y) { this.x = x; this.y = y; } };
  }
  dispose() { this.disposed = true; }
}

const document = { createElement: () => new FakeCanvas() };
const moduleSource = readFileSync(new URL("../src/visuals/plastic.ts", import.meta.url), "utf8");
const runtime = moduleSource
  .replace(/^import[\s\S]*?from\s*["'][^"']+["'];\s*/gm, "")
  .replaceAll("export ", "");
const sandbox = {
  document,
  Path2D,
  CanvasTexture,
  RepeatWrapping: "repeat",
  SRGBColorSpace: "srgb",
  NoColorSpace: "linear",
};
createContext(sandbox);
runInContext(`${stripTypeScriptTypes(runtime, { mode: "transform" })}\nthis.api = { createPlasticTexture, disposePlasticTexture };`, sandbox);
const { createPlasticTexture, disposePlasticTexture } = sandbox.api;

const assert = (condition, message) => { if (!condition) throw new Error(message); };
const close = (actual, expected, tolerance, message) => assert(Math.abs(actual - expected) <= tolerance, `${message}: ${actual} != ${expected}`);
const lightA = createPlasticTexture("#ebe7de", "#b8b0a2", "#fffaf0", 149, { size: 64, wear: 1 });
const lightB = createPlasticTexture("#ebe7de", "#b8b0a2", "#fffaf0", 149, { size: 64, wear: 1 });
const dark = createPlasticTexture("#16171a", "#08090b", "#34363a", 151, { size: 64, wear: 1 });
const unworn = createPlasticTexture("#ebe7de", "#b8b0a2", "#fffaf0", 149, { size: 64, wear: 0 });
assert(canvases.length === 12, "Each plastic material has independent color, height and roughness canvases");
for (const canvas of canvases) {
  assert(canvas.width === 64 && canvas.height === 64, "Requested power-of-two plastic map size");
  assert(canvas.context.putImageDataCalls === 1, "Pixel-level microstructure is written once");
}
for (let index = 0; index < 3; index += 1) {
  const a = canvases[index].context.image.data;
  const b = canvases[index + 3].context.image.data;
  assert(a.every((value, offset) => value === b[offset]), `Deterministic plastic map ${index}`);
}

function stats(data, channel = 0) {
  let min = 255, max = 0, sum = 0, count = 0;
  for (let index = channel; index < data.length; index += 4) {
    const value = data[index];
    min = Math.min(min, value);
    max = Math.max(max, value);
    sum += value;
    count += 1;
  }
  const mean = sum / count;
  let variance = 0;
  for (let index = channel; index < data.length; index += 4) variance += (data[index] - mean) ** 2;
  return { min, max, range: max - min, mean, std: Math.sqrt(variance / count) };
}
const lightColor = stats(canvases[0].context.image.data, 1);
const darkColor = stats(canvases[6].context.image.data, 1);
const height = stats(canvases[1].context.image.data);
const roughness = stats(canvases[2].context.image.data);
assert(lightColor.mean > 205 && lightColor.mean < 245, `Warm ivory retains its base color: ${lightColor.mean}`);
assert(darkColor.mean < 45, `Warm black avoids pure zero: ${darkColor.mean}`);
assert(lightColor.range >= 2 && lightColor.range <= 30, `Subtle color grain rather than dirty clouds: ${lightColor.range}`);
assert(height.range > 20, `Microscopic molding and wear height variation: ${height.range}`);
assert(roughness.mean > 205 && roughness.mean < 240 && roughness.range > 10, `Satin roughness variation: ${roughness.mean}, ${roughness.range}`);

for (const texture of [lightA, lightB, dark, unworn]) {
  assert(texture.userData.bumpMap && texture.userData.roughnessMap, "Separate bump and roughness maps");
  assert(texture.userData.bumpMap !== texture.userData.roughnessMap, "Plastic height and roughness are independently controlled");
  assert(texture.colorSpace === "srgb", "Albedo is sRGB");
  assert(texture.userData.bumpMap.colorSpace === "linear" && texture.userData.roughnessMap.colorSpace === "linear", "Data maps stay linear");
  for (const map of [texture, texture.userData.bumpMap, texture.userData.roughnessMap]) {
    assert(map.wrapS === "repeat" && map.wrapT === "repeat", "Repeat wrapping");
    assert(map.anisotropy === 8 && map.generateMipmaps === true, "Anisotropic filtering and mipmaps");
  }
}

// Lathe U runs around the disc. Mostly horizontal, slightly wavy UV strokes
// therefore become circular handling marks rather than brushed-metal lines.
const colorStrokes = canvases[0].context.paths;
assert(colorStrokes.length === 34, "Fine circular hairline scratches are present");
const firstPath = colorStrokes[0].commands;
const xs = firstPath.map((command) => command[1]);
const ys = firstPath.map((command) => command[2]);
assert(firstPath.length === 25 && Math.max(...xs) - Math.min(...xs) > 6, "A hairline follows the circumference");
assert(Math.max(...ys) - Math.min(...ys) < 4, "The circular hairline remains narrow and slightly wavy");
for (const index of [9, 10, 11]) {
  assert(canvases[index].context.paths.length === 0 && canvases[index].context.rectangles.length === 0, "Zero wear removes scratches and scuffs");
}
for (const index of [1, 2]) {
  assert(canvases[index].context.rectangles.length === 18, "Short equatorial mold scuffs are present");
  for (const rectangle of canvases[index].context.rectangles) {
    assert(rectangle[1] / 64 > 0.45 && rectangle[1] / 64 < 0.55, "Scuffs stay near the equator in lathe V coordinates");
  }
}

disposePlasticTexture(lightA);
assert(lightA.disposed && lightA.userData.bumpMap.disposed && lightA.userData.roughnessMap.disposed, "Disposal covers all three maps");
console.log(JSON.stringify({
  test: "production injection-molded plastic textures",
  size: 64,
  mapsPerMaterial: 3,
  deterministic: true,
  circularScratches: colorStrokes.length,
  equatorialScuffs: canvases[2].context.rectangles.length,
  lightColorMean: lightColor.mean,
  darkMean: darkColor.mean,
  heightRange: height.range,
  roughnessMean: roughness.mean,
  roughnessRange: roughness.range,
  status: "passed",
}));