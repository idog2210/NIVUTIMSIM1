#!/usr/bin/env node
/**
 * ייבוא DTM אמיתי לאריח שדה־גובה.
 *
 * הקלט הוא **ESRI ASCII Grid** (`.asc`) — פורמט הטקסט שכל כלי GIS מייצא אליו,
 * וגם היעד של `gdal_translate -of AAIGrid` על GeoTIFF של Copernicus DEM 30 מ׳ או
 * של רשת 25 מ׳ של המרכז למיפוי ישראל. נבחר על פני קריאת GeoTIFF ישירות מפני
 * שהמוצר הוא חבילת Electron אופליין ואין בו תלות ב־gdal; שלב ההמרה נשאר מחוץ
 * למוצר, והקובץ שנכנס לפרויקט הוא PNG בן 16 ביט.
 *
 * הפלט: PNG אפור בן 16 ביט בגודל `--size`, ובנוסף בלוק JSON מוכן להדבקה לתוך
 * `src/content/terrains/<id>.json` תחת `heightField`, כולל **גבולות ה־ITM** —
 * בלעדיהם המפה אינה יכולה להציג רשת קילומטרית ונ.צ. אמיתיים.
 *
 * שימוש:
 *   node scripts/build-heightfield.mjs --in dem.asc --out public/terrains/x/height.png \
 *        --east 210000 --north 630000 --tile 3000 --size 512
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { deflateSync } from 'node:zlib';

const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const index = args.indexOf(`--${name}`);
  return index >= 0 ? args[index + 1] : fallback;
};

const input = arg('in');
const output = arg('out');
if (!input || !output) {
  console.error('usage: node scripts/build-heightfield.mjs --in <dem.asc> --out <height.png> [--east N --north N --tile 3000 --size 512]');
  process.exit(2);
}
const tileMeters = Number(arg('tile', '3000'));
const size = Number(arg('size', '512'));
const centreEast = Number(arg('east', 'NaN'));
const centreNorth = Number(arg('north', 'NaN'));

/* ------------------------------------------------- קריאת ESRI ASCII Grid */

const text = readFileSync(input, 'utf8');
const tokens = text.split(/\s+/).filter(Boolean);
const header = {};
let cursor = 0;
const HEADER_KEYS = ['ncols', 'nrows', 'xllcorner', 'yllcorner', 'xllcenter', 'yllcenter', 'cellsize', 'nodata_value'];
while (cursor < tokens.length) {
  const key = String(tokens[cursor]).toLowerCase();
  if (!HEADER_KEYS.includes(key)) break;
  header[key] = Number(tokens[cursor + 1]);
  cursor += 2;
}
const ncols = header.ncols;
const nrows = header.nrows;
const cellsize = header.cellsize;
const xll = header.xllcorner ?? (header.xllcenter - cellsize / 2);
const yll = header.yllcorner ?? (header.yllcenter - cellsize / 2);
const nodata = header.nodata_value ?? -9999;
if (!ncols || !nrows || !cellsize) {
  console.error('כותרת ASCII Grid חסרה — נדרשים ncols, nrows, cellsize ופינת ההתחלה');
  process.exit(2);
}

const grid = new Float64Array(ncols * nrows);
for (let index = 0; index < ncols * nrows; index += 1) {
  const value = Number(tokens[cursor + index]);
  grid[index] = value === nodata ? Number.NaN : value;
}

/** דגימה בי־לינארית בקואורדינטות המקור (מזרח/צפון) */
function sample(east, north) {
  const fx = (east - xll) / cellsize - 0.5;
  // שורה 0 בקובץ היא הצפונית ביותר.
  const fy = (yll + nrows * cellsize - north) / cellsize - 0.5;
  const ix = Math.floor(fx);
  const iy = Math.floor(fy);
  const tx = fx - ix;
  const ty = fy - iy;
  const at = (cx, cy) => {
    const x = Math.min(ncols - 1, Math.max(0, cx));
    const y = Math.min(nrows - 1, Math.max(0, cy));
    const value = grid[y * ncols + x];
    return Number.isNaN(value) ? 0 : value;
  };
  const top = at(ix, iy) + (at(ix + 1, iy) - at(ix, iy)) * tx;
  const bottom = at(ix, iy + 1) + (at(ix + 1, iy + 1) - at(ix, iy + 1)) * tx;
  return top + (bottom - top) * ty;
}

const east = Number.isFinite(centreEast) ? centreEast : xll + (ncols * cellsize) / 2;
const north = Number.isFinite(centreNorth) ? centreNorth : yll + (nrows * cellsize) / 2;
const half = tileMeters / 2;

const heights = new Float64Array(size * size);
let minElevation = Infinity;
let maxElevation = -Infinity;
for (let row = 0; row < size; row += 1) {
  for (let column = 0; column < size; column += 1) {
    // ‎+X‎ מזרחה ו־‎-Z‎ צפונה, בדיוק כמו מערכת הצירים של המנוע.
    const value = sample(
      east - half + ((column + 0.5) / size) * tileMeters,
      north + half - ((row + 0.5) / size) * tileMeters,
    );
    heights[row * size + column] = value;
    if (value < minElevation) minElevation = value;
    if (value > maxElevation) maxElevation = value;
  }
}

/* --------------------------------------------- קידוד PNG אפור 16 ביט */

function crc32(buffer) {
  let crc = 0xffffffff;
  for (let index = 0; index < buffer.length; index += 1) {
    crc ^= buffer[index];
    for (let bit = 0; bit < 8; bit += 1) {
      crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([length, body, crc]);
}

const span = Math.max(1e-6, maxElevation - minElevation);
// שורה לפיקסל, כל שורה נפתחת בבייט מסנן 0 — הפורמט הפשוט והדחוס־בכל־זאת של PNG.
const raw = Buffer.alloc(size * (size * 2 + 1));
for (let row = 0; row < size; row += 1) {
  const base = row * (size * 2 + 1);
  raw[base] = 0;
  for (let column = 0; column < size; column += 1) {
    const normalized = (heights[row * size + column] - minElevation) / span;
    const value = Math.max(0, Math.min(65535, Math.round(normalized * 65535)));
    raw.writeUInt16BE(value, base + 1 + column * 2);
  }
}
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(size, 0);
ihdr.writeUInt32BE(size, 4);
ihdr[8] = 16;  // עומק ביט
ihdr[9] = 0;   // אפור
const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk('IHDR', ihdr),
  chunk('IDAT', deflateSync(raw, { level: 9 })),
  chunk('IEND', Buffer.alloc(0)),
]);
mkdirSync(dirname(output), { recursive: true });
writeFileSync(output, png);

console.log(`נכתב ${output} — ${size}×${size}, ${(tileMeters / size).toFixed(2)} מ׳ לפיקסל`);
console.log(`טווח גובה: ${minElevation.toFixed(1)} עד ${maxElevation.toFixed(1)} מ׳`);
console.log('\nבלוק להדבקה ל־src/content/terrains/<id>.json:\n');
console.log(JSON.stringify({
  heightField: {
    type: 'image',
    src: output.replace(/^public/, ''),
    width: size,
    height: size,
    encoding: 'normalized-16bit',
    minElevation: Number(minElevation.toFixed(2)),
    maxElevation: Number(maxElevation.toFixed(2)),
    itm: { east, north },
  },
}, null, 2));
