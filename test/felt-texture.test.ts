
const canvases = [];
class FakeContext {
  constructor() { this.strokeCalls = 0; this.fillCalls = 0; this.curveCalls = 0; this.putImageDataCalls = 0; this.globalAlpha = 1; this.strokes = []; this.current = {}; }
  createImageData(width, height) { return { width, height, data: new Uint8ClampedArray(width * height * 4) }; }
  putImageData(image) { this.image = image; this.putImageDataCalls += 1; }
  fillRect() { this.fillCalls += 1; }
  beginPath() { this.current = {}; }
  moveTo(x, y) { this.current.start = [x, y]; }
  lineTo(x, y) { this.current.end = [x, y]; }
  quadraticCurveTo(cx, cy, x, y) { this.current.control = [cx, cy]; this.current.end = [x, y]; this.curveCalls += 1; }
  stroke() {
    this.strokeCalls += 1;
    this.strokes.push({ start: this.current.start, end: this.current.end, alpha: this.globalAlpha, width: this.lineWidth, style: this.strokeStyle });
  }
}
class FakeCanvas {
  constructor() { this.width = 0; this.height = 0; this.context = new FakeContext(); canvases.push(this); }
  getContext() { return this.context; }
}
const document = { createElement: () => new FakeCanvas() };
class CanvasTexture {
  constructor(canvas) {
    this.canvas = canvas; this.userData = {};
    this.repeat = { x: 1, y: 1, set(x, y) { this.x = x; this.y = y; } };
  }
}
const RepeatWrapping = "repeat";
const ClampToEdgeWrapping = "clamp";
const SRGBColorSpace = "srgb";
function createFeltTexture(base: string, dark: string, light: string, seed: number) {
  const size = 2048;
  const macroSize = 256;
  const canvas = document.createElement("canvas");
  const heightCanvas = document.createElement("canvas");
  canvas.width = canvas.height = heightCanvas.width = heightCanvas.height = size;
  const context = canvas.getContext("2d")!;
  const heightContext = heightCanvas.getContext("2d")!;
  let value = seed;
  const random = () => {
    value = (value * 16807) % 2147483647;
    return (value - 1) / 2147483646;
  };

  context.fillStyle = base;
  context.fillRect(0, 0, size, size);
  heightContext.fillStyle = "#808080";
  heightContext.fillRect(0, 0, size, size);

  // Icke-periodiskt makrolager som varierar över hela brädet utan synliga texturupprepningar.
  const hash = (x: number, y: number) => {
    let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 1442695041);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967295;
  };
  const fade = (t: number) => t * t * (3 - 2 * t);
  const noise = (x: number, y: number) => {
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const tx = fade(x - x0);
    const ty = fade(y - y0);
    const a = hash(x0, y0);
    const b = hash(x0 + 1, y0);
    const c = hash(x0, y0 + 1);
    const d = hash(x0 + 1, y0 + 1);
    const upper = a + (b - a) * tx;
    const lower = c + (d - c) * tx;
    return upper + (lower - upper) * ty;
  };
  const macro = new Float32Array(macroSize * macroSize);
  for (let y = 0; y < macroSize; y += 1) {
    for (let x = 0; x < macroSize; x += 1) {
      const u = x / (macroSize - 1);
      const v = y / (macroSize - 1);
      const warpX = noise(u * 3.1 + 11.7, v * 3.1 + 7.2) - 0.5;
      const warpY = noise(u * 3.1 + 31.4, v * 3.1 + 19.8) - 0.5;
      const broad = noise(u * 5.2 + warpX * 1.8 + 3.4, v * 5.2 + warpY * 1.8 + 9.1) * 0.58
        + noise(u * 11.7 + warpY + 17.3, v * 11.7 + warpX + 2.8) * 0.28
        + noise(u * 23.9 + 4.1, v * 23.9 + 8.6) * 0.14;
      macro[y * macroSize + x] = broad * 2 - 1;
    }
  }

  // Fin kornstruktur kombineras med mjuk makrovariation över hela den enda texturytan.
  const baseRgb = [1, 3, 5].map((start) => parseInt(base.slice(start, start + 2), 16));
  const colorImage = context.createImageData(size, size);
  const heightImage = heightContext.createImageData(size, size);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const offset = (y * size + x) * 4;
      const macroX = (x / (size - 1)) * (macroSize - 1);
      const macroY = (y / (size - 1)) * (macroSize - 1);
      const left = Math.floor(macroX);
      const top = Math.floor(macroY);
      const right = Math.min(macroSize - 1, left + 1);
      const bottom = Math.min(macroSize - 1, top + 1);
      const fx = macroX - left;
      const fy = macroY - top;
      const upper = macro[top * macroSize + left] * (1 - fx) + macro[top * macroSize + right] * fx;
      const lower = macro[bottom * macroSize + left] * (1 - fx) + macro[bottom * macroSize + right] * fx;
      const broad = upper + (lower - upper) * fy;
      const fine = random() - 0.5;
      const grain = fine * 20 + broad * 12;
      colorImage.data[offset] = Math.max(0, Math.min(255, baseRgb[0] + grain * 0.55));
      colorImage.data[offset + 1] = Math.max(0, Math.min(255, baseRgb[1] + grain));
      colorImage.data[offset + 2] = Math.max(0, Math.min(255, baseRgb[2] + grain * 0.8));
      colorImage.data[offset + 3] = 255;
      const height = 128 + fine * 54 + broad * 9;
      heightImage.data[offset] = height;
      heightImage.data[offset + 1] = height;
      heightImage.data[offset + 2] = height;
      heightImage.data[offset + 3] = 255;
    }
  }
  context.putImageData(colorImage, 0, 0);
  heightContext.putImageData(heightImage, 0, 0);

  // Korta fibrer i slumpmässiga riktningar ger en mjuk och naturlig närbild.
  for (let i = 0; i < 96000; i += 1) {
    const x = random() * size;
    const y = random() * size;
    const angle = random() * Math.PI;
    const length = 1.2 + random() * 4.8;
    const dx = Math.cos(angle) * length;
    const dy = Math.sin(angle) * length;
    const bend = (random() - 0.5) * 1.8;
    const controlX = x + dx * 0.5 - dy * bend * 0.08;
    const controlY = y + dy * 0.5 + dx * bend * 0.08;

    context.strokeStyle = i % 3 === 0 ? light : dark;
    context.globalAlpha = 0.08 + random() * 0.12;
    context.lineWidth = 0.25 + random() * 0.4;
    context.beginPath();
    context.moveTo(x, y);
    context.quadraticCurveTo(controlX, controlY, x + dx, y + dy);
    context.stroke();

    heightContext.strokeStyle = i % 2 === 0 ? "#5c5c5c" : "#a0a0a0";
    heightContext.globalAlpha = 0.12 + random() * 0.18;
    heightContext.lineWidth = 0.3 + random() * 0.4;
    heightContext.beginPath();
    heightContext.moveTo(x, y);
    heightContext.quadraticCurveTo(controlX, controlY, x + dx, y + dy);
    heightContext.stroke();
  }

  for (let i = 0; i < 24000; i += 1) {
    const x = random() * size;
    const y = random() * size;
    const width = 0.4 + random() * 0.9;
    const height = 0.4 + random() * 0.9;
    context.fillStyle = i % 2 === 0 ? light : dark;
    context.globalAlpha = 0.06 + random() * 0.12;
    context.fillRect(x, y, width, height);
    heightContext.fillStyle = i % 2 === 0 ? "#b0b0b0" : "#505050";
    heightContext.globalAlpha = 0.1 + random() * 0.16;
    heightContext.fillRect(x, y, width, height);
  }

  context.globalAlpha = 1;
  heightContext.globalAlpha = 1;
  const texture = new CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = ClampToEdgeWrapping;
  texture.repeat.set(1, 1);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 16;
  const bumpMap = new CanvasTexture(heightCanvas);
  bumpMap.wrapS = bumpMap.wrapT = ClampToEdgeWrapping;
  bumpMap.repeat.set(1, 1);
  bumpMap.anisotropy = 16;
  texture.userData.bumpMap = bumpMap;
  return texture;
}



const assert = (condition, message) => { if (!condition) throw new Error(message); };
const texture = createFeltTexture("#0a5c3c", "#063d2a", "#2c7a55", 131);
assert(canvases.length === 2, "Color and height canvases");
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
  min = Math.min(min, value); max = Math.max(max, value); sum += value; sumSq += value * value; count += 1;
}
const variance = sumSq / count - (sum / count) ** 2;
assert(max - min > 20 && variance > 15, `Visible fine grain: range ${max-min}, variance ${variance}`);
const squareMeans = squareSums.map((squareSum) => squareSum / (squareSize * squareSize));
const squareMean = squareMeans.reduce((total, value) => total + value, 0) / 64;
const squareMeanVariance = squareMeans.reduce((total, value) => total + (value - squareMean) ** 2, 0) / 64;
const squareMeanStdDev = Math.sqrt(squareMeanVariance);
const uniqueSquareMeans = new Set(squareMeans.map((value) => value.toFixed(3))).size;
assert(uniqueSquareMeans === 64, "Every board square has a distinct macro color average");
assert(squareMeanStdDev > 1.5, `Non-repeating macro variation between squares: ${squareMeanStdDev}`);
let heightMin = 255, heightMax = 0;
for (let index = 0; index < heightData.length; index += 4) { heightMin = Math.min(heightMin, heightData[index]); heightMax = Math.max(heightMax, heightData[index]); }
assert(heightMax - heightMin > 40, "Meaningful bump variation");
for (const canvas of canvases) {
  assert(canvas.context.strokeCalls === 96000, "Only short fibers, no woven grid strokes");
  assert(canvas.context.curveCalls === 96000, "Curved fiber count");
  assert(canvas.context.fillCalls === 24001, "Base fill and 24000 fiber knots");
}
const maxLength = canvases[0].context.strokes.reduce((longest, stroke) => Math.max(longest, Math.hypot(stroke.end[0] - stroke.start[0], stroke.end[1] - stroke.start[1])), 0);
assert(maxLength < 7, "No long horizontal or vertical weave lines");
const bins = new Set(canvases[0].context.strokes.map((stroke) => {
  const angle = Math.atan2(stroke.end[1] - stroke.start[1], stroke.end[0] - stroke.start[0]);
  const normalized = ((angle % Math.PI) + Math.PI) % Math.PI;
  return Math.min(11, Math.floor((normalized / Math.PI) * 12));
}));
assert(bins.size === 12, "Random fiber orientations");
assert(texture.repeat.x === 1 && texture.repeat.y === 1 && texture.userData.bumpMap.repeat.x === 1 && texture.userData.bumpMap.repeat.y === 1, "No color or bump repetition");
assert(texture.wrapS === "clamp" && texture.wrapT === "clamp" && texture.userData.bumpMap.wrapS === "clamp" && texture.userData.bumpMap.wrapT === "clamp", "Clamped board edges");
assert(texture.anisotropy === 16 && texture.userData.bumpMap.anisotropy === 16, "Close-angle anisotropy");
console.log(JSON.stringify({ test: "actual non-repeating felt texture", size, fibers: 96000, knots: 24000, colorRange: max-min, colorVariance: variance, heightRange: heightMax-heightMin, orientationBins: bins.size, maxLength, uniqueSquareMeans, squareMeanStdDev, repeat: 1, wrapping: "clamp", status: "passed" }));
