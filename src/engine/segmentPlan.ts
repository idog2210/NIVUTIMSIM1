import type { WorldPoint } from '../types';
import { azimuthBetween, distanceBetween, gridToMagnetic } from './coordinates';
import { naismithSeconds } from './locomotion';
import { MAX_APPROACH_SLOPE_DEGREES } from './movement.config';
import { terrainHeight } from './terrain';

/** מרווח דגימת הגובה לאורך מקטע, במטרים */
export const SEGMENT_SAMPLE_METERS = 5;

/**
 * נתוני מקטע מלאים — לא רק מרחק ואזימוט.
 *
 * הנתונים שמכריעים תכנון בשטח הם הפרש הגובה, מספר הצעדים לפי הכיול האישי והזמן
 * המשוער; בלעדיהם החניך בוחר את הקו הקצר במקום את הקו העביר. השיפוע המרבי נמדד
 * מול **אותו סף** שבו המנוע חוסם בפועל, כדי שהאזהרה במפה והחסימה בשטח יהיו אותו
 * כלל ולא שני כללים דומים — עד כה החניך יכול היה לשרטט מקטע ישר במעלה צוק בלי
 * שום אזהרה, ולגלות זאת רק כשנתקע.
 */
export type SegmentPlan = {
  distance: number;
  gridAzimuth: number;
  magneticAzimuth: number;
  ascent: number;
  descent: number;
  steps: number;
  seconds: number;
  maxSlopeDegrees: number;
  impassable: boolean;
};

export function planSegment(
  from: WorldPoint,
  to: WorldPoint,
  stepsPer100m: number,
  declinationDegrees = 0,
): SegmentPlan {
  const distance = distanceBetween(from, to);
  const divisions = Math.max(1, Math.ceil(distance / SEGMENT_SAMPLE_METERS));
  let ascent = 0;
  let descent = 0;
  let maxSlope = 0;
  let previous = terrainHeight(from.x, from.z);
  const step = distance / divisions;
  for (let index = 1; index <= divisions; index += 1) {
    const t = index / divisions;
    const height = terrainHeight(from.x + (to.x - from.x) * t, from.z + (to.z - from.z) * t);
    const rise = height - previous;
    if (rise > 0) ascent += rise; else descent -= rise;
    if (step > 0) maxSlope = Math.max(maxSlope, (Math.atan(Math.abs(rise) / step) * 180) / Math.PI);
    previous = height;
  }
  const gridAzimuth = azimuthBetween(from, to);
  return {
    distance,
    gridAzimuth,
    magneticAzimuth: gridToMagnetic(gridAzimuth, declinationDegrees),
    ascent,
    descent,
    steps: (distance / 100) * stepsPer100m,
    // ⚠️ Naismith (1892) הוא מקור חיצוני נקוב, אך התאמתו לקצב שהקורס מלמד
    // לא אומתה — ראו docs/COURSE_CONTENT_MATRIX.md.
    seconds: naismithSeconds([from, to]),
    maxSlopeDegrees: maxSlope,
    impassable: maxSlope > MAX_APPROACH_SLOPE_DEGREES,
  };
}
