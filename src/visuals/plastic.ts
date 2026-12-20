import {
  CanvasTexture,
  NoColorSpace,
  RepeatWrapping,
  SRGBColorSpace,
} from "three";
import type { Texture } from "three";

export type PlasticTexture = Texture & {
  userData: {
    bumpMap: Texture;
    roughnessMap: Texture;
  };
};

export type PlasticTextureOptions = {
  /** Multiplier for hairline scratches, handling smudges and edge scuffs. */
  wear?: number;
  /** Power-of-two canvas size. Disc faces use 512, small props can use 256. */
  size?: number;
};

type Rgb = [number, number, number];
type Smudge = { x: number; y: number; radius: number; strength: number };

function parseHex(color: string): Rgb {
  return [1, 3, 5].map((start) => Number.parseInt(color.slice(start, start + 2), 16)) as Rgb;
}

function createRandom(seed: number) {
  let value = seed >>> 0;
  return () => {
    value = (value + 0x6d2b79f5) >>> 0;
    let result = value;
    result = Math.imul(result ^ (result >>> 15), result | 1);
    result ^= result + Math.imul(result ^ (result >>> 7), result | 61);
    return ((result ^ (result >>> 14)) >>> 0) / 4294967296;
  };
}

function canvas2d(size: number) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas 2D är inte tillgängligt för plasttexturer.");
  return { canvas, context };
}

/**
 * Deterministic injection-molded ABS/thermoset maps. Lathe UVs run around the
 * circumference on U and along the molded profile on V, so slightly wavy
 * horizontal strokes become circular handling scratches on the disc faces.
 */
export function createPlasticTexture(
  base: string,
  dark: string,
  light: string,
  seed: number,
  options: PlasticTextureOptions = {},
): PlasticTexture {
  const size = options.size ?? 256;
  const wear = Math.max(0, options.wear ?? 1);
  const random = createRandom(seed);
  const colorTarget = canvas2d(size);
  const heightTarget = canvas2d(size);
  const roughnessTarget = canvas2d(size);
  const baseRgb = parseHex(base);
  const darkRgb = parseHex(dark);
  const lightRgb = parseHex(light);
  const colorImage = colorTarget.context.createImageData(size, size);
  const heightImage = heightTarget.context.createImageData(size, size);
  const roughnessImage = roughnessTarget.context.createImageData(size, size);
  const smudges: Smudge[] = Array.from({ length: 5 }, () => ({
    x: random() * size,
    y: random() * size,
    radius: size * (0.055 + random() * 0.075),
    strength: (0.35 + random() * 0.65) * wear,
  }));

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const offset = (y * size + x) * 4;
      const fine = random() - 0.5;
      const pit = random() > 0.994 ? (random() - 0.5) * 20 : 0;
      const orangePeel = Math.sin(x * 0.11 + Math.sin(y * 0.037) * 1.4)
        * Math.sin(y * 0.09 + Math.sin(x * 0.031) * 1.2);
      let smudge = 0;
      for (const spot of smudges) {
        const dx = (x - spot.x) / spot.radius;
        const dy = (y - spot.y) / spot.radius;
        const distanceSquared = dx * dx + dy * dy;
        if (distanceSquared < 5) smudge += Math.exp(-distanceSquared * 1.7) * spot.strength;
      }
      // A faint ridge pattern keeps the handling marks from becoming clouds.
      smudge *= 0.78 + 0.22 * Math.sin((x + y * 0.7) * 0.42);
      const grain = fine * 2.8 + orangePeel * 1.25 - smudge * 1.3;

      for (let channel = 0; channel < 3; channel += 1) {
        const tint = fine > 0
          ? (lightRgb[channel] - baseRgb[channel]) * fine * 0.08
          : (darkRgb[channel] - baseRgb[channel]) * -fine * 0.08;
        colorImage.data[offset + channel] = Math.max(0, Math.min(255, baseRgb[channel] + grain + tint));
      }
      colorImage.data[offset + 3] = 255;

      const height = 128 + fine * 30 + orangePeel * 15 + pit - smudge * 8;
      heightImage.data[offset] = height;
      heightImage.data[offset + 1] = height;
      heightImage.data[offset + 2] = height;
      heightImage.data[offset + 3] = 255;

      const roughness = 218 + fine * 20 + orangePeel * 11 + pit * 0.2 + smudge * 20;
      roughnessImage.data[offset] = roughness;
      roughnessImage.data[offset + 1] = roughness;
      roughnessImage.data[offset + 2] = roughness;
      roughnessImage.data[offset + 3] = 255;
    }
  }

  colorTarget.context.putImageData(colorImage, 0, 0);
  heightTarget.context.putImageData(heightImage, 0, 0);
  roughnessTarget.context.putImageData(roughnessImage, 0, 0);

  // Fine circular hairlines from sliding on felt. They affect roughness and
  // height much more than albedo, so the plastic never looks like brushed metal.
  const scratchCount = Math.round(34 * Math.min(1.5, wear));
  for (let index = 0; index < scratchCount; index += 1) {
    const y = random() * size;
    const start = random() * size;
    const length = size * (0.12 + random() * 0.5);
    const phase = random() * Math.PI * 2;
    const amplitude = 0.25 + random() * 0.85;
    const path = new Path2D();
    for (let step = 0; step <= 24; step += 1) {
      const x = start + (step / 24) * length;
      const yy = y + Math.sin(step * 0.42 + phase) * amplitude;
      if (step === 0) path.moveTo(x, yy);
      else path.lineTo(x, yy);
    }
    const alpha = (0.025 + random() * 0.045) * wear;
    colorTarget.context.strokeStyle = `rgba(255,255,255,${alpha * 0.35})`;
    colorTarget.context.lineWidth = 0.45;
    colorTarget.context.stroke(path);
    heightTarget.context.strokeStyle = `rgba(70,70,70,${alpha * 1.8})`;
    heightTarget.context.lineWidth = 0.55;
    heightTarget.context.stroke(path);
    roughnessTarget.context.strokeStyle = `rgba(255,255,255,${alpha * 2.4})`;
    roughnessTarget.context.lineWidth = 0.5;
    roughnessTarget.context.stroke(path);
  }

  // Short equatorial scuffs sit near the middle of the lathe profile's V range.
  const scuffCount = Math.round(18 * Math.min(1.5, wear));
  for (let index = 0; index < scuffCount; index += 1) {
    const x = random() * size;
    const y = size * (0.47 + random() * 0.06);
    const height = 1 + random() * 4;
    const alpha = (0.04 + random() * 0.08) * wear;
    roughnessTarget.context.fillStyle = `rgba(255,255,255,${alpha})`;
    roughnessTarget.context.fillRect(x, y, 0.7, height);
    heightTarget.context.fillStyle = `rgba(80,80,80,${alpha})`;
    heightTarget.context.fillRect(x, y, 0.7, height);
  }

  const albedo = new CanvasTexture(colorTarget.canvas) as PlasticTexture;
  const bumpMap = new CanvasTexture(heightTarget.canvas);
  const roughnessMap = new CanvasTexture(roughnessTarget.canvas);
  for (const texture of [albedo, bumpMap, roughnessMap]) {
    texture.wrapS = texture.wrapT = RepeatWrapping;
    texture.anisotropy = 8;
    texture.generateMipmaps = true;
    texture.needsUpdate = true;
  }
  albedo.colorSpace = SRGBColorSpace;
  bumpMap.colorSpace = NoColorSpace;
  roughnessMap.colorSpace = NoColorSpace;
  albedo.userData.bumpMap = bumpMap;
  albedo.userData.roughnessMap = roughnessMap;
  return albedo;
}

export function disposePlasticTexture(texture: PlasticTexture) {
  texture.userData.bumpMap.dispose();
  texture.userData.roughnessMap.dispose();
  texture.dispose();
}