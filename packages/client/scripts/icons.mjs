// Generates the PNG app icons in public/ (a white card with a red heart on green felt), with no dependencies.
// Run with `npm run icons -w @durok/client`; the output is committed.
import { writeFileSync } from 'node:fs';
import { deflateSync, crc32 } from 'node:zlib';

const GREEN = [0x14, 0x53, 0x2d];
const WHITE = [0xff, 0xff, 0xff];
const RED = [0xc6, 0x28, 0x28];

function insideRoundedRect(x, y, left, top, width, height, radius) {
  const cx = Math.min(Math.max(x, left + radius), left + width - radius);
  const cy = Math.min(Math.max(y, top + radius), top + height - radius);
  return (x - cx) ** 2 + (y - cy) ** 2 <= radius ** 2 && x >= left && x <= left + width && y >= top && y <= top + height;
}

function insideHeart(x, y) {
  // The classic implicit heart, (x^2 + y^2 - 1)^3 - x^2 y^3 <= 0, centred on the card.
  const u = (x - 0.5) / 0.16;
  const v = -(y - 0.53) / 0.16;
  return (u * u + v * v - 1) ** 3 - u * u * v ** 3 <= 0;
}

/** Colour at (x, y) in unit coordinates. `inset` shrinks the artwork into the maskable safe zone. */
function colour(x, y, { rounded, inset }) {
  const scale = 1 - 2 * inset;
  const ax = (x - inset) / scale;
  const ay = (y - inset) / scale;
  if (rounded && !insideRoundedRect(x, y, 0, 0, 1, 1, 0.19)) return null;
  if (insideRoundedRect(ax, ay, 0.266, 0.1875, 0.469, 0.625, 0.055)) return insideHeart(ax, ay) ? RED : WHITE;
  return GREEN;
}

function render(size, options) {
  const samples = 4;
  const rows = [];
  for (let py = 0; py < size; py++) {
    const row = Buffer.alloc(1 + size * 4);
    for (let px = 0; px < size; px++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < samples; sy++) {
        for (let sx = 0; sx < samples; sx++) {
          const c = colour((px + (sx + 0.5) / samples) / size, (py + (sy + 0.5) / samples) / size, options);
          if (!c) continue;
          r += c[0]; g += c[1]; b += c[2]; a += 1;
        }
      }
      const o = 1 + px * 4;
      if (a > 0) {
        row[o] = Math.round(r / a);
        row[o + 1] = Math.round(g / a);
        row[o + 2] = Math.round(b / a);
      }
      row[o + 3] = Math.round((a / samples ** 2) * 255);
    }
    rows.push(row);
  }
  return png(size, Buffer.concat(rows));
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

function png(size, raw) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8; // bit depth
  header[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const out = new URL('../public/', import.meta.url);
writeFileSync(new URL('icon-192.png', out), render(192, { rounded: true, inset: 0 }));
writeFileSync(new URL('icon-512.png', out), render(512, { rounded: true, inset: 0 }));
writeFileSync(new URL('icon-maskable-512.png', out), render(512, { rounded: false, inset: 0.1 }));
writeFileSync(new URL('apple-touch-icon.png', out), render(180, { rounded: false, inset: 0 }));
console.log('Wrote icons to public/');
