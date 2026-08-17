import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

/**
 * מחולל סמל היישום.
 *
 * ה־EXE הארוז יצא עם סמל Electron גנרי, וכל חניך שהריץ אותו קיבל אזהרת
 * «מפרסם לא ידוע» על קובץ שנראה כמו בילד ניסיוני. סמל אינו מבטל את אזהרת
 * SmartScreen — רק חתימה דיגיטלית מבטלת אותה — אבל הוא ההבדל בין קובץ שנראה
 * כמו כלי הדרכה לבין קובץ שנראה כמו משהו שהורדת בטעות.
 *
 * הסמל נוצר בקוד ולא נשמר כנכס בינארי, כדי שיהיה ניתן לשחזור ולעריכה בלי כלי
 * גרפיקה: שינוי הפלטה כאן מייצר ICO חדש בהרצה אחת.
 *
 * הרצה: node scripts/make-icon.mjs
 */

const SIZE = 256;

/* פלטת המוצר — אותם ערכים שב־styles.css */
/** @type {[number, number, number]} */
const INK = [17, 25, 18];
/** @type {[number, number, number]} */
const SAGE_BRIGHT = [200, 214, 173];
/** @type {[number, number, number]} */
const COPPER = [210, 117, 77];
/** @type {[number, number, number]} */
const PAPER = [238, 228, 205];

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
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

function encodePng(pixels, size) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y += 1) {
    raw[y * (size * 4 + 1)] = 0; // filter: none
    pixels.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8; // bit depth
  header[9] = 6; // colour type RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** צייר עיגול/טבעת/מחט על מפת הפיקסלים */
function drawIcon(size) {
  const pixels = Buffer.alloc(size * size * 4);
  const centre = (size - 1) / 2;
  const outer = size * 0.46;
  const ring = size * 0.4;
  const ringWidth = size * 0.045;

  const put = (index, [r, g, b], alpha) => {
    // מיזוג alpha פשוט מעל מה שכבר צויר
    const previousAlpha = pixels[index + 3] / 255;
    const resultAlpha = alpha + previousAlpha * (1 - alpha);
    if (resultAlpha <= 0) return;
    pixels[index] = Math.round((r * alpha + pixels[index] * previousAlpha * (1 - alpha)) / resultAlpha);
    pixels[index + 1] = Math.round((g * alpha + pixels[index + 1] * previousAlpha * (1 - alpha)) / resultAlpha);
    pixels[index + 2] = Math.round((b * alpha + pixels[index + 2] * previousAlpha * (1 - alpha)) / resultAlpha);
    pixels[index + 3] = Math.round(resultAlpha * 255);
  };

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const index = (y * size + x) * 4;
      const dx = x - centre;
      const dy = y - centre;
      const radius = Math.hypot(dx, dy);

      // גוף כהה עגול
      const bodyEdge = Math.min(1, Math.max(0, outer - radius));
      if (bodyEdge > 0) put(index, INK, bodyEdge);

      // טבעת המצפן
      const ringDistance = Math.abs(radius - ring);
      const ringEdge = Math.min(1, Math.max(0, ringWidth - ringDistance));
      if (ringEdge > 0) put(index, SAGE_BRIGHT, ringEdge * 0.95);

      // סימוני רוחות שמיים בארבעה כיוונים
      const along = Math.max(Math.abs(dx), Math.abs(dy));
      const across = Math.min(Math.abs(dx), Math.abs(dy));
      if (across < size * 0.018 && along > ring - ringWidth * 2.6 && along < ring + ringWidth * 0.4) {
        put(index, PAPER, 0.9);
      }
    }
  }

  // מחט: משולש אדום צפונה ומשולש כהה דרומה
  const needleHalf = size * 0.075;
  const needleLength = size * 0.3;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const index = (y * size + x) * 4;
      const dx = x - centre;
      const dy = y - centre;
      if (dy < 0 && dy > -needleLength) {
        const width = needleHalf * (1 + dy / needleLength);
        if (Math.abs(dx) <= width) put(index, COPPER, 1);
      }
      if (dy > 0 && dy < needleLength) {
        const width = needleHalf * (1 - dy / needleLength);
        if (Math.abs(dx) <= width) put(index, PAPER, 0.92);
      }
    }
  }

  return pixels;
}

const png = encodePng(drawIcon(SIZE), SIZE);

/* עטיפת ICO: כותרת + רשומת תמונה אחת שגופה הוא PNG שלם (נתמך מ־Vista ואילך) */
const header = Buffer.alloc(6);
header.writeUInt16LE(0, 0); // reserved
header.writeUInt16LE(1, 2); // type: icon
header.writeUInt16LE(1, 4); // count
const entry = Buffer.alloc(16);
entry[0] = 0; // 0 = 256
entry[1] = 0;
entry[2] = 0; // palette
entry[3] = 0; // reserved
entry.writeUInt16LE(1, 4); // colour planes
entry.writeUInt16LE(32, 6); // bits per pixel
entry.writeUInt32LE(png.length, 8);
entry.writeUInt32LE(header.length + entry.length, 12);

const target = join(process.cwd(), 'build', 'icon.ico');
mkdirSync(dirname(target), { recursive: true });
writeFileSync(target, Buffer.concat([header, entry, png]));
console.log(`build/icon.ico נכתב — ${SIZE}×${SIZE}, ${(png.length / 1024).toFixed(1)}KB`);
