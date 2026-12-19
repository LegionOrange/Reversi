import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { createContext, runInContext } from "node:vm";

const canvases = [];
class FakeContext {
  constructor() {
    this.strokeCalls = 0;
    this.fillCalls = 0;
    this.curveCalls = 0;
    this.putImageDataCalls = 0;
    this.globalAlpha = 1;
    this.strokes = [];
    this.current = {};
  }
  createImageData(width, height) { return { width, height, data: new Uint8ClampedArray(width * height * 4) }; }
  putImageData(image) { this.image = image; this.putImageDataCalls += 1; }
  fillRect() { this.fillCalls += 1; }
  beginPath() { this.current = {}; }
  moveTo(x, y) { this.current.start = [x, y]; }
  lineTo(x, y) { this.current.end = [x, y]; }
  quadraticCurveTo(cx, cy, x, y) {
    this.current.control = [cx, cy];
    this.current.end = [x, y];
    this.curveCalls += 1;
  }
  stroke() {
    this.strokeCalls += 1;
    this.strokes.push({
      start: this.current.start,
      end: this.current.end,
      alpha: this.globalAlpha,
      width: this.lineWidth,
      style: this.strokeStyle,
    });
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
const texture = sandbox.createFeltTexture("#0a5c3c", "#063d2a", "#2c7a55", 131);
assert(canvases.length === 2, "Color and shared height/roughness canvases");
const size = canvases[0].width;
assert(size === 2048 && canvases[1].width === 2048, "One 2048 texture spans the board");
assert(canvases[0].context.putImageDataCalls === 1 && canvases[1].context.putImageDataCalls === 1, "Pixel grain written to both maps");
const colorData = canvases[0].context.image.data;
const heightData = canvases[1].context.image.data;
assert(colorData.length === 2048 * 2048 * 4 && heightData.length === colorData.length, "Full pixel buffers");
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
assert(heightMax - heightMin > 35, `Meaningful bump variation: ${heightMax - heightMin}`);
assert(heightMean > 210 && heightMean < 240, `Shared detail map remains matte: ${heightMean}`);

for (const canvas of canvases) {
  assert(canvas.context.strokeCalls === 114000, "96000 short and 18000 long curved fibers");
  assert(canvas.context.curveCalls === 114000, "Curved fiber count");
  assert(canvas.context.fillCalls === 24001, "Base fill and 24000 fiber knots");
  assert(canvas.context.lineCap === "round", "Soft fiber endpoints");
}
const strokes = canvases[0].context.strokes;
const lengthOf = (stroke) => Math.hypot(stroke.end[0] - stroke.start[0], stroke.end[1] - stroke.start[1]);
const shortStrokes = strokes.slice(0, 96000);
const longStrokes = strokes.slice(96000);
const maxShortLength = shortStrokes.reduce((longest, stroke) => Math.max(longest, lengthOf(stroke)), 0);
const longLengths = longStrokes.map(lengthOf);
const maxLongLength = Math.max(...longLengths);
const minLongLength = Math.min(...longLengths);
assert(maxShortLength < 7, "The micro layer remains short");
assert(minLongLength >= 4.999 && maxLongLength <= 18.001 && maxLongLength > 12, "A separate meso fiber layer is visible at mobile distance");
const bins = new Set(strokes.map((stroke) => {
  const angle = Math.atan2(stroke.end[1] - stroke.start[1], stroke.end[0] - stroke.start[0]);
  const normalized = ((angle % Math.PI) + Math.PI) % Math.PI;
  return Math.min(11, Math.floor((normalized / Math.PI) * 12));
}));
assert(bins.size === 12, "Random fiber orientations rather than a woven grid");
assert(new Set(strokes.map((stroke) => stroke.style)).size >= 2, "Light and dark fibers");
assert(texture.repeat.x === 1 && texture.repeat.y === 1 && texture.userData.bumpMap.repeat.x === 1 && texture.userData.bumpMap.repeat.y === 1, "No color or detail repetition");
assert(texture.wrapS === "clamp" && texture.wrapT === "clamp" && texture.userData.bumpMap.wrapS === "clamp" && texture.userData.bumpMap.wrapT === "clamp", "Clamped board edges");
assert(texture.anisotropy === 16 && texture.userData.bumpMap.anisotropy === 16, "Close-angle anisotropy");
assert(texture.userData.roughnessMap === texture.userData.bumpMap, "One shared detail texture supplies bump and roughness without extra GPU memory");
console.log(JSON.stringify({
  test: "production non-repeating felt texture",
  size,
  shortFibers: shortStrokes.length,
  longFibers: longStrokes.length,
  knots: 24000,
  colorRange: max - min,
  colorVariance: variance,
  heightRange: heightMax - heightMin,
  heightMean,
  orientationBins: bins.size,
  maxShortLength,
  minLongLength,
  maxLongLength,
  uniqueSquareMeans,
  squareMeanStdDev,
  repeat: 1,
  wrapping: "clamp",
  status: "passed",
}));
