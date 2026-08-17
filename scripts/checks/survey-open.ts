/** בחירת ציר משימה 02: רגל אחת בשטח פתוח, ללא מעקה וללא עוגן צמוד ליעד */
import { azimuthBetween, distanceBetween } from '../../src/engine/coordinates';
import { fbm, terrainHeight, terrainSlopeDegrees } from '../../src/engine/terrain';
import { distanceToTrail } from '../../src/engine/trail';

const forestBand = (x: number, z: number) => fbm(x * 0.008 + 12, z * 0.008 - 4, 3);
const EXISTING_ANCHORS = [
  { label: 'מגדל', x: 92, z: -88 },
  { label: 'תורן', x: -190, z: -315 },
  { label: 'גל אבנים', x: -246, z: 259 },
];

function worstSlope(a: { x: number; z: number }, b: { x: number; z: number }, samples = 240) {
  let worst = 0;
  for (let i = 0; i < samples; i += 1) {
    const p0 = { x: a.x + ((b.x - a.x) * i) / samples, z: a.z + ((b.z - a.z) * i) / samples };
    const p1 = { x: a.x + ((b.x - a.x) * (i + 1)) / samples, z: a.z + ((b.z - a.z) * (i + 1)) / samples };
    const rise = Math.abs(terrainHeight(p1.x, p1.z) - terrainHeight(p0.x, p0.z));
    worst = Math.max(worst, (Math.atan(rise / Math.max(0.001, distanceBetween(p0, p1))) * 180) / Math.PI);
  }
  return worst;
}

const minAnchorDistance = (p: { x: number; z: number }) =>
  Math.min(...EXISTING_ANCHORS.map((anchor) => distanceBetween(p, anchor)));

const open: { x: number; z: number }[] = [];
for (let x = -420; x <= 420; x += 20) {
  for (let z = -420; z <= 420; z += 20) {
    if (forestBand(x, z) > 0.46) continue;
    if (terrainSlopeDegrees(x, z) > 10) continue;
    if (distanceToTrail(x, z) < 70) continue;
    if (minAnchorDistance({ x, z }) < 170) continue;
    open.push({ x, z });
  }
}
console.log(`${open.length} נקודות פתוחות עומדות בכל האילוצים`);

const pairs: { a: { x: number; z: number }; b: { x: number; z: number }; d: number; az: number; worst: number }[] = [];
for (const a of open) {
  for (const b of open) {
    const d = distanceBetween(a, b);
    if (d < 235 || d > 275) continue;
    const worst = worstSlope(a, b);
    if (worst > 18) continue;
    pairs.push({ a, b, d, az: azimuthBetween(a, b), worst });
  }
}
pairs.sort((left, right) => left.worst - right.worst);
console.log(`${pairs.length} זוגות אפשריים; עשרת הטובים ביותר:`);
pairs.slice(0, 10).forEach((pair) => {
  console.log(
    `(${String(pair.a.x).padStart(5)},${String(pair.a.z).padStart(5)}) → (${String(pair.b.x).padStart(5)},${String(pair.b.z).padStart(5)})  ${pair.d.toFixed(0)} מ׳  אזימוט ${pair.az.toFixed(1)}°  שיפוע מרבי ${pair.worst.toFixed(1)}°  עוגן קרוב ${minAnchorDistance(pair.b).toFixed(0)} מ׳  יער ${forestBand(pair.b.x, pair.b.z).toFixed(2)}`,
  );
});
