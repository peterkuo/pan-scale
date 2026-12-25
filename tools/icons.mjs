// Custom SDF-rendered PNG icon for pan-scale: warm linen drafting board with
// concentric tracing-paper round pans (charcoal dashed original + terracotta target).
import { deflateSync, crc32 } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';

function u32(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n);
  return b;
}

function chunk(type, data) {
  const input = Buffer.concat([Buffer.from(type), data]);
  return Buffer.concat([u32(data.length), input, u32(crc32(input))]);
}

function blend(dst, src, alpha) {
  const a = Math.max(0, Math.min(1, alpha));
  return [
    dst[0] * (1 - a) + src[0] * a,
    dst[1] * (1 - a) + src[1] * a,
    dst[2] * (1 - a) + src[2] * a
  ];
}

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

mkdirSync('icons', { recursive: true });

const BG = [0xf4, 0xf1, 0xea];        // Warm linen
const GRID = [0xdf, 0xd8, 0xcc];      // Subtle drafting dot grid
const ORIG_FILL = [0x4f, 0x4a, 0x43]; // Graphite vellum
const ACCENT = [0xa6, 0x4b, 0x33];    // Terracotta clay
const CROSS = [0x8b, 0x83, 0x77];     // Drafting crosshair

for (const n of [180, 192, 512]) {
  const data = Buffer.alloc((n * 3 + 1) * n);
  const cx = n * 0.5;
  const cy = n * 0.5;
  const rOuter = n * 0.34;
  const rInner = n * 0.22;
  const strokeOuter = Math.max(2, n * 0.032);
  const strokeInner = Math.max(1.5, n * 0.024);
  const gridStep = n / 9;

  for (let y = 0; y < n; y++) {
    const row = y * (n * 3 + 1);
    data[row] = 0;
    for (let x = 0; x < n; x++) {
      const px = x + 0.5;
      const py = y + 0.5;
      const dx = px - cx;
      const dy = py - cy;
      const dist = Math.hypot(dx, dy);
      const ang = Math.atan2(dy, dx);

      let col = BG;

      // Subtle drafting dots
      const gx = ((px - gridStep * 0.5) % gridStep + gridStep) % gridStep - gridStep * 0.5;
      const gy = ((py - gridStep * 0.5) % gridStep + gridStep) % gridStep - gridStep * 0.5;
      const gDist = Math.hypot(gx, gy);
      const dotR = Math.max(0.8, n * 0.008);
      if (gDist < dotR + 0.8) {
        col = blend(col, GRID, (1 - smoothstep(dotR - 0.5, dotR + 0.7, gDist)) * 0.9);
      }

      // Outer target pan translucent fill
      const outerFillAlpha = 1 - smoothstep(rOuter - 1, rOuter + 1, dist);
      col = blend(col, ACCENT, outerFillAlpha * 0.16);

      // Inner original pan translucent fill (slightly offset center-left/up? No, true concentric!)
      const innerFillAlpha = 1 - smoothstep(rInner - 1, rInner + 1, dist);
      col = blend(col, ORIG_FILL, innerFillAlpha * 0.13);

      // Faint crosshair axes inside outer pan
      const crossThick = Math.max(0.8, n * 0.007);
      if (dist < rOuter + n * 0.05) {
        const ax = 1 - smoothstep(crossThick * 0.4, crossThick * 0.9, Math.abs(dy));
        const ay = 1 - smoothstep(crossThick * 0.4, crossThick * 0.9, Math.abs(dx));
        col = blend(col, CROSS, Math.max(ax, ay) * 0.25);
      }

      // Dashed inner ring (original pan)
      const innerRing = 1 - smoothstep(strokeInner * 0.5 - 0.7, strokeInner * 0.5 + 0.9, Math.abs(dist - rInner));
      const dashCycle = ((ang + Math.PI) / (2 * Math.PI)) * 18;
      const dashFrac = dashCycle - Math.floor(dashCycle);
      const dashMask = dashFrac < 0.58 ? 1 : 0;
      if (innerRing > 0 && dashMask) {
        col = blend(col, ORIG_FILL, innerRing * 0.86);
      }

      // Solid outer ring (target pan)
      const outerRing = 1 - smoothstep(strokeOuter * 0.5 - 0.7, strokeOuter * 0.5 + 0.9, Math.abs(dist - rOuter));
      if (outerRing > 0) {
        col = blend(col, ACCENT, outerRing * 0.96);
      }

      // Tiny terracotta drafting handle dot at 3 o'clock on outer ring
      const hx = cx + rOuter;
      const hy = cy;
      const hDist = Math.hypot(px - hx, py - hy);
      const hR = n * 0.048;
      if (hDist < hR + 1.2) {
        const outerDot = 1 - smoothstep(hR - 0.6, hR + 0.8, hDist);
        col = blend(col, ACCENT, outerDot);
        const coreR = hR * 0.42;
        const innerDot = 1 - smoothstep(coreR - 0.6, coreR + 0.8, hDist);
        col = blend(col, BG, innerDot);
      }

      const off = row + 1 + x * 3;
      data[off] = Math.round(Math.max(0, Math.min(255, col[0])));
      data[off + 1] = Math.round(Math.max(0, Math.min(255, col[1])));
      data[off + 2] = Math.round(Math.max(0, Math.min(255, col[2])));
    }
  }

  const png = Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', Buffer.concat([u32(n), u32(n), Buffer.from([8, 2, 0, 0, 0])])),
    chunk('IDAT', deflateSync(data, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ]);
  writeFileSync('icons/app-' + n + '.png', png);
}
console.log('Generated pan-scale icons: 180, 192, 512');
