/**
 * סקר שטח חד־פעמי לבחירת נקודות ההתחלה, היעד ונקודות האימות של משימות 02 ו־03.
 * אינו בדיקת קבלה — הוא כלי בחירה שמונע קביעת קואורדינטות "לפי תחושה".
 */
import { azimuthBetween, distanceBetween } from '../../src/engine/coordinates';
import { fbm, terrainHeight, terrainSlopeDegrees } from '../../src/engine/terrain';
import { distanceToTrail } from '../../src/engine/trail';

const forestBand = (x: number, z: number) => fbm(x * 0.008 + 12, z * 0.008 - 4, 3);

function describe(label: string, x: number, z: number) {
  console.log(
    `${label.padEnd(22)} (${String(x).padStart(5)},${String(z).padStart(5)})  h=${terrainHeight(x, z).toFixed(1).padStart(6)}  slope=${terrainSlopeDegrees(x, z).toFixed(1).padStart(5)}°  forest=${forestBand(x, z).toFixed(2)}  trail=${distanceToTrail(x, z).toFixed(0)}m`,
  );
}

/** האם השיפוע לאורך כל הקו בין שתי נקודות נשאר מתחת לסף החסימה */
function walkable(a: { x: number; z: number }, b: { x: number; z: number }, samples = 200) {
  let worst = 0;
  for (let i = 0; i < samples; i += 1) {
    const t0 = i / samples;
    const t1 = (i + 1) / samples;
    const p0 = { x: a.x + (b.x - a.x) * t0, z: a.z + (b.z - a.z) * t0 };
    const p1 = { x: a.x + (b.x - a.x) * t1, z: a.z + (b.z - a.z) * t1 };
    const rise = Math.abs(terrainHeight(p1.x, p1.z) - terrainHeight(p0.x, p0.z));
    const run = Math.max(0.001, distanceBetween(p0, p1));
    worst = Math.max(worst, (Math.atan(rise / run) * 180) / Math.PI);
  }
  return worst;
}

console.log('=== מועמדים לשטח פתוח (משימה 02) ===');
// שטח פתוח = forestBand נמוך, שיפוע מתון, מרוחק מהשביל כדי שלא ישמש מעקה.
const openCandidates: { x: number; z: number }[] = [];
for (let x = -430; x <= 430; x += 40) {
  for (let z = -430; z <= 430; z += 40) {
    if (forestBand(x, z) > 0.44) continue;
    if (terrainSlopeDegrees(x, z) > 9) continue;
    if (distanceToTrail(x, z) < 60) continue;
    openCandidates.push({ x, z });
  }
}
console.log(`נמצאו ${openCandidates.length} נקודות פתוחות`);

let best: { a: { x: number; z: number }; b: { x: number; z: number }; worst: number } | null = null;
for (const a of openCandidates) {
  for (const b of openCandidates) {
    const d = distanceBetween(a, b);
    if (d < 230 || d > 280) continue;
    const worst = walkable(a, b);
    if (worst > 20) continue;
    if (!best || worst < best.worst) best = { a, b, worst };
  }
}
if (best) {
  console.log(
    `הזוג הטוב ביותר: התחלה (${best.a.x},${best.a.z}) יעד (${best.b.x},${best.b.z}) מרחק ${distanceBetween(best.a, best.b).toFixed(0)} מ׳ אזימוט ${azimuthBetween(best.a, best.b).toFixed(1)}° שיפוע מרבי בציר ${best.worst.toFixed(1)}°`,
  );
  describe('התחלה 02', best.a.x, best.a.z);
  describe('יעד 02', best.b.x, best.b.z);
}

console.log('\n=== מקסימומים ומינימומים מקומיים (מועמדים לנקודות אימות) ===');
function isLocalExtreme(x: number, z: number, radius = 45) {
  const h = terrainHeight(x, z);
  let maxOther = -Infinity;
  let minOther = Infinity;
  for (let a = 0; a < 16; a += 1) {
    for (const r of [radius / 2, radius]) {
      const angle = (a / 16) * Math.PI * 2;
      const other = terrainHeight(x + Math.cos(angle) * r, z + Math.sin(angle) * r);
      maxOther = Math.max(maxOther, other);
      minOther = Math.min(minOther, other);
    }
  }
  if (h > maxOther) return 'פסגה';
  if (h < minOther) return 'שקע';
  return null;
}
for (let x = -400; x <= 400; x += 50) {
  for (let z = -400; z <= 400; z += 50) {
    const kind = isLocalExtreme(x, z);
    if (kind) describe(kind, x, z);
  }
}
