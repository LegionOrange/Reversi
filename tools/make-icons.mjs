import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'icons');
mkdirSync(root, { recursive: true });

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const out = Buffer.alloc(8 + data.length + 4);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'ascii');
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

function encodePNG(width, height, rgba) {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function makeIcon(size, { maskable = false } = {}) {
  const px = Buffer.alloc(size * size * 4);
  const s = size;
  const cx = s / 2;
  const cy = s / 2;
  const pad = maskable ? s * 0.18 : 0;
  const R = s / 2 - pad;
  const corner = R * 0.22;

  const top = [24, 26, 46];
  const bottom = [8, 10, 24];
  const glow = [34, 211, 238];

  function inRoundedRect(x, y) {
    const qx = Math.max(Math.abs(x - cx) - (R - corner), 0);
    const qy = Math.max(Math.abs(y - cy) - (R - corner), 0);
    return qx * qx + qy * qy <= corner * corner;
  }

  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      const i = (y * s + x) * 4;
      const t = y / s;
      let r = lerp(top[0], bottom[0], t);
      let g = lerp(top[1], bottom[1], t);
      let b = lerp(top[2], bottom[2], t);
      let a = 0;
      if (inRoundedRect(x + 0.5, y + 0.5)) {
        a = 255;
        const dx = x + 0.5 - cx;
        const dy = y + 0.5 - cy;
        const d = Math.sqrt(dx * dx + dy * dy);
        const discR = R * 0.52;
        if (d < discR + R * 0.06 && d > discR - R * 0.06) {
          const glowAmt = 0.55 + 0.45 * Math.sin((d - discR + R * 0.06) / (R * 0.12) * Math.PI);
          r = lerp(r, glow[0], glowAmt * 0.8);
          g = lerp(g, glow[1], glowAmt * 0.8);
          b = lerp(b, glow[2], glowAmt * 0.8);
        }
        if (d <= discR) {
          if (dx < 0) {
            r = 245; g = 245; b = 248;
          } else {
            r = 12; g = 12; b = 16;
          }
          const edge = Math.max(0, 1 - Math.abs(d - discR) / 2);
          r = lerp(r, 0, edge * 0.25);
          g = lerp(g, 0, edge * 0.25);
          b = lerp(b, 0, edge * 0.25);
        }
      }
      px[i] = Math.round(r);
      px[i + 1] = Math.round(g);
      px[i + 2] = Math.round(b);
      px[i + 3] = a;
    }
  }
  return encodePNG(s, s, px);
}

const jobs = [
  ['icon-192.png', 192, false],
  ['icon-512.png', 512, false],
  ['icon-512-maskable.png', 512, true],
  ['apple-touch-icon.png', 180, false],
  ['favicon-32.png', 32, false],
];

for (const [name, size, maskable] of jobs) {
  writeFileSync(join(root, name), makeIcon(size, { maskable }));
  console.log('wrote', name);
}
