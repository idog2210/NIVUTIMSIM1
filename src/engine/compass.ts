/**
 * קבועי המצפן וההמרות שלו.
 *
 * הופרדו מרכיב התצוגה: הם נבדקים ישירות בבדיקות הקבלה ובחבילת ה־unit tests,
 * ורכיב React אינו המקום שממנו מייצאים חשבון.
 *
 * ⚠️ קונבנציית האלפיות ורוחב חץ ההכוונה לא אומתו מול חומר הקורס —
 * ראו docs/COURSE_CONTENT_MATRIX.md.
 */

/** מעגל אלפיות מלא */
export const MILS_PER_CIRCLE = 6400;

export function degreesToMils(degrees: number) {
  return Math.round((degrees * MILS_PER_CIRCLE) / 360);
}

/** רוחב חץ ההכוונה, במעלות. בתוך הטווח הזה «המחט בתוך החץ». */
export const HEADING_ARROW_HALF_WIDTH_DEGREES = 3;

/** קבוע ההתייצבות של המחט, בשניות. מחט אמיתית אינה נצמדת מיידית. */
export const NEEDLE_SETTLE_SECONDS = 0.6;

export type CompassUnits = 'degrees' | 'mils';

/** שם רוח השמיים הקרובה ביותר לאזימוט נתון */
export function cardinalName(heading: number) {
  const directions = ['צפון', 'צפון־מזרח', 'מזרח', 'דרום־מזרח', 'דרום', 'דרום־מערב', 'מערב', 'צפון־מערב'];
  return directions[Math.round(heading / 45) % 8];
}
