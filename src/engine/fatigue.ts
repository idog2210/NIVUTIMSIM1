/**
 * מודל המצב הפיזי — עייפות, עומס וההשפעה שלהם על התנועה.
 *
 * עד כה החניך בסימולטור היה מכונה: מהירות קבועה, בלי עייפות, בלי משקל, וספירת
 * הצעדים הייתה פונקציה ליניארית מושלמת של המרחק. בשטח הכשל אינו קורה בדקה
 * הראשונה — הוא קורה אחרי 12 ק״מ, עם משקל על הגב, כשספירת הצעדים מתבלבלת
 * וכשאורך הצעד מתקצר. שלושת המקומות שבהם העייפות נכנסת הם בדיוק אלה: מהירות,
 * אורך צעד, ואמפליטודת הסחיפה.
 *
 * **הפונקציות כאן טהורות ובלי שום תלות** — זה מה שמאפשר להריץ את הרצת הבקרה של
 * 12 ק״מ כבדיקה מספרית ב־Node.
 *
 * ⚠️ **אף מקדם כאן לא אומת מול חומר הקורס ולא מול מקור פיזיולוגי מצוטט** — ראו
 * docs/COURSE_CONTENT_MATRIX.md. הם ערכי מימוש שנבחרו כך שהרצת הבקרה המוצהרת
 * (12 ק״מ עם 25 ק״ג) תגיע בדיוק לקצה הטווח המתואר.
 */

/**
 * העומס שביחס אליו המאמץ מוכפל. `1 + loadKg / 25` — כלומר 25 ק״ג על הגב שקולים
 * להליכה כפולה באורכה.
 */
export const FATIGUE_LOAD_REFERENCE_KG = 25;

/**
 * המאמץ המצטבר שבו העייפות מגיעה ל־1, ביחידות «מטרי מאמץ».
 *
 * 24,000 = 12 ק״מ שטח × מקדם עומס 2 (25 ק״ג) — כלומר הרצת הבקרה שבהגדרת
 * ההצלחה מגיעה בדיוק לקצה הסולם, ומשימת אקדמיה של 500 מ׳ ללא עומס מגיעה
 * ל־2% בלבד.
 */
export const FATIGUE_FULL_EFFORT_METERS = 24000;

/** מעלת שיפוע שמכפילה את המאמץ פי שניים בטיפוס */
export const FATIGUE_CLIMB_REFERENCE_DEGREES = 30;

/** ירידת המהירות המרבית בעייפות מלאה */
export const FATIGUE_MAX_SPEED_LOSS = 0.25;

/** התארכות מונה הצעדים המרבית בעייפות מלאה — הצעד מתקצר ב־12% */
export const FATIGUE_MAX_STEP_PENALTY = 0.12;

/** הגברת אמפליטודת הסחיפה בעייפות מלאה */
export const FATIGUE_MAX_DRIFT_AMPLIFICATION = 0.8;

/**
 * המאמץ שנצבר על תת־צעד אחד, ב«מטרי מאמץ».
 *
 * `surfaceMeters` הוא מרחק השטח המשופע ולא המרחק על המפה, ו־`slopeDegrees` חיובי
 * בטיפוס בלבד — ירידה אינה מוסיפה מאמץ מעבר למרחק עצמו.
 */
export function effortForSubStep(surfaceMeters: number, slopeDegrees: number, loadKg: number) {
  // עומס שאינו מספר סופי מתפרש כאפס ולא כ־NaN: ערך NaN היה מזהם את המהירות ואת
  // וקטור התנועה, והחניך פשוט לא היה זז — כשל שקט שקשה מאוד לאתר.
  const safeLoad = Number.isFinite(loadKg) ? Math.max(0, loadKg) : 0;
  const loadFactor = 1 + safeLoad / FATIGUE_LOAD_REFERENCE_KG;
  const climbFactor = 1 + Math.max(0, slopeDegrees) / FATIGUE_CLIMB_REFERENCE_DEGREES;
  return surfaceMeters * loadFactor * climbFactor;
}

/** העייפות שנגזרת ממאמץ מצטבר, בטווח 0–1 */
export function fatigueFromEffort(effortMeters: number) {
  return Math.max(0, Math.min(1, effortMeters / FATIGUE_FULL_EFFORT_METERS));
}

/** מכפיל המהירות בעייפות נתונה — 1.0 רענן, 0.75 בעייפות מלאה */
export function fatigueSpeedFactor(fatigue: number) {
  return 1 - FATIGUE_MAX_SPEED_LOSS * clamp01(fatigue);
}

/**
 * מכפיל מונה הצעדים. הצעד מתקצר, ולכן על אותו מרחק נצברים **יותר** צעדים —
 * וזו בדיוק הסיבה שספירת הצעדים מפסיקה להיות פונקציה ליניארית של המרחק.
 */
export function fatigueStepPenalty(fatigue: number) {
  return 1 + FATIGUE_MAX_STEP_PENALTY * clamp01(fatigue);
}

/** מכפיל אמפליטודת הסחיפה — עייף סוטה יותר */
export function fatigueDriftFactor(fatigue: number) {
  return 1 + FATIGUE_MAX_DRIFT_AMPLIFICATION * clamp01(fatigue);
}

/**
 * תיאור איכותי של העייפות. ה־HUD מציג מחוון ולא מספר: «73% עייפות» היה מחליף
 * תחושה במונה, וזה בדיוק מה שהמשימה מבקשת להימנע ממנו.
 */
export const FATIGUE_BANDS = [
  { upTo: 0.2, label: 'רענן' },
  { upTo: 0.45, label: 'מתחמם' },
  { upTo: 0.7, label: 'מרגיש את המשקל' },
  { upTo: 0.88, label: 'עייף' },
  { upTo: 1.01, label: 'שחוק' },
] as const;

export function fatigueLabel(fatigue: number) {
  const value = clamp01(fatigue);
  return (FATIGUE_BANDS.find((band) => value < band.upTo) ?? FATIGUE_BANDS[FATIGUE_BANDS.length - 1]).label;
}

function clamp01(value: number) {
  return Math.max(0, Math.min(1, value));
}
