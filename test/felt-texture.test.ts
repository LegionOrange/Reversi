import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import test from "node:test";
import { createContext, runInContext } from "node:vm";

const directory = new URL("../public/materials/felt/", import.meta.url);
const encodedDirectory = new URL("../scripts/materials/encoded/", import.meta.url);
const manifest = JSON.parse(readFileSync(new URL("felt-manifest.json", directory), "utf8"));
let normalPartCount = 0;

function readEncoded(name: string) {
  const single = new URL(`${name}.b64`, encodedDirectory);
  const prefix = `${name}.b64.`;
  const parts = readdirSync(encodedDirectory)
    .filter((entry) => entry.startsWith(prefix) && /^\d{3}$/.test(entry.slice(prefix.length)))
    .sort();
  assert.equal(parts.length > 0 && existsSync(single), false, `${name} must not mix single and chunked sources`);
  const sources = parts.length ? parts : [`${name}.b64`];
  const binaries = sources.map((source) => Buffer.from(readFileSync(new URL(source, encodedDirectory), "utf8").replace(/\s/g, ""), "base64"));
  return { binary: Buffer.concat(binaries), parts: sources };
}

function pngSize(buffer: Buffer) {
  assert.equal(buffer.subarray(1, 4).toString("ascii"), "PNG");
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

function jpegSize(buffer: Buffer) {
  assert.equal(buffer.readUInt16BE(0), 0xffd8);
  const startOfFrame = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);
  let offset = 2;
  while (offset + 9 < buffer.length) {
    if (buffer[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    const marker = buffer[offset + 1];
    offset += 2;
    if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    const length = buffer.readUInt16BE(offset);
    if (startOfFrame.has(marker)) {
      return { width: buffer.readUInt16BE(offset + 5), height: buffer.readUInt16BE(offset + 3) };
    }
    offset += length;
  }
  throw new Error("JPEG dimensions not found");
}

function webpSize(buffer: Buffer) {
  assert.equal(buffer.subarray(0, 4).toString("ascii"), "RIFF");
  assert.equal(buffer.subarray(8, 12).toString("ascii"), "WEBP");
  const chunk = buffer.subarray(12, 16).toString("ascii");
  if (chunk === "VP8X") {
    return {
      width: 1 + buffer.readUIntLE(24, 3),
      height: 1 + buffer.readUIntLE(27, 3),
    };
  }
  if (chunk === "VP8L") {
    assert.equal(buffer[20], 0x2f);
    const packed = buffer.readUInt32LE(21);
    return { width: (packed & 0x3fff) + 1, height: ((packed >>> 14) & 0x3fff) + 1 };
  }
  if (chunk === "VP8 ") {
    assert.equal(buffer.readUIntLE(23, 3), 0x9d012a);
    return { width: buffer.readUInt16LE(26) & 0x3fff, height: buffer.readUInt16LE(28) & 0x3fff };
  }
  throw new Error(`Unsupported WebP chunk ${chunk}`);
}

test("production felt assets are complete, deterministic and seamless", () => {
  assert.equal(manifest.model, "seamless non-woven crimped-fiber felt");
  assert.equal(manifest.size, 1024);
  assert.equal(manifest.repeat, 3);
  assert.equal(manifest.shortFibers, 240000);
  assert.equal(manifest.longFibers, 600);
  assert.equal(manifest.neps, 700);
  const generator = readFileSync(new URL("../scripts/materials/generate_felt.py", import.meta.url), "utf8");
  assert.match(generator, /ImageDraw\.Draw\(color_image, "RGBA"\)/, "Each color fiber blends into the accumulated pile");
  assert.match(generator, /ImageDraw\.Draw\(height_image, "RGBA"\)/, "Each height fiber blends into the accumulated pile");
  assert.doesNotMatch(generator, /alpha_composite/, "Overlapping fibers must not be flattened through one final overlay");

  for (const [name, expected] of Object.entries(manifest.files) as [string, { bytes: number; sha256: string }][]) {
    const encoded = readEncoded(name);
    const buffer = encoded.binary;
    if (name === "felt-normal.webp") {
      normalPartCount = encoded.parts.length;
      assert(normalPartCount > 1, "Large lossless normal data uses connector-sized chunks");
      for (const part of encoded.parts) {
        assert(statSync(new URL(part, encodedDirectory)).size < 1000000, `${part} remains below one million text bytes`);
      }
    }
    assert.equal(buffer.length, expected.bytes, `${name} byte length`);
    assert.equal(createHash("sha256").update(buffer).digest("hex"), expected.sha256, `${name} hash`);
    const size = name.endsWith(".png") ? pngSize(buffer) : name.endsWith(".webp") ? webpSize(buffer) : jpegSize(buffer);
    assert.deepEqual(size, { width: 1024, height: 1024 }, `${name} dimensions`);
    const productionFile = new URL(name, directory);
    if (existsSync(productionFile)) assert(readFileSync(productionFile).equals(buffer), `${name} decoded production bytes`);
  }

  // Color stays quiet; relief comes from the height-derived normal map instead.
  assert(manifest.albedoGreen.std > 0.5 && manifest.albedoGreen.std < 2.5, "No marble-like albedo clouds");
  assert(manifest.albedoGreen.max - manifest.albedoGreen.min < 24, "Restrained fiber color range");
  assert(manifest.height.std > 1.5 && manifest.height.std < 6, "Shallow fiber height will not read as cracked stone");
  assert(manifest.roughness.mean > 215 && manifest.roughness.mean < 235, "Almost fully rough dielectric cloth");
  assert(manifest.normalBlueMean > 245 && manifest.normalBlueMean < 255, "Soft base relief stays predominantly upward; macro ribbons add silhouette");
  assert(manifest.albedoSeamRatio > 0.75 && manifest.albedoSeamRatio < 1.25, "Albedo wraps without a seam");
  assert(manifest.heightSeamRatio > 0.75 && manifest.heightSeamRatio < 1.25, "Height wraps without a seam");
  console.log(JSON.stringify({
    test: "static seamless PBR felt",
    size: manifest.size,
    repeat: manifest.repeat,
    shortFibers: manifest.shortFibers,
    longFibers: manifest.longFibers,
    albedoGreenStd: manifest.albedoGreen.std,
    heightStd: manifest.height.std,
    normalBlueMean: manifest.normalBlueMean,
    normalPartCount,
    albedoSeamRatio: manifest.albedoSeamRatio,
    heightSeamRatio: manifest.heightSeamRatio,
    status: "passed",
  }));
});

test("production felt configuration shares one repeat and separates color from data maps", () => {
  const moduleSource = readFileSync(new URL("../src/visuals/felt.ts", import.meta.url), "utf8");
  const repeat = moduleSource.match(/export const FELT_TEXTURE_REPEAT = \d+;/)?.[0];
  const start = moduleSource.indexOf("export function configureFeltTextures");
  const end = moduleSource.indexOf("\n}\n", start) + 3;
  assert(repeat && start >= 0 && end > start, "Production felt configuration is present");
  const source = `${repeat}\n${moduleSource.slice(start, end)}`.replaceAll("export ", "");
  const sandbox = {
    RepeatWrapping: "repeat",
    SRGBColorSpace: "srgb",
    NoColorSpace: "linear",
    LinearMipmapLinearFilter: "linear-mipmap-linear",
  };
  createContext(sandbox);
  runInContext(`${stripTypeScriptTypes(source, { mode: "transform" })}\nthis.configure = configureFeltTextures;`, sandbox);

  const texture = () => ({
    wrapS: "",
    wrapT: "",
    repeat: { x: 1, y: 1, set(x, y) { this.x = x; this.y = y; } },
    anisotropy: 0,
    generateMipmaps: false,
    minFilter: "",
    needsUpdate: false,
    colorSpace: "",
  });
  const maps = { albedo: texture(), normal: texture(), roughness: texture() };
  sandbox.configure(maps);
  for (const map of Object.values(maps)) {
    assert.equal(map.wrapS, "repeat");
    assert.equal(map.wrapT, "repeat");
    assert.equal(map.repeat.x, 3);
    assert.equal(map.repeat.y, 3);
    assert.equal(map.anisotropy, 8);
    assert.equal(map.generateMipmaps, true);
    assert.equal(map.minFilter, "linear-mipmap-linear");
    assert.equal(map.needsUpdate, true);
  }
  assert.equal(maps.albedo.colorSpace, "srgb");
  assert.equal(maps.normal.colorSpace, "linear");
  assert.equal(maps.roughness.colorSpace, "linear");
});
