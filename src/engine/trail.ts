import type { WorldPoint } from '../types';
import { branchTrail, ridgeTrail, sampleTrail } from '../content/terrainFeatures';

/**
 * גיאומטריית השביל.
 *
 * הנתונים עצמם יושבים ב־`src/content/terrainFeatures.ts`; כאן רק החישובים
 * שהמנוע ומודל התנועה זקוקים להם. `distanceToTrail` נמדד מול הפוליליין
 * **המדגם** ולא מול נקודות הבקרה, כדי שמכפיל המהירות על השביל יתאים למקום
 * שבו הרצועה באמת נמצאת.
 */

/** חצי הרוחב של רצועת השביל במטרים — זהה לרוחב הגיאומטריה שנבנית ב־addTrail. */
export const TRAIL_HALF_WIDTH = 3.4;

/** מעבר לרוחב הזה מסתיימת השוליים הדרוכה של השביל וההליכה נחשבת שטח פתוח. */
export const TRAIL_SHOULDER_WIDTH = 5.6;

let polylineCache: WorldPoint[][] | null = null;

/**
 * כל תוואי השביל בעולם — הציר הראשי וההסתעפות.
 * ממוזכר: `surfaceSpeedFactor` נקראת בכל תת־צעד תנועה ואסור שתקצה מערך בכל פעם.
 */
export function trailPolylines(): WorldPoint[][] {
  if (!polylineCache) {
    polylineCache = branchTrail.length >= 2
      ? [sampleTrail(ridgeTrail), sampleTrail(branchTrail)]
      : [sampleTrail(ridgeTrail)];
  }
  return polylineCache;
}

function segmentDistance(point: WorldPoint, a: WorldPoint, b: WorldPoint) {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const lengthSquared = dx * dx + dz * dz;
  if (lengthSquared === 0) return Math.hypot(point.x - a.x, point.z - a.z);
  const t = Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.z - a.z) * dz) / lengthSquared));
  return Math.hypot(point.x - (a.x + dx * t), point.z - (a.z + dz * t));
}

/** המרחק המישורי מנקודה אל ציר השביל הקרוב ביותר, במטרים. */
export function distanceToTrail(x: number, z: number, paths: WorldPoint[][] = trailPolylines()) {
  const point = { x, z };
  let closest = Infinity;
  paths.forEach((path) => {
    for (let index = 1; index < path.length; index += 1) {
      closest = Math.min(closest, segmentDistance(point, path[index - 1], path[index]));
    }
  });
  return closest;
}

/** המרחק המינימלי מנקודה אל פוליליין נתון — משמש בסקרי השטח ובבדיקות הקבלה */
export function distanceToPolyline(point: WorldPoint, path: WorldPoint[]) {
  let closest = Infinity;
  for (let index = 1; index < path.length; index += 1) {
    closest = Math.min(closest, segmentDistance(point, path[index - 1], path[index]));
  }
  return closest;
}
