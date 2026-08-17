import { WORLD_HALF_SIZE } from './coordinates';
import { channelDistance, currentHeightField, seededRandom, terrainSlopeDegrees } from './terrain';
import type { WorldPoint } from '../types';

/**
 * דגימת נקודת התחלה ויעד לגזרה שנוצרה מ־seed חדש.
 *
 * **בלי זה, «ניווט חדש באותו קושי» היה מציב את החניך באוויר.** נקודות ההתחלה
 * והיעד של כל משימה נסקרו ידנית מול הגזרה של seed הסקר — הן יושבות על כתף מתונה,
 * במרחק מהאפיק, עם קו ראייה סביר. ברגע ש־seed חדש מזיז כל גבעה וכל אפיק, אותן
 * קואורדינטות עלולות ליפול על קיר של 40° או לתוך קרקעית ערוץ, ואז המשימה אינה
 * ניתנת לביצוע בכלל.
 *
 * כאן נדגם זוג חדש **תחת אותם אילוצים שהסקר הידני קיים**: קרקע מתונה בשתי
 * הנקודות, מרחק מהאפיק, מרווח מגבול הגזרה, ומרחק אווירי בטווח של ±12% מזה של
 * המשימה המקורית — כך שאורך הניווט, ואיתו הקושי, נשמר.
 *
 * ⚠️ ספי השיפוע והמרווח נבחרו מתוך הסקר הידני של הגזרה הקיימת ולא אומתו מול
 * חומר הקורס — ראו docs/COURSE_CONTENT_MATRIX.md.
 */

/** שיפוע מרבי שעליו מותר להציב נקודת התחלה או יעד, במעלות */
export const MAX_ENDPOINT_SLOPE_DEGREES = 18;

/** מרווח מזערי מקרקעית אפיק, במטרים */
export const MIN_ENDPOINT_CHANNEL_METERS = 30;

/** מרווח מזערי מגבול הגזרה, במטרים */
export const MIN_ENDPOINT_EDGE_METERS = 220;

/** הסטייה המותרת באורך הרגל מול המשימה המקורית */
export const ENDPOINT_SPAN_TOLERANCE = 0.12;

function usable(x: number, z: number) {
  if (Math.abs(x) > WORLD_HALF_SIZE - MIN_ENDPOINT_EDGE_METERS) return false;
  if (Math.abs(z) > WORLD_HALF_SIZE - MIN_ENDPOINT_EDGE_METERS) return false;
  if (terrainSlopeDegrees(x, z) > MAX_ENDPOINT_SLOPE_DEGREES) return false;
  const distance = channelDistance(x, z);
  return !Number.isFinite(distance) || distance > MIN_ENDPOINT_CHANNEL_METERS;
}

export type EndpointPair = { start: WorldPoint; goal: WorldPoint };

/**
 * דוגם זוג נקודות בגזרה הפעילה. מחזיר `null` אם לא נמצא זוג — הקורא נשאר אז עם
 * הנקודות המקוריות, וזו התנהגות מכוונת: עדיף ניווט על נקודות הסקר מאשר משימה
 * שנפלה.
 */
export function sampleMissionEndpoints(spanMeters: number, seed: number): EndpointPair | null {
  const random = seededRandom(seed ^ 0x2b91d7);
  const reach = WORLD_HALF_SIZE - MIN_ENDPOINT_EDGE_METERS;
  for (let attempt = 0; attempt < 6000; attempt += 1) {
    const sx = (random() - 0.5) * 2 * reach;
    const sz = (random() - 0.5) * 2 * reach;
    if (!usable(sx, sz)) continue;
    // היעד נדגם על מעגל סביב ההתחלה, ולכן אורך הרגל נשמר בבנייה ולא בסינון.
    const angle = random() * Math.PI * 2;
    const span = spanMeters * (1 - ENDPOINT_SPAN_TOLERANCE + random() * ENDPOINT_SPAN_TOLERANCE * 2);
    const gx = sx + Math.cos(angle) * span;
    const gz = sz + Math.sin(angle) * span;
    if (!usable(gx, gz)) continue;
    return {
      start: { x: Math.round(sx), z: Math.round(sz) },
      goal: { x: Math.round(gx), z: Math.round(gz) },
    };
  }
  return null;
}

/**
 * האם הגזרה הפעילה היא זו שהתוכן נסקר מולה. כשהתשובה שלילית, כל מה שנשען על
 * סקר ידני — עוגני נוף, נקודות אימות, רגליים עם עקיפה מכוונת — אינו בתוקף.
 */
export function isSurveyedTerrain() {
  const field = currentHeightField();
  return field.profile.seed === field.profile.surveySeed;
}
