import type { MissionLighting, MissionLoad } from '../types';

/**
 * פריסטי התאורה והראות של המשימות.
 *
 * שלוש קביעות מספיקות למוצר, ולכל אחת יש תפקיד אימוני ולא רק מראה: בבוקר בהיר
 * הראות מגיעה לרכסים הרחוקים והזיהוי החזותי אפשרי; באובך אחר הצהריים הרכס הרחוק
 * נעלם והמצפן הופך הכרחי; בלילה הראות יורדת לטווח הפנס והצעדים הופכים למדידה
 * היחידה.
 *
 * ⚠️ **מיקום גזרת האימון (קו רוחב/אורך), התאריך והשעות לא אומתו מול חומר
 * הקורס** — ראו docs/COURSE_CONTENT_MATRIX.md. מה שכן נשען על מקור חיצוני הוא
 * חישוב מיקום השמש עצמו (NOAA), ראו src/engine/sun.ts.
 */

/** קו הרוחב והאורך של גזרת האימון. ⚠️ ערך פנימי — אינו גזרה אמיתית. */
export const TRAINING_AREA_LATITUDE = 32.0;
export const TRAINING_AREA_LONGITUDE = 35.2;

/** אזור הזמן בשעון קיץ ישראלי */
export const TRAINING_AREA_UTC_OFFSET = 3;

/** אמצע אפריל — עונת האימונים; ‎100‎ הוא היום בשנה. */
const TRAINING_DAY_OF_YEAR = 100;

function preset(name: string, localHour: number, ambientScale: number): MissionLighting {
  return {
    latitude: TRAINING_AREA_LATITUDE,
    longitude: TRAINING_AREA_LONGITUDE,
    dayOfYear: TRAINING_DAY_OF_YEAR,
    localHour,
    utcOffsetHours: TRAINING_AREA_UTC_OFFSET,
    ambientScale,
    preset: name,
  };
}

/** בוקר בהיר: שמש נמוכה במזרח, צללים ארוכים, ראות ארוכה */
export const CLEAR_MORNING = preset('בוקר בהיר', 8.5, 1);

/** אחר הצהריים באובך: שמש במערב, הרכס הרחוק נעלם בערפל */
export const HAZY_AFTERNOON = preset('אחר הצהריים באובך', 15.5, 1);

/** לילה: השמש מתחת לאופק; מקור האור היחיד הוא הפנס */
export const NIGHT = preset('לילה', 23, 0.22);

/** הראות המטאורולוגית לכל פריסט, בק״מ */
export const CLEAR_MORNING_VISIBILITY_KM = 8;
export const HAZY_AFTERNOON_VISIBILITY_KM = 2.3;
/** ראות של 40 מ׳ — הטווח שבו זיהוי חזותי מרחוק מפסיק לעבוד */
export const NIGHT_VISIBILITY_KM = 0.04;

/** משימת אימון ללא ציוד ובלי לחץ זמן — ברירת המחדל של האקדמיה */
export const UNLOADED: MissionLoad = { loadKg: 0, timeLimitSeconds: null };

/**
 * ציוד אישי מלא. ⚠️ המשקל הוא ערך מימוש ולא נתון מהקורס.
 */
export const FIELD_LOAD_KG = 25;
