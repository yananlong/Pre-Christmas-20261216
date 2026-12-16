// Draws the Glance mark: a paper squircle with a thin ink eye.
// One geometry feeds both public/icons/glance.svg (panel) and the toolbar PNGs, without image libraries.
import { writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import path from "node:path";

// Geometry in tile units (0..1).
const N = 5;                 // superellipse exponent: Apple-style continuous corners
const HS = 0.47;             // tile half-size
const TOP = [255, 255, 255]; // paper gradient, top
const BOT = [236, 234, 229]; // paper gradient, bottom (#ECEAE5)
const INK = [20, 20, 20];    // #141414
const A = 0.27, B = 0.13;    // eye half-width and half-height
const R = (A * A + B * B) / (2 * B), C = R - B; // the almond is the overlap of two circles
const STROKE = 0.045, PUPIL = 0.075;

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
  return Buffer.concat([len, td, c]);
};
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

function png(size) {
  const ss = 6;
  const px = 1 / size;
  const e = size <= 16 ? 1.32 : size <= 32 ? 1.15 : 1; // a bigger eye at toolbar sizes so it still reads
  const a = A * e, b = B * e, R = (a * a + b * b) / (2 * b), C = R - b;
  const stroke = Math.max(STROKE, 1.15 * px);
  const pupil = Math.max(PUPIL * e, 1.5 * px);
  const rows = [];
  for (let y = 0; y < size; y++) {
    const row = [0];
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < ss; sy++) for (let sx = 0; sx < ss; sx++) {
        const u = (x + (sx + 0.5) / ss) / size - 0.5, v = (y + (sy + 0.5) / ss) / size - 0.5;
        const f = Math.pow(Math.abs(u) ** N + Math.abs(v) ** N, 1 / N);
        if (f > HS) continue;
        let col = mix(TOP, BOT, (v + HS) / (2 * HS));
        if (f > HS - px) col = mix(col, INK, 0.1); // hairline edge so the tile holds on a light toolbar
        const sdf = Math.max(Math.hypot(u, v - C) - R, Math.hypot(u, v + C) - R);
        if (Math.abs(sdf) <= stroke / 2 || Math.hypot(u, v) <= pupil) col = INK;
        r += col[0]; g += col[1]; b += col[2]; a++;
      }
      const n = ss * ss;
      row.push(a ? Math.round(r / a) : 0, a ? Math.round(g / a) : 0, a ? Math.round(b / a) : 0, Math.round((a / n) * 255));
    }
    rows.push(Buffer.from(row));
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr), chunk("IDAT", deflateSync(Buffer.concat(rows))), chunk("IEND", Buffer.alloc(0)),
  ]);
}

function svg() {
  const s = 128, k = (n) => +(n * s).toFixed(2);
  const pts = [];
  for (let i = 0; i < 160; i++) {
    const t = (i / 160) * 2 * Math.PI, c = Math.cos(t), sn = Math.sin(t);
    const x = Math.sign(c) * Math.abs(c) ** (2 / N) * HS, y = Math.sign(sn) * Math.abs(sn) ** (2 / N) * HS;
    pts.push(`${k(0.5 + x)},${k(0.5 + y)}`);
  }
  const hex = (c) => "#" + c.map((v) => v.toString(16).padStart(2, "0")).join("");
  const l = k(0.5 - A), rr = k(0.5 + A), m = k(0.5), rad = k(R);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${s} ${s}" width="${s}" height="${s}">
  <defs><linearGradient id="p" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${hex(TOP)}"/><stop offset="1" stop-color="${hex(BOT)}"/></linearGradient></defs>
  <path d="M${pts.join("L")}Z" fill="url(#p)" stroke="${hex(INK)}" stroke-opacity=".08" stroke-width="1"/>
  <path d="M${l},${m}A${rad},${rad} 0 0 1 ${rr},${m}A${rad},${rad} 0 0 1 ${l},${m}Z" fill="none" stroke="${hex(INK)}" stroke-width="${k(STROKE)}" stroke-linejoin="round"/>
  <circle cx="${m}" cy="${m}" r="${k(PUPIL)}" fill="${hex(INK)}"/>
</svg>
`;
}

const dir = path.resolve(import.meta.dirname, "..", "public", "icons");
for (const s of [16, 32, 48, 128]) writeFileSync(path.join(dir, `icon${s}.png`), png(s));
writeFileSync(path.join(dir, "glance.svg"), svg());
console.log("icons written");
