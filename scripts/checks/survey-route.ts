/** סקר צפוף יותר לבחירת ציר משימה 03 ונקודות האימות שלו */
import { azimuthBetween, distanceBetween } from '../../src/engine/coordinates';
import { fbm, terrainHeight, terrainSlopeDegrees } from '../../src/engine/terrain';
import { distanceToTrail } from '../../src/engine/trail';

const wadiCenter = (x: number) => 0.36 * x + 55 + Math.sin(x / 70) * 9;
const forestBand = (x: number, z: number) => fbm(x * 0.008 + 12, z * 0.008 - 4, 3);

function isLocalExtreme(x: number, z: number, radius = 45) {
  const h = terrainHeight(x, z);
  let maxOther = -Infinity;
  let minOther = Infinity;
  for (let a = 0; a < 24; a += 1) {
    for (const r of [radius / 3, (radius * 2) / 3, radius]) {
      const angle = (a / 24) * Math.PI * 2;
      const other = terrainHeight(x + Math.cos(angle) * r, z + Math.sin(angle) * r);
      maxOther = Math.max(maxOther, other);
      minOther = Math.min(minOther, other);
    }
  }
  if (h > maxOther) return 'פסגה';
  if (h < minOther) return 'שקע';
  return null;
}

console.log('=== פסגות ושקעים מקומיים (רשת 25 מ׳, רדיוס 45 מ׳) ===');
const extremes: { kind: string; x: number; z: number; h: number }[] = [];
for (let x = -420; x <= 420; x += 25) {
  for (let z = -420; z <= 420; z += 25) {
    const kind = isLocalExtreme(x, z);
    if (kind) extremes.push({ kind, x, z, h: terrainHeight(x, z) });
  }
}
extremes.forEach((item) => {
  console.log(
    `${item.kind}  (${String(item.x).padStart(5)},${String(item.z).padStart(5)})  h=${item.h.toFixed(1).padStart(6)}  שביל=${distanceToTrail(item.x, item.z).toFixed(0).padStart(4)}m  ואדי=${Math.abs(item.z - wadiCenter(item.x)).toFixed(0).padStart(4)}m  יער=${forestBand(item.x, item.z).toFixed(2)}`,
  );
});

console.log('\n=== חציית הוואדי לאורך ציר x ===');
for (let x = -400; x <= 400; x += 100) {
  const z = wadiCenter(x);
  console.log(`x=${String(x).padStart(5)}  z=${z.toFixed(0).padStart(5)}  h=${terrainHeight(x, z).toFixed(1).padStart(6)}  שביל=${distanceToTrail(x, z).toFixed(0)}m`);
}

console.log('\n=== בדיקת עבירות של ציר מוצע ===');
function worstSlope(a: { x: number; z: number }, b: { x: number; z: number }, samples = 300) {
  let worst = 0;
  for (let i = 0; i < samples; i += 1) {
    const p0 = { x: a.x + ((b.x - a.x) * i) / samples, z: a.z + ((b.z - a.z) * i) / samples };
    const p1 = { x: a.x + ((b.x - a.x) * (i + 1)) / samples, z: a.z + ((b.z - a.z) * (i + 1)) / samples };
    const rise = Math.abs(terrainHeight(p1.x, p1.z) - terrainHeight(p0.x, p0.z));
    worst = Math.max(worst, (Math.atan(rise / Math.max(0.001, distanceBetween(p0, p1))) * 180) / Math.PI);
  }
  return worst;
}

const proposal = [
  { label: 'התחלה · גל האבנים', x: -246, z: 259 },
  { label: 'אימות 1 · קרקעית האגן', x: -150, z: 100 },
  { label: 'אימות 2 · חציית הוואדי', x: -60, z: 25 },
  { label: 'אימות 3 · השביל', x: 40, z: -30 },
  { label: 'יעד · מגדל האבן', x: 92, z: -88 },
];
proposal.forEach((point, index) => {
  const slope = terrainSlopeDegrees(point.x, point.z);
  console.log(
    `${point.label.padEnd(24)} (${String(point.x).padStart(5)},${String(point.z).padStart(5)}) h=${terrainHeight(point.x, point.z).toFixed(1).padStart(6)} slope=${slope.toFixed(1)}° שביל=${distanceToTrail(point.x, point.z).toFixed(0)}m ואדי=${Math.abs(point.z - wadiCenter(point.x)).toFixed(0)}m`,
  );
  if (index > 0) {
    const previous = proposal[index - 1];
    console.log(
      `    מקטע ${index}: ${distanceBetween(previous, point).toFixed(0)} מ׳ · אזימוט ${azimuthBetween(previous, point).toFixed(1)}° · שיפוע מרבי ${worstSlope(previous, point).toFixed(1)}°`,
    );
  }
});
