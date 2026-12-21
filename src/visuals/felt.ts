import {
  CanvasTexture,
  LinearMipmapLinearFilter,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  NoColorSpace,
  RepeatWrapping,
  SRGBColorSpace,
} from "three";
import type { Texture } from "three";

export const NAP = Math.PI * 0.25;
export const FELT_TEXTURE_SIZE = 512;
export const FELT_TEXTURE_REPEAT = 8;
export const FELT_FIBER_COUNT = 12000;

const FELT_SEED = 20261221;
const DIAGNOSTIC_PARAMS = typeof window === "undefined" ? null : new URLSearchParams(window.location.search);
const CONTEXT_SETTINGS = DIAGNOSTIC_PARAMS?.has("cpu-canvas") ? { willReadFrequently: true } : undefined;

export type FeltTextureSet = {
  albedo: Texture;
  bump: Texture;
  roughness: Texture;
};

export type FeltDetail = "high" | "medium" | "low";
export type FeltMaterialSettings = {
  bump?: number;
  sheen?: number;
};

function createRandom(seed: number) {
  let value = seed >>> 0;
  return () => {
    value = (value + 0x6d2b79f5) >>> 0;
    let result = Math.imul(value ^ (value >>> 15), 1 | value);
    result = (result + Math.imul(result ^ (result >>> 7), 61 | result)) ^ result;
    return ((result ^ (result >>> 14)) >>> 0) / 4294967296;
  };
}

function createCanvas(size: number) {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  return canvas;
}

/** Share one physically scaled texture configuration across every board LOD. */
export function configureFeltTextures(textures: FeltTextureSet, anisotropy = 8): FeltTextureSet {
  for (const texture of Object.values(textures)) {
    texture.wrapS = RepeatWrapping;
    texture.wrapT = RepeatWrapping;
    texture.repeat.set(FELT_TEXTURE_REPEAT, FELT_TEXTURE_REPEAT);
    texture.anisotropy = anisotropy;
    texture.generateMipmaps = true;
    texture.minFilter = LinearMipmapLinearFilter;
    texture.needsUpdate = true;
  }
  textures.albedo.colorSpace = SRGBColorSpace;
  textures.bump.colorSpace = NoColorSpace;
  textures.roughness.colorSpace = NoColorSpace;
  return textures;
}

/**
 * Napped cloth from the supplied example: three runtime canvases, 12 000 short
 * fibers and a dominant 45 degree nap. A fixed seed keeps browser captures
 * reproducible without changing the example's distribution or visual model.
 */
export function createFeltTextures(size = FELT_TEXTURE_SIZE, maxAnisotropy = 8): FeltTextureSet {
  const colorCanvas = createCanvas(size);
  const bumpCanvas = createCanvas(size);
  const roughCanvas = createCanvas(size);
  const cCtx = colorCanvas.getContext("2d", CONTEXT_SETTINGS);
  const bCtx = bumpCanvas.getContext("2d", CONTEXT_SETTINGS);
  const rCtx = roughCanvas.getContext("2d", CONTEXT_SETTINGS);
  if (!cCtx || !bCtx || !rCtx) throw new Error("Canvas 2D är inte tillgängligt för napped cloth.");

  const cImg = cCtx.createImageData(size, size);
  const bImg = bCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const random = createRandom(FELT_SEED);

  for (let i = 0; i < size * size; i += 1) {
    const index = i * 4;
    const n = random();
    const fine = (random() - 0.5) * 0.4;

    cImg.data[index] = Math.max(0, Math.min(255, 10 + n * 18));
    cImg.data[index + 1] = Math.max(0, Math.min(255, 78 + n * 42 + fine * 20));
    cImg.data[index + 2] = Math.max(0, Math.min(255, 34 + n * 20));
    cImg.data[index + 3] = 255;

    const bumpValue = Math.floor(n * 255);
    bImg.data[index] = bImg.data[index + 1] = bImg.data[index + 2] = bumpValue;
    bImg.data[index + 3] = 255;

    const roughValue = Math.floor(210 + n * 45);
    rImg.data[index] = rImg.data[index + 1] = rImg.data[index + 2] = roughValue;
    rImg.data[index + 3] = 255;
  }

  cCtx.putImageData(cImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  cCtx.lineWidth = 1;
  bCtx.lineWidth = 1;
  for (let i = 0; i < FELT_FIBER_COUNT; i += 1) {
    const x = random() * size;
    const y = random() * size;
    const angle = random() < 0.8
      ? NAP + (random() - 0.5) * 1.2
      : random() * Math.PI * 2;
    const length = 1.5 + random() * 3.5;
    const x2 = x + Math.cos(angle) * length;
    const y2 = y + Math.sin(angle) * length;
    const brightness = random();

    cCtx.strokeStyle = brightness > 0.5
      ? `rgba(45, 145, 75, ${0.15 + random() * 0.25})`
      : `rgba(5, 45, 18, ${0.2 + random() * 0.25})`;
    cCtx.beginPath();
    cCtx.moveTo(x, y);
    cCtx.lineTo(x2, y2);
    cCtx.stroke();

    const bumpShade = Math.floor(brightness * 255);
    bCtx.strokeStyle = `rgba(${bumpShade}, ${bumpShade}, ${bumpShade}, 0.5)`;
    bCtx.beginPath();
    bCtx.moveTo(x, y);
    bCtx.lineTo(x2, y2);
    bCtx.stroke();
  }

  return configureFeltTextures({
    albedo: new CanvasTexture(colorCanvas),
    bump: new CanvasTexture(bumpCanvas),
    roughness: new CanvasTexture(roughCanvas),
  }, maxAnisotropy);
}

/** Wool is dielectric and rough. Sheen supplies the grazing-angle velvet nap. */
export function createFeltMaterial(
  textures: FeltTextureSet,
  detail: FeltDetail,
  settings: FeltMaterialSettings = {},
) {
  const bumpMultiplier = settings.bump ?? 1;
  const sheenMultiplier = settings.sheen ?? 1;
  const withoutTextures = DIAGNOSTIC_PARAMS?.has("no-textures") ?? false;
  const common = {
    ...(withoutTextures ? {} : { map: textures.albedo }),
    ...((withoutTextures || DIAGNOSTIC_PARAMS?.has("no-bump")) ? {} : {
      bumpMap: textures.bump,
      bumpScale: 0.015 * bumpMultiplier,
    }),
    ...((withoutTextures || DIAGNOSTIC_PARAMS?.has("no-roughness")) ? {} : { roughnessMap: textures.roughness }),
    color: "#ffffff",
    roughness: 1,
    metalness: 0,
    // The studio environment lights the pieces. The example cloth has no IBL.
    envMapIntensity: 0,
  };
  if (detail === "low") return new MeshStandardMaterial(common);

  return new MeshPhysicalMaterial({
    ...common,
    clearcoat: 0,
    sheen: (detail === "high" ? 1.0 : 0.76) * sheenMultiplier * (DIAGNOSTIC_PARAMS?.has("no-sheen") ? 0 : 1),
    sheenColor: "#52c478",
    sheenRoughness: 0.65,
  });
}
