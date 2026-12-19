import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { createContext, runInContext } from "node:vm";

const canvases = [];
class FakeContext {
  constructor() {
    this.putImageDataCalls = 0;
    this.strokeCalls = 0;
    this.fillCalls = 0;
  }
  createImageData(width, height) { return { width, height, data: new Uint8ClampedArray(width * height * 4) }; }
  putImageData(image) { this.image = image; this.putImageDataCalls += 1; }
  stroke() { this.strokeCalls += 1; }
  fillRect() { this.fillCalls += 1; }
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
}
const document = { createElement: () => new FakeCanvas() };
const app = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");
const start = app.indexOf("function createPlasticTexture");
const end = app.indexOf("function createFeltTexture", start);
if (start < 0 || end < 0) throw new Error("Could not locate the production plastic texture");
const sandbox = { document, CanvasTexture, RepeatWrapping: "repeat", SRGBColorSpace: "srgb" };
createContext(sandbox);
runInContext(`${stripTypeScriptTypes(app.slice(start, end), { mode: "transform" })}\nthis.createPlasticTexture = createPlasticTexture;`, sandbox);

const assert = (condition, message) => { if (!condition) throw new Error(message); };
const lightA = sandbox.createPlasticTexture("#eef1ed", "#b8c0ba", "#ffffff", 149);
const lightB = sandbox.createPlasticTexture("#eef1ed", "#b8c0ba", "#ffffff", 149);
const dark = sandbox.createPlasticTexture("#171c1a", "#050807", "#3d4641", 151);
assert(canvases.length === 9, "Each plastic texture has color, height and roughness canvases");
for (const canvas of canvases) {
  assert(canvas.width === 256 && canvas.height === 256, "Compact 256 pixel plastic maps");
  assert(canvas.context.putImageDataCalls === 1, "Pixel-level microstructure");
  assert(canvas.context.strokeCalls === 0 && canvas.context.fillCalls === 0, "No metallic scratch or rectangle overlays");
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
  return { min, max, range: max - min, mean: sum / count };
}
const lightColor = stats(canvases[0].context.image.data, 1);
const darkColor = stats(canvases[6].context.image.data, 1);
const height = stats(canvases[1].context.image.data);
const roughness = stats(canvases[2].context.image.data);
assert(lightColor.mean > 220 && darkColor.mean < 40, "Light and dark plastic retain their base colors");
assert(lightColor.range >= 2 && lightColor.range <= 16, `Subtle color grain rather than dirty noise: ${lightColor.range}`);
assert(height.range > 20, `Microscopic orange-peel height variation: ${height.range}`);
assert(roughness.mean > 215 && roughness.mean < 235 && roughness.range > 10, `Satin roughness variation: ${roughness.mean}, ${roughness.range}`);
for (const texture of [lightA, lightB, dark]) {
  assert(texture.userData.bumpMap && texture.userData.roughnessMap, "Separate bump and roughness maps");
  assert(texture.userData.bumpMap !== texture.userData.roughnessMap, "Plastic height and roughness are independently controlled");
  assert(texture.wrapS === "repeat" && texture.wrapT === "repeat", "Repeat wrapping");
  assert(texture.anisotropy === 8 && texture.userData.bumpMap.anisotropy === 8 && texture.userData.roughnessMap.anisotropy === 8, "Anisotropic filtering");
}
console.log(JSON.stringify({
  test: "production injection-molded plastic textures",
  size: 256,
  mapsPerMaterial: 3,
  deterministic: true,
  scratches: 0,
  lightColorRange: lightColor.range,
  darkMean: darkColor.mean,
  heightRange: height.range,
  roughnessMean: roughness.mean,
  roughnessRange: roughness.range,
  status: "passed",
}));
