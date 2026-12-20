import { mkdirSync, writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";

const outputDirectory = new URL("../public/icons/", import.meta.url);
mkdirSync(outputDirectory, { recursive: true });

const crcTable = Array.from({ length: 256 }, (_, value) => {
  let crc = value;
  for (let bit = 0; bit < 8; bit += 1) crc = (crc & 1) ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
  return crc >>> 0;
});

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const name = Buffer.from(type, "ascii");
  const result = Buffer.alloc(12 + data.length);
  result.writeUInt32BE(data.length, 0);
  name.copy(result, 4);
  data.copy(result, 8);
  result.writeUInt32BE(crc32(Buffer.concat([name, data])), 8 + data.length);
  return result;
}

const clamp = (value, minimum = 0, maximum = 1) => Math.min(maximum, Math.max(minimum, value));
const mix = (from, to, amount) => from + (to - from) * amount;

function over(destination, source) {
  const alpha = source[3] + destination[3] * (1 - source[3]);
  if (alpha <= 0) return [0, 0, 0, 0];
  return [
    (source[0] * source[3] + destination[0] * destination[3] * (1 - source[3])) / alpha,
    (source[1] * source[3] + destination[1] * destination[3] * (1 - source[3])) / alpha,
    (source[2] * source[3] + destination[2] * destination[3] * (1 - source[3])) / alpha,
    alpha,
  ];
}

function roundedRectDistance(x, y, radius) {
  const half = 0.47;
  const qx = Math.abs(x - 0.5) - (half - radius);
  const qy = Math.abs(y - 0.5) - (half - radius);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - radius;
}

function circle(x, y, cx, cy, radius, size) {
  return clamp((radius - Math.hypot(x - cx, y - cy)) * size + 0.5);
}

function createIcon(size, maskable) {
  const pixels = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y += 1) {
    const row = y * (size * 4 + 1);
    pixels[row] = 0;
    for (let x = 0; x < size; x += 1) {
      const nx = (x + 0.5) / size;
      const ny = (y + 0.5) / size;
      let color = [0, 0, 0, 0];

      const distance = roundedRectDistance(nx, ny, 0.16);
      const backgroundAlpha = maskable ? 1 : clamp(0.5 - distance * size);
      const glow = clamp(1 - Math.hypot(nx - 0.46, ny - 0.42) / 0.72);
      color = over(color, [
        mix(8, 24, ny) + glow * 3,
        mix(14, 34, ny) + glow * 12,
        mix(12, 27, ny) + glow * 7,
        backgroundAlpha,
      ]);

      if (!maskable) {
        const border = clamp(1 - Math.abs(distance + 0.006) * size / 1.5) * 0.55;
        color = over(color, [114, 196, 149, border]);
      }

      const lightAlpha = circle(nx, ny, 0.38, 0.39, 0.205, size);
      const lightShade = clamp(0.72 + (0.42 - ny) * 0.8 + (0.42 - nx) * 0.35);
      color = over(color, [
        mix(176, 250, lightShade),
        mix(180, 250, lightShade),
        mix(172, 242, lightShade),
        lightAlpha,
      ]);
      const lightRim = clamp(1 - Math.abs(Math.hypot(nx - 0.38, ny - 0.39) - 0.198) * size / 1.4) * 0.42;
      color = over(color, [255, 255, 248, lightRim * lightAlpha]);

      const darkAlpha = circle(nx, ny, 0.62, 0.61, 0.205, size);
      const darkShade = clamp(0.55 + (0.54 - ny) * 0.9 + (0.56 - nx) * 0.4);
      color = over(color, [
        mix(7, 42, darkShade),
        mix(12, 57, darkShade),
        mix(11, 48, darkShade),
        darkAlpha,
      ]);
      const darkRadius = Math.hypot(nx - 0.62, ny - 0.61);
      const darkRim = clamp(1 - Math.abs(darkRadius - 0.198) * size / 1.5) * 0.8;
      color = over(color, [114, 196, 149, darkRim * darkAlpha]);

      const offset = row + 1 + x * 4;
      pixels[offset] = Math.round(clamp(color[0], 0, 255));
      pixels[offset + 1] = Math.round(clamp(color[1], 0, 255));
      pixels[offset + 2] = Math.round(clamp(color[2], 0, 255));
      pixels[offset + 3] = Math.round(clamp(color[3]) * 255);
    }
  }

  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8;
  header[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(pixels, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const icons = [
  ["icon-192.png", 192, false],
  ["icon-512.png", 512, false],
  ["icon-maskable-512.png", 512, true],
];
for (const [name, size, maskable] of icons) {
  const data = createIcon(size, maskable);
  writeFileSync(new URL(name, outputDirectory), data);
  console.log(`${name}: ${size}x${size}, ${data.length} bytes`);
}
