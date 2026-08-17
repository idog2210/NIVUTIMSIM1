import type { SegmentAzimuth, WorldPoint } from '../types';
import { azimuthBetween, distanceBetween, gridToMagnetic, smallestAngleDifference } from './coordinates';

/**
 * ניתוח האזימוט **לכל מקטע בציר**, ולא של הקו האווירי מהזינוק אל היעד.
 *
 * קודם לכן התחקיר לקח את האזימוט שהוזן למקטע הראשון בלבד והשווה אותו לאזימוט
 * start→goal תחת התווית "נכון למקטע". חניך שתכנן ציר עוקף בן שלושה מקטעים והזין
 * לכל אחד את האזימוט הנכון סומן כטועה בעשרות מעלות, בעוד מי שרשם את הכיוון הכללי
 * ליעד קיבל 0° — כלומר המערכת העניקה ציר גס ותכננה כנגד תכנון נכון.
 */

/**
 * לאיזו דגימת ביצוע מתאימה כל נ.צ. מתוכננת.
 *
 * הבחירה היא הדגימה הקרובה ביותר לנ.צ., עם אילוץ מונוטוני: נ.צ. מאוחרת אינה
 * יכולה להתמפות לדגימה מוקדמת יותר, אחרת ציר שחוזר על עצמו היה מייצר אזימוט
 * ביצוע הפוך.
 */
function waypointIndices(plannedRoute: WorldPoint[], executedPath: WorldPoint[]) {
  const indices: number[] = [];
  let floor = 0;
  plannedRoute.forEach((waypoint) => {
    let bestIndex = floor;
    let bestDistance = Infinity;
    for (let index = floor; index < executedPath.length; index += 1) {
      const distance = distanceBetween(executedPath[index], waypoint);
      if (distance < bestDistance) {
        bestDistance = distance;
        bestIndex = index;
      }
    }
    indices.push(bestIndex);
    floor = bestIndex;
  });
  return indices;
}

/** ההפרש בין הזנה לאזימוט הנכון, מתורגם לסטייה במטרים בקצה מקטע באורך נתון */
export function lateralFromAzimuthError(errorDegrees: number, segmentLengthMeters: number) {
  return Math.abs(segmentLengthMeters * Math.tan(errorDegrees * Math.PI / 180));
}

export function analyzeSegmentAzimuths(
  plannedRoute: WorldPoint[],
  executedPath: WorldPoint[],
  azimuthInputs: Record<number, string>,
  declinationDegrees: number,
): SegmentAzimuth[] {
  if (plannedRoute.length < 2) return [];
  const walkedIndices = executedPath.length >= 2 ? waypointIndices(plannedRoute, executedPath) : null;

  return plannedRoute.slice(1).map((to, index) => {
    const from = plannedRoute[index];
    const plannedDistance = distanceBetween(from, to);
    const gridAzimuth = azimuthBetween(from, to);
    const magneticAzimuth = gridToMagnetic(gridAzimuth, declinationDegrees);
    const raw = azimuthInputs[index];
    const entered = raw !== undefined && raw.trim() !== '' && Number.isFinite(Number(raw)) ? Number(raw) : null;
    const azimuthError = entered === null ? null : smallestAngleDifference(entered, magneticAzimuth);

    let walkedGridAzimuth: number | null = null;
    if (walkedIndices) {
      const startIndex = walkedIndices[index];
      const endIndex = walkedIndices[index + 1];
      if (endIndex > startIndex) {
        walkedGridAzimuth = azimuthBetween(executedPath[startIndex], executedPath[endIndex]);
      }
    }

    return {
      index: index + 1,
      plannedDistance,
      gridAzimuth,
      magneticAzimuth,
      enteredAzimuth: entered,
      azimuthError,
      lateralAtEndMeters: azimuthError === null ? null : lateralFromAzimuthError(azimuthError, plannedDistance),
      walkedGridAzimuth,
    };
  });
}

/** שגיאת האזימוט הממוצעת על המקטעים שבהם בכלל הוזן אזימוט; null אם לא הוזן אף אחד */
export function meanAzimuthError(segments: SegmentAzimuth[]) {
  const errors = segments.map((segment) => segment.azimuthError).filter((value): value is number => value !== null);
  if (!errors.length) return null;
  return errors.reduce((sum, value) => sum + value, 0) / errors.length;
}
