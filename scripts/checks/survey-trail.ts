/**
 * סקר תוואי השביל — המדידות שמאחורי המשימה «לנתק את שביל העפר מציר המשימה».
 *
 * הרצה: node scripts/run-ts.mjs scripts/checks/survey-trail.ts
 */
import { academyMissions } from '../../src/content/missions';
import { branchTrail, ridgeTrail, sampleTrail } from '../../src/content/terrainFeatures';
import { distanceBetween } from '../../src/engine/coordinates';
import { terrainHeight, terrainSlopeDegrees } from '../../src/engine/terrain';
import { distanceToPolyline } from '../../src/engine/trail';
import type { WorldPoint } from '../../src/types';

const trail = sampleTrail(ridgeTrail);

/**
 * שיפוע דרך נמדד על **קטע מייצג** ולא בין שתי דגימות סמוכות: בדגימה כל 6 מ׳
 * רעש התבליט (±2.4 מ׳ באורך גל קצר) לבדו מייצר שיפועים של עשרות אחוזים, וזו
 * מדידה של החספוס ולא של תוואי הדרך. חלון של 25 מ׳ הוא הקנה־מידה שבו מפרט של
 * דרך עפר מנוסח.
 */
export const GRADE_WINDOW_METERS = 25;

function gradientProfile(points: WorldPoint[]) {
  let maxGrade = 0;
  let maxSampleGrade = 0;
  let maxSlopeUnder = 0;
  let length = 0;
  const cumulative = [0];
  for (let index = 1; index < points.length; index += 1) {
    const run = distanceBetween(points[index - 1], points[index]);
    length += run;
    cumulative.push(length);
    if (run >= 0.01) {
      const rise = terrainHeight(points[index].x, points[index].z) - terrainHeight(points[index - 1].x, points[index - 1].z);
      maxSampleGrade = Math.max(maxSampleGrade, Math.abs(rise / run));
    }
    maxSlopeUnder = Math.max(maxSlopeUnder, terrainSlopeDegrees(points[index].x, points[index].z));
  }
  for (let index = 0; index < points.length; index += 1) {
    let end = index;
    while (end + 1 < points.length && cumulative[end] - cumulative[index] < GRADE_WINDOW_METERS) end += 1;
    const run = cumulative[end] - cumulative[index];
    if (run < GRADE_WINDOW_METERS * 0.8) break;
    const rise = terrainHeight(points[end].x, points[end].z) - terrainHeight(points[index].x, points[index].z);
    maxGrade = Math.max(maxGrade, Math.abs(rise / run));
  }
  return { maxGrade, maxSampleGrade, maxSlopeUnder, length };
}

/** אחוז הקו האווירי בין שתי נקודות שנמצא בתוך `within` מטרים מהשביל */
function chordNearTrail(from: WorldPoint, to: WorldPoint, within = 15, samples = 400) {
  let near = 0;
  for (let index = 0; index <= samples; index += 1) {
    const t = index / samples;
    const point = { x: from.x + (to.x - from.x) * t, z: from.z + (to.z - from.z) * t };
    if (distanceToPolyline(point, trail) < within) near += 1;
  }
  return (near / (samples + 1)) * 100;
}

/** כמה פעמים השביל חוצה את הקו האווירי, ובאיזה אחוז מאורך הציר */
function crossings(from: WorldPoint, to: WorldPoint) {
  const side = (point: WorldPoint) => Math.sign((to.x - from.x) * (point.z - from.z) - (to.z - from.z) * (point.x - from.x));
  const within = (point: WorldPoint) => {
    const lengthSquared = (to.x - from.x) ** 2 + (to.z - from.z) ** 2;
    const t = ((point.x - from.x) * (to.x - from.x) + (point.z - from.z) * (to.z - from.z)) / lengthSquared;
    return { inside: t >= 0 && t <= 1, t };
  };
  const found: number[] = [];
  for (let index = 1; index < trail.length; index += 1) {
    const a = trail[index - 1];
    const b = trail[index];
    if (side(a) === side(b)) continue;
    const mid = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
    const projection = within(mid);
    if (projection.inside) found.push(projection.t * 100);
  }
  return found;
}

const profile = gradientProfile(trail);
console.log('=== תוואי השביל הראשי ===');
console.log(`אורך ${profile.length.toFixed(0)} מ׳ · |dh/ds| בחלון ${GRADE_WINDOW_METERS} מ׳: ${(profile.maxGrade * 100).toFixed(1)}% · בין דגימות סמוכות ${(profile.maxSampleGrade * 100).toFixed(1)}% · שיפוע קרקע מרבי מתחתיו ${profile.maxSlopeUnder.toFixed(1)}°`);

if (branchTrail.length >= 2) {
  const branch = sampleTrail(branchTrail);
  const branchProfile = gradientProfile(branch);
  const junction = distanceToPolyline(branch[0], trail);
  console.log(`הסתעפות: אורך ${branchProfile.length.toFixed(0)} מ׳ · |dh/ds| בחלון: ${(branchProfile.maxGrade * 100).toFixed(1)}% · שיפוע קרקע מרבי ${branchProfile.maxSlopeUnder.toFixed(1)}° · מרחק הצומת מהציר הראשי ${junction.toFixed(1)} מ׳`);
} else {
  console.log('הסתעפות: לא מוגדרת');
}

console.log('\n=== מול המשימות ===');
academyMissions.forEach((mission) => {
  if (mission.movement === 'static') return;
  const toStart = distanceToPolyline(mission.start, trail);
  const toGoal = distanceToPolyline(mission.goal, trail);
  const near = chordNearTrail(mission.start, mission.goal);
  const crosses = crossings(mission.start, mission.goal);
  console.log(
    `${mission.code} ${mission.id}: התחלה→שביל ${toStart.toFixed(1)} מ׳ · יעד→שביל ${toGoal.toFixed(1)} מ׳ · `
    + `${near.toFixed(1)}% מהקו בתוך 15 מ׳ · ${crosses.length} חציות (${crosses.map((value) => `${value.toFixed(0)}%`).join(', ') || '—'})`,
  );
});
