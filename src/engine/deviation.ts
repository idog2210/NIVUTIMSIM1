import type { DeviationEpisode, MissionEvent, PathSample, RouteCheckpoint, SegmentDeviation, WorldPoint } from '../types';
import { azimuthBetween, distanceBetween } from './coordinates';

/**
 * הסטייה הרוחבית של נקודה מציר המקטע a→b, במטרים (ערך מוחלט).
 * הטלה על הציר עצמו נחתכת ל־[0,1] כדי שנקודות לפני תחילת המקטע או אחרי סופו
 * לא ייצרו סטייה מדומה גדולה.
 */
function lateralOffset(point: WorldPoint, a: WorldPoint, b: WorldPoint) {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const lengthSquared = dx * dx + dz * dz;
  if (lengthSquared === 0) return distanceBetween(point, a);
  const t = Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.z - a.z) * dz) / lengthSquared));
  return Math.hypot(point.x - (a.x + dx * t), point.z - (a.z + dz * t));
}

/** ההטלה של נקודה על ציר המקטע, 0 בתחילתו ו־1 בסופו */
function projection(point: WorldPoint, a: WorldPoint, b: WorldPoint) {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const lengthSquared = dx * dx + dz * dz;
  if (lengthSquared === 0) return 0;
  return ((point.x - a.x) * dx + (point.z - a.z) * dz) / lengthSquared;
}

/**
 * הסטייה הרוחבית של הביצוע מכל מקטע מתוכנן.
 *
 * נקודות המסלול שבוצע משויכות למקטע לפי ההטלה הקרובה ביותר, ולכן מסלול שסטה
 * הרחק מהציר עדיין נמדד מול המקטע שהוא היה אמור להיות בו.
 */
export function segmentDeviations(plannedRoute: WorldPoint[], executedPath: WorldPoint[]): SegmentDeviation[] {
  if (plannedRoute.length < 2 || executedPath.length < 2) return [];
  const segments = plannedRoute.slice(1).map((to, index) => ({ from: plannedRoute[index], to }));

  const buckets: number[][] = segments.map(() => []);
  const finals: (number | null)[] = segments.map(() => null);

  executedPath.forEach((point) => {
    let bestIndex = 0;
    let bestOffset = Infinity;
    segments.forEach((segment, index) => {
      const offset = lateralOffset(point, segment.from, segment.to);
      if (offset < bestOffset) {
        bestOffset = offset;
        bestIndex = index;
      }
    });
    buckets[bestIndex].push(bestOffset);
    // "סטייה בסוף המקטע" = הדגימה שהגיעה הכי קרוב לסוף המקטע שאליו שויכה.
    const segment = segments[bestIndex];
    const t = projection(point, segment.from, segment.to);
    if (t >= 0.9) finals[bestIndex] = bestOffset;
  });

  return segments.map((segment, index) => ({
    index: index + 1,
    plannedDistance: distanceBetween(segment.from, segment.to),
    plannedAzimuth: azimuthBetween(segment.from, segment.to),
    maxLateralMeters: buckets[index].length ? Math.max(...buckets[index]) : 0,
    finalLateralMeters: finals[index] ?? (buckets[index].length ? buckets[index][buckets[index].length - 1] : 0),
  }));
}

/**
 * סף הסטייה שמעליו נחשב שהחניך ירד מהציר, במטרים, והמרחק המינימלי שבו הוא חייב
 * להישאר מעליו כדי שזו תיחשב סטייה ולא רעש הליכה.
 *
 * ⚠️ שני הערכים הם ברירת מחדל הנדסית שלא אומתה מול חומר הקורס
 * (docs/COURSE_CONTENT_MATRIX.md) ואינם מוצגים לחניך כדרישת הקורס.
 */
export const DEVIATION_THRESHOLD_METERS = 35;
export const DEVIATION_MIN_RUN_METERS = 40;

/** הסטייה הרוחבית המינימלית של נקודה מכל הציר המתוכנן */
export function lateralFromRoute(point: WorldPoint, plannedRoute: WorldPoint[]) {
  let closest = Infinity;
  for (let index = 1; index < plannedRoute.length; index += 1) {
    closest = Math.min(closest, lateralOffset(point, plannedRoute[index - 1], plannedRoute[index]));
  }
  return closest;
}

/**
 * מדדי הסטייה מהציר לאורך כל הניווט.
 *
 * `firstCrossDistance` הוא המרחק המצטבר שבו הסטייה חצתה לראשונה את רדיוס
 * ההצלחה — הנקודה שבה החניך כבר לא היה על הציר, גם אם עוד לא ידע זאת.
 */
export function crossTrackSummary(plannedRoute: WorldPoint[], executedPath: WorldPoint[], radiusMeters: number) {
  if (plannedRoute.length < 2 || executedPath.length < 1) {
    return { maxLateralMeters: 0, meanLateralMeters: 0, firstCrossDistance: null as number | null };
  }
  let travelled = 0;
  let max = 0;
  let sum = 0;
  let firstCrossDistance: number | null = null;
  executedPath.forEach((point, index) => {
    if (index > 0) travelled += distanceBetween(executedPath[index - 1], point);
    const offset = lateralFromRoute(point, plannedRoute);
    max = Math.max(max, offset);
    sum += offset;
    if (firstCrossDistance === null && offset > radiusMeters) firstCrossDistance = travelled;
  });
  return { maxLateralMeters: max, meanLateralMeters: sum / executedPath.length, firstCrossDistance };
}

/**
 * אפיזודת הסטייה הראשונה, לפי האלגוריתם שב־docs/NAVIGATION_DEBRIEF_RULES.md:
 * הקרנת כל דגימה על הציר המתוכנן, איתור הרגע שבו הסטייה חוצה את הסף ונשארת
 * מעליו לאורך מרחק מינימלי, וסיווגה לפי מה שקרה **אחריה**.
 *
 * הסיווג הוא ההבדל בין תחקיר שמדווח מספר לבין תחקיר שמלמד: «סטייה מתוקנת» היא
 * הצלחה, «שינוי תכנון הגיוני» היא החלטה, ו«סטייה שלא זוהתה» היא הכשל האמיתי.
 */
export function analyzeDeviation(
  plannedRoute: WorldPoint[],
  executedPath: PathSample[],
  events: MissionEvent[] = [],
  thresholdMeters = DEVIATION_THRESHOLD_METERS,
  minRunMeters = DEVIATION_MIN_RUN_METERS,
): DeviationEpisode | null {
  if (plannedRoute.length < 2 || executedPath.length < 2) return null;

  const cumulative: number[] = [0];
  for (let index = 1; index < executedPath.length; index += 1) {
    cumulative.push(cumulative[index - 1] + distanceBetween(executedPath[index - 1], executedPath[index]));
  }
  const offsets = executedPath.map((point) => lateralFromRoute(point, plannedRoute));

  for (let start = 0; start < offsets.length; start += 1) {
    if (offsets[start] <= thresholdMeters) continue;
    let end = start;
    while (end + 1 < offsets.length && offsets[end + 1] > thresholdMeters) end += 1;
    const run = cumulative[end] - cumulative[start];
    if (run < minRunMeters) {
      start = end;
      continue;
    }
    const maxLateralMeters = Math.max(...offsets.slice(start, end + 1));
    const recovered = end + 1 < offsets.length;
    const startSeconds = executedPath[start].t;
    // שינוי תכנון או עדכון סיפור דרך **אחרי** תחילת הסטייה הוא החלטה מודעת ולא כשל.
    const replanned = events.some((event) => (event.kind === 'route-change' || event.kind === 'story-change') && event.t >= startSeconds);
    return {
      startDistance: cumulative[start],
      startSeconds,
      maxLateralMeters,
      classification: replanned ? 'replanned' : recovered ? 'corrected' : 'unnoticed',
      recoveredDistance: recovered ? cumulative[end + 1] : null,
    };
  }
  return null;
}

/** מזהי נקודות האימות שהמסלול שבוצע עבר בתוך הרדיוס שלהן */
export function passedCheckpoints(checkpoints: RouteCheckpoint[], executedPath: WorldPoint[]) {
  return checkpoints
    .filter((checkpoint) => executedPath.some((point) => distanceBetween(point, checkpoint.position) <= checkpoint.radius))
    .map((checkpoint) => checkpoint.id);
}
