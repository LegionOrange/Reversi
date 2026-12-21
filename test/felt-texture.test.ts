import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import test from "node:test";
import { createContext, runInContext } from "node:vm";

class CanvasTexture {
  canvas: unknown;
  wrapS = "";
  wrapT = "";
  repeat = { x: 1, y: 1, set(x: number, y: number) { this.x = x; this.y = y; } };
  anisotropy = 0;
  generateMipmaps = false;
  minFilter = "";
  needsUpdate = false;
  colorSpace = "";

  constructor(canvas: unknown) {
    this.canvas = canvas;
  }
}

class MeshStandardMaterial {
  constructor(parameters: Record<string, unknown>) {
    Object.assign(this, parameters);
  }
}
class MeshPhysicalMaterial extends MeshStandardMaterial {}

function createCanvasContext(canvas: unknown) {
  return {
    canvas,
    images: [] as any[],
    strokes: [] as any[],
    currentPoints: [] as { x: number; y: number }[],
    lineWidth: 1,
    strokeStyle: "",
    createImageData(width: number, height: number) {
      return { width, height, data: new Uint8ClampedArray(width * height * 4) };
    },
    putImageData(image: unknown, x: number, y: number) {
      this.images.push({ image, x, y });
    },
    beginPath() {
      this.currentPoints = [];
    },
    moveTo(x: number, y: number) {
      this.currentPoints.push({ x, y });
    },
    lineTo(x: number, y: number) {
      this.currentPoints.push({ x, y });
    },
    stroke() {
      this.strokes.push({
        points: this.currentPoints.map((point) => ({ ...point })),
        style: this.strokeStyle,
        lineWidth: this.lineWidth,
      });
    },
  };
}

const canvases: { canvas: any; context: any }[] = [];
const document = {
  createElement(tag: string) {
    assert.equal(tag, "canvas");
    const canvas: any = { width: 0, height: 0 };
    const context = createCanvasContext(canvas);
    canvas.getContext = (kind: string) => kind === "2d" ? context : null;
    canvases.push({ canvas, context });
    return canvas;
  },
};

const moduleSource = readFileSync(new URL("../src/visuals/felt.ts", import.meta.url), "utf8")
  .replace(/^import[\s\S]*?from\s*["'][^"']+["'];\s*/gm, "")
  .replaceAll("export ", "");
const sandbox: Record<string, unknown> = {
  document,
  CanvasTexture,
  MeshStandardMaterial,
  MeshPhysicalMaterial,
  RepeatWrapping: "repeat",
  SRGBColorSpace: "srgb",
  NoColorSpace: "linear",
  LinearMipmapLinearFilter: "linear-mipmap-linear",
};
createContext(sandbox);
runInContext(`${stripTypeScriptTypes(moduleSource, { mode: "transform" })}\nthis.api = {
  NAP, FELT_TEXTURE_SIZE, FELT_TEXTURE_REPEAT, FELT_FIBER_COUNT,
  createFeltTextures, configureFeltTextures, createFeltMaterial,
};`, sandbox);
const api = (sandbox as unknown as { api: any }).api;

test("runtime napped cloth draws the example fibers with deterministic 45 degree nap", () => {
  assert.equal(api.NAP, Math.PI * 0.25);
  assert.equal(api.FELT_TEXTURE_SIZE, 512);
  assert.equal(api.FELT_TEXTURE_REPEAT, 8);
  assert.equal(api.FELT_FIBER_COUNT, 12000);

  const first = api.createFeltTextures(32, 8);
  assert.equal(canvases.length, 3);
  const [color, bump, rough] = canvases;
  assert.equal(color.canvas.width, 32);
  assert.equal(color.canvas.height, 32);
  assert.equal(first.albedo.canvas, color.canvas);
  assert.equal(first.bump.canvas, bump.canvas);
  assert.equal(first.roughness.canvas, rough.canvas);

  for (const texture of Object.values(first) as any[]) {
    assert.equal(texture.wrapS, "repeat");
    assert.equal(texture.wrapT, "repeat");
    assert.equal(texture.repeat.x, 8);
    assert.equal(texture.repeat.y, 8);
    assert.equal(texture.anisotropy, 8);
    assert.equal(texture.generateMipmaps, true);
    assert.equal(texture.minFilter, "linear-mipmap-linear");
    assert.equal(texture.needsUpdate, true);
  }
  assert.equal(first.albedo.colorSpace, "srgb");
  assert.equal(first.bump.colorSpace, "linear");
  assert.equal(first.roughness.colorSpace, "linear");

  const colorPixels = color.context.images[0].image.data as Uint8ClampedArray;
  const bumpPixels = bump.context.images[0].image.data as Uint8ClampedArray;
  const roughPixels = rough.context.images[0].image.data as Uint8ClampedArray;
  assert.equal(colorPixels.length, 32 * 32 * 4);
  for (let index = 0; index < colorPixels.length; index += 4) {
    assert.equal(colorPixels[index + 3], 255);
    assert.equal(bumpPixels[index + 3], 255);
    assert.equal(roughPixels[index + 3], 255);
    assert(colorPixels[index + 1] > colorPixels[index], "The base remains billiard green");
    assert(roughPixels[index] >= 210 && roughPixels[index] <= 255, "Example roughness range");
  }

  assert.equal(color.context.strokes.length, 12000);
  assert.equal(bump.context.strokes.length, 12000);
  assert.equal(rough.context.strokes.length, 0);
  let directed = 0;
  for (let index = 0; index < color.context.strokes.length; index += 1) {
    const colorStroke = color.context.strokes[index];
    const bumpStroke = bump.context.strokes[index];
    assert.deepEqual(colorStroke.points, bumpStroke.points, "Color and bump share every fiber");
    const [start, end] = colorStroke.points;
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const length = Math.hypot(dx, dy);
    assert(length >= 1.5 - 1e-9 && length <= 5 + 1e-9, "Example fiber length");
    const angle = Math.atan2(dy, dx);
    const delta = Math.atan2(Math.sin(angle - api.NAP), Math.cos(angle - api.NAP));
    if (Math.abs(delta) <= 0.6000001) directed += 1;
  }
  assert(directed / 12000 > 0.78 && directed < 12000, "80 percent follow nap and 20 percent are random");

  const second = api.createFeltTextures(32, 8);
  assert.equal(canvases.length, 6);
  assert.deepEqual(
    Array.from(canvases[3].context.images[0].image.data as Uint8ClampedArray),
    Array.from(colorPixels),
    "A fixed seed makes captures reproducible",
  );
  assert.deepEqual(canvases[3].context.strokes.slice(0, 25), color.context.strokes.slice(0, 25));
  assert.equal(second.albedo.repeat.x, 8);

  console.log(JSON.stringify({
    test: "runtime napped cloth",
    size: api.FELT_TEXTURE_SIZE,
    repeat: api.FELT_TEXTURE_REPEAT,
    fibers: api.FELT_FIBER_COUNT,
    directedRatio: directed / 12000,
    deterministic: true,
    status: "passed",
  }));
});

test("napped cloth material uses example bump, roughness and velvet sheen", () => {
  const textures = {
    albedo: { name: "albedo" },
    bump: { name: "bump" },
    roughness: { name: "roughness" },
  };
  const high = api.createFeltMaterial(textures, "high");
  const medium = api.createFeltMaterial(textures, "medium");
  const low = api.createFeltMaterial(textures, "low");
  assert(high instanceof MeshPhysicalMaterial);
  assert(medium instanceof MeshPhysicalMaterial);
  assert(low instanceof MeshStandardMaterial && !(low instanceof MeshPhysicalMaterial));

  for (const material of [high, medium, low]) {
    assert.equal(material.map, textures.albedo);
    assert.equal(material.bumpMap, textures.bump);
    assert.equal(material.roughnessMap, textures.roughness);
    assert.equal(material.bumpScale, 0.015);
    assert.equal(material.roughness, 1);
    assert.equal(material.metalness, 0);
    assert.equal(material.envMapIntensity, 0);
    assert.equal(material.normalMap, undefined);
  }
  assert.equal(high.sheen, 1.0);
  assert.equal(medium.sheen, 0.76);
  assert.equal(high.sheenColor, "#52c478");
  assert.equal(high.sheenRoughness, 0.65);
  assert.equal(high.clearcoat, 0);
  assert.equal(low.sheen, undefined);

  const adjusted = api.createFeltMaterial(textures, "high", { bump: 2, sheen: 0.5 });
  assert.equal(adjusted.bumpScale, 0.03);
  assert.equal(adjusted.sheen, 0.5);
});
