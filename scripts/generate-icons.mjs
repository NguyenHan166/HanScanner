import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const OUT_DIR = path.resolve(process.cwd(), 'public');
fs.mkdirSync(OUT_DIR, { recursive: true });

// Precompute CRC32 table for PNG encoding
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  CRC_TABLE[i] = c >>> 0;
}

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const combined = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(combined), 0);
  return Buffer.concat([len, combined, crcBuf]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter none
    Buffer.from(rgba.buffer, rgba.byteOffset + y * stride, stride).copy(raw, rowStart + 1);
  }
  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function blendPixel(rgba, w, x, y, r, g, b, a) {
  if (a <= 0) return;
  const idx = (y * w + x) * 4;
  const srcA = clamp(a, 0, 1);
  const inv = 1 - srcA;
  rgba[idx] = Math.round(r * srcA + rgba[idx] * inv);
  rgba[idx + 1] = Math.round(g * srcA + rgba[idx + 1] * inv);
  rgba[idx + 2] = Math.round(b * srcA + rgba[idx + 2] * inv);
  rgba[idx + 3] = 255;
}

function sdRoundedRect(px, py, cx, cy, hw, hh, r) {
  const dx = Math.abs(px - cx) - hw + r;
  const dy = Math.abs(py - cy) - hh + r;
  const ox = Math.max(dx, 0);
  const oy = Math.max(dy, 0);
  return Math.hypot(ox, oy) + Math.min(Math.max(dx, dy), 0) - r;
}

function sdSegment(px, py, ax, ay, bx, by) {
  const pax = px - ax;
  const pay = py - ay;
  const bax = bx - ax;
  const bay = by - ay;
  const h = clamp((pax * bax + pay * bay) / (bax * bax + bay * bay || 1), 0, 1);
  return Math.hypot(pax - bax * h, pay - bay * h);
}

function drawIcon(size, maskable = false) {
  const rgba = new Uint8Array(size * size * 4);
  const bg = [10, 14, 23]; // #0A0E17
  const cardBg = [21, 32, 56]; // #152038
  const border = [31, 41, 61]; // #1F293D
  const blue = [59, 130, 246]; // #3B82F6
  const blueDeep = [37, 99, 235]; // #2563EB
  const white = [243, 246, 252]; // #F3F6FC
  const slate = [148, 163, 189]; // #94A3BD

  const scale = maskable ? 0.72 : 0.88;
  const cx = size / 2;
  const cy = size / 2;
  const norm = size * scale;

  const cornerR = maskable ? 0 : size * 0.22;
  const aa = 1.25;

  // Fill background
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      if (cornerR > 0) {
        const dBg = sdRoundedRect(x + 0.5, y + 0.5, cx, cy, size / 2 - 0.5, size / 2 - 0.5, cornerR);
        const alpha = clamp(0.5 - dBg / aa, 0, 1);
        rgba[idx] = bg[0];
        rgba[idx + 1] = bg[1];
        rgba[idx + 2] = bg[2];
        rgba[idx + 3] = Math.round(alpha * 255);
      } else {
        rgba[idx] = bg[0];
        rgba[idx + 1] = bg[1];
        rgba[idx + 2] = bg[2];
        rgba[idx + 3] = 255;
      }

      if (rgba[idx + 3] > 0 && !maskable) {
        const dBorder = Math.abs(sdRoundedRect(x + 0.5, y + 0.5, cx, cy, size / 2 - 2, size / 2 - 2, cornerR - 1)) - Math.max(1, size * 0.01);
        if (dBorder < aa) {
          const a = clamp(0.5 - dBorder / aa, 0, 1) * 0.85;
          blendPixel(rgba, size, x, y, border[0], border[1], border[2], a);
        }
      }
    }
  }

  // Subtle cobalt radial tone behind viewfinder
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dist = Math.hypot(x - cx, y - cy) / (norm * 0.65);
      if (dist < 1 && rgba[(y * size + x) * 4 + 3] === 255) {
        const glow = (1 - dist) * (1 - dist) * 0.22;
        blendPixel(rgba, size, x, y, blueDeep[0], blueDeep[1], blueDeep[2], glow);
      }
    }
  }

  // Document card geometry
  const docHW = norm * 0.21;
  const docHH = norm * 0.24;
  const docR = norm * 0.04;
  const docStroke = Math.max(1.5, norm * 0.018);

  // Viewfinder brackets
  const bHalf = norm * 0.34;
  const bLen = norm * 0.11;
  const bThick = Math.max(2, norm * 0.032);
  const brackets = [
    // TL
    [cx - bHalf, cy - bHalf + bLen, cx - bHalf, cy - bHalf],
    [cx - bHalf, cy - bHalf, cx - bHalf + bLen, cy - bHalf],
    // TR
    [cx + bHalf - bLen, cy - bHalf, cx + bHalf, cy - bHalf],
    [cx + bHalf, cy - bHalf, cx + bHalf, cy - bHalf + bLen],
    // BR
    [cx + bHalf, cy + bHalf - bLen, cx + bHalf, cy + bHalf],
    [cx + bHalf, cy + bHalf, cx + bHalf - bLen, cy + bHalf],
    // BL
    [cx - bHalf + bLen, cy + bHalf, cx - bHalf, cy + bHalf],
    [cx - bHalf, cy + bHalf, cx - bHalf, cy + bHalf - bLen],
  ];

  // Lines inside document
  const lineW1 = norm * 0.12;
  const lineW2 = norm * 0.085;
  const lineThick = Math.max(1.5, norm * 0.018);

  // Scan bar across center
  const scanHW = norm * 0.265;
  const scanThick = Math.max(2, norm * 0.025);

  const minX = Math.max(0, Math.floor(cx - bHalf - bThick * 2));
  const maxX = Math.min(size - 1, Math.ceil(cx + bHalf + bThick * 2));
  const minY = Math.max(0, Math.floor(cy - bHalf - bThick * 2));
  const maxY = Math.min(size - 1, Math.ceil(cy + bHalf + bThick * 2));

  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const px = x + 0.5;
      const py = y + 0.5;

      // Document fill
      const dDoc = sdRoundedRect(px, py, cx, cy, docHW, docHH, docR);
      if (dDoc < aa) {
        const fillA = clamp(0.5 - dDoc / aa, 0, 1);
        blendPixel(rgba, size, x, y, cardBg[0], cardBg[1], cardBg[2], fillA);
        const strokeD = Math.abs(dDoc) - docStroke;
        if (strokeD < aa) {
          blendPixel(rgba, size, x, y, white[0], white[1], white[2], clamp(0.5 - strokeD / aa, 0, 1));
        }
      }

      // Document text lines
      const dL1 = sdSegment(px, py, cx - lineW1, cy - norm * 0.1, cx + lineW1, cy - norm * 0.1) - lineThick;
      if (dL1 < aa) {
        blendPixel(rgba, size, x, y, slate[0], slate[1], slate[2], clamp(0.5 - dL1 / aa, 0, 1));
      }
      const dL2 = sdSegment(px, py, cx - lineW1, cy + norm * 0.1, cx + lineW2, cy + norm * 0.1) - lineThick;
      if (dL2 < aa) {
        blendPixel(rgba, size, x, y, slate[0], slate[1], slate[2], clamp(0.5 - dL2 / aa, 0, 1));
      }

      // Scan laser bar
      const dScan = sdSegment(px, py, cx - scanHW, cy, cx + scanHW, cy) - scanThick;
      if (dScan < aa) {
        blendPixel(rgba, size, x, y, blue[0], blue[1], blue[2], clamp(0.5 - dScan / aa, 0, 1));
      }

      // Corner brackets
      let minBracket = Infinity;
      for (const s of brackets) {
        const d = sdSegment(px, py, s[0], s[1], s[2], s[3]);
        if (d < minBracket) minBracket = d;
      }
      const dB = minBracket - bThick;
      if (dB < aa) {
        blendPixel(rgba, size, x, y, blue[0], blue[1], blue[2], clamp(0.5 - dB / aa, 0, 1));
      }
    }
  }

  return encodePng(size, size, rgba);
}

const targets = [
  { file: 'pwa-192x192.png', size: 192, maskable: false },
  { file: 'pwa-512x512.png', size: 512, maskable: false },
  { file: 'pwa-maskable-512x512.png', size: 512, maskable: true },
  { file: 'apple-touch-icon.png', size: 180, maskable: true },
];

for (const t of targets) {
  const png = drawIcon(t.size, t.maskable);
  fs.writeFileSync(path.join(OUT_DIR, t.file), png);
  console.log(`Generated public/${t.file} (${png.length} bytes)`);
}
