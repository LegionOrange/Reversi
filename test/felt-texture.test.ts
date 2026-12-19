import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { createContext, runInContext } from "node:vm";

const canvases = [];
class FakeContext {
  constructor() {
    this.putImageDataCalls = 0;
  }
  createImageData(width, height) {
    return { width, height, data: new Uint8ClampedArray(width * height * 4) };
  }
  putImageData(image) {
    this.image = image;
    this.putImageDataCalls += 1;
  }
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
const document = { createElement: () => new FakeCanvas() };
class CanvasTexture {
  constructor(canvas) {
    this.canvas = canvas;
    this.userData = {};
    this.repeat = { x: 1, y: 1, set(x, y) { this.x = x; this.y = y; } };
  }
}

const app = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");
const start = app.indexOf("function createFeltTexture");
const end = app.indexOf("function getCameraPose", start);
if (start < 0 || end < 0) throw new Error("Could not locate the production felt texture");
const source = app.slice(start, end);
const sandbox = {
  document,
  CanvasTexture,
  RepeatWrapping: "repeat",
  ClampToEdgeWrapping: "clamp",
  SRGBColorSpace: "srgb",
};
createContext(sandbox);
runInContext(`${stripTypeScriptTypes(source, { mode: "transform" })}\nthis.createFeltTexture = createFeltTexture;`, sandbox);

const assert = (condition, message) => { if (!condition) throw new Error(message); };
const started = Date.now();
const texture = sandbox.createFeltTexture("#0a5c3c", "#063d2a", "#2c7a55", 131);
const elapsedMs = Date.now() - started;
assert(canvases.length === 3, "Color, height/roughness and normal canvases");
const [colorCanvas, heightCanvas, normalCanvas] = canvases;
const size = colorCanvas.width;
assert(size === 1024 && heightCanvas.width === size && normalCanvas.width === size, "One compact 1024 texture set spans the board");
for (const canvas of canvases) {
  assert(canvas.height === size, "Square texture maps");
  assert(canvas.context.putImageDataCalls === 1, "Each pixel buffer is uploaded once");
}
const colorData = colorCanvas.context.image.data;
const heightData = heightCanvas.context.image.data;
const normalData = normalCanvas.context.image.data;
assert(colorData.length === size * size * 4 && heightData.length === colorData.length && normalData.length === colorData.length, "Full pixel buffers");

const squareSize = size / 8;
const squareSums = new Array(64).fill(0);
let min = 255, max = 0, sum = 0, sumSq = 0, count = 0;
for (let index = 1; index < colorData.length; index += 4) {
  const value = colorData[index];
  const pixel = (index - 1) / 4;
  const x = pixel % size;
  const y = Math.floor(pixel / size);
  const square = Math.floor(y / squareSize) * 8 + Math.floor(x / squareSize);
  squareSums[square] += value;
  min = Math.min(min, value);
  max = Math.max(max, value);
  sum += value;
  sumSq += value * value;
  count += 1;
}
const variance = sumSq / count - (sum / count) ** 2;
assert(max - min > 20 && variance > 15, `Visible fine grain: range ${max - min}, variance ${variance}`);
const squareMeans = squareSums.map((squareSum) => squareSum / (squareSize * squareSize));
const squareMean = squareMeans.reduce((total, value) => total + value, 0) / 64;
const squareMeanVariance = squareMeans.reduce((total, value) => total + (value - squareMean) ** 2, 0) / 64;
const squareMeanStdDev = Math.sqrt(squareMeanVariance);
const uniqueSquareMeans = new Set(squareMeans.map((value) => value.toFixed(3))).size;
assert(uniqueSquareMeans === 64, "Every board square has a distinct macro color average");
assert(squareMeanStdDev > 1.5, `Non-repeating macro variation between squares: ${squareMeanStdDev}`);

let heightMin = 255, heightMax = 0, heightSum = 0, heightCount = 0;
for (let index = 0; index < heightData.length; index += 4) {
  const value = heightData[index];
  heightMin = Math.min(heightMin, value);
  heightMax = Math.max(heightMax, value);
  heightSum += value;
  heightCount += 1;
}
const heightMean = heightSum / heightCount;
assert(heightMax - heightMin > 35, `Meaningful fiber height variation: ${heightMax - heightMin}`);
assert(heightMean > 205 && heightMean < 240, `Shared detail map remains matte: ${heightMean}`);

let normalMin = 255, normalMax = 0, normalBlueSum = 0, normalCount = 0;
for (let index = 0; index < normalData.length; index += 4) {
  for (let channel = 0; channel < 2; channel += 1) {
    const value = normalData[index + channel];
    normalMin = Math.min(normalMin, value);
    normalMax = Math.max(normalMax, value);
  }
  normalBlueSum += normalData[index + 2];
  normalCount += 1;
}
const normalRange = normalMax - normalMin;
const normalBlueMean = normalBlueSum / normalCount;
assert(normalRange > 20, `Normal map contains actual fiber relief: ${normalRange}`);
assert(normalBlueMean > 180 && normalBlueMean <= 255, `Normal map retains upward-facing normals: ${normalBlueMean}`);

for (const map of [texture, texture.userData.roughnessMap, texture.userData.normalMap]) {
  assert(map.repeat.x === 1 && map.repeat.y === 1, "No color or detail repetition");
  assert(map.wrapS === "clamp" && map.wrapT === "clamp", "Clamped board edges");
  assert(map.anisotropy === 16, "Close-angle anisotropy");
}
assert(texture.userData.roughnessMap !== texture.userData.normalMap, "Independent roughness and normal textures");
assert(texture.colorSpace === "srgb", "Color texture uses sRGB");
console.log(JSON.stringify({
  test: "production non-repeating normal-mapped felt texture",
  size,
  shortFibers: 18000,
  longFibers: 5000,
  knots: 6000,
  colorRange: max - min,
  colorVariance: variance,
  heightRange: heightMax - heightMin,
  heightMean,
  normalRange,
  normalBlueMean,
  uniqueSquareMeans,
  squareMeanStdDev,
  elapsedMs,
  repeat: 1,
  wrapping: "clamp",
  status: "passed",
}));
