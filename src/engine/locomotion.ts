import type { WorldPoint } from '../types';
import { ascentDescent, distanceBetween, pathLength3D } from './coordinates';
import {
  SLOPE_SAMPLE_METERS,
  TOBLER_DECAY,
  TOBLER_MAX_KMH,
  TOBLER_OFFSET,
  TRAIL_SPEED_BONUS,
  WATER_DEPTH_SPEED_ANCHORS,
} from './movement.config';
import { channelSubmersionDepth, fbm, forestDensity, terrainHeight } from './terrain';
import { TRAIL_HALF_WIDTH, TRAIL_SHOULDER_WIDTH, distanceToTrail } from './trail';

/**
 * מודל התנועה. **כל** קבועי הכיול מוגדרים ב־`movement.config.ts` ורק עוברים כאן
 * הלאה, כדי שלא יהיה בפרויקט שום מספר תנועה שמופיע בשני מקומות.
 *
 * מקור מהירות ההליכה: Tobler, W. (1993) "Three Presentations on Geographical
 * Analysis and Modeling", NCGIA Technical Report 93-1 — ‎W = 6·exp(-3.5·|S+0.05|)‎
 * קמ״ש. במישור: 5.04 קמ״ש = 1.40 מ׳/שנייה; בטיפוס 30°: 0.19 מ׳/שנייה.
 * לא מאומת מול חומר הקורס — ראו docs/COURSE_CONTENT_MATRIX.md.
 */
export {
  ACCELERATION_RATE,
  BACKWARD_MULTIPLIER,
  BLOCKED_SLOPE_MESSAGE_DEGREES,
  DECELERATION_RATE,
  MAX_APPROACH_SLOPE_DEGREES,
  MAX_LOCAL_SLOPE_DEGREES,
  RUN_MULTIPLIER,
  SLOPE_SAMPLE_METERS,
  RUN_STEP_LENGTH_FACTOR,
  TRAIL_SPEED_BONUS,
  TURN_RATE_DEG_PER_SECOND,
  WATER_DEPTH_SPEED_ANCHORS,
} from './movement.config';

/**
 * ⚠️ מודל סחיפת הכיוון — כל הקבועים כאן הם ברירות מחדל **בלתי־מאומתות**.
 * אמפליטודת הסחיפה, מקדמי ההגברה בשיפוע רוחבי ובצמחייה ומרווח האימות הנדרש
 * לא אומתו מול חומר הקורס ולא מול הנחיית מדריך מוסמך
 * (ראו docs/COURSE_CONTENT_MATRIX.md).
 *
 * הסחיפה מתקדמת לפי **מרחק** ולא לפי זמן: אדם סוטה מהאזימוט תוך כדי צעידה, לא
 * תוך כדי עמידה. מחזור של 35 מ׳ שקול ל־25 שניות במהירות ההליכה הנומינלית
 * (1.40 מ׳/שנייה), שהיא הניסוח שבמשימה.
 */
export const DRIFT_PERIOD_METERS = 35;

/** אמפליטודת הסחיפה למחזור אחד, במעלות */
export const DRIFT_AMPLITUDE_DEGREES = 3;

/**
 * סחיפה שיטתית — הנטייה הקבועה של אדם לגרוע מעלות לצד אחד לכל מטר הליכה.
 *
 * ⚠️ קבוע נוסף שאינו מופיע בהנחיית המשימה. בלעדיו רעש בעל תוחלת אפס מתקזז על
 * פני 500 מ׳ ומייצר בממוצע 10–16 מ׳ סטייה בלבד, כלומר תת־סף לדרישת ה־25 מ׳,
 * ובחלק מהכיוונים אפילו 0 מ׳ (נמדד ב־scripts/checks/drift.ts). 0.018°/מ׳ =
 * 1.8° לכל 100 מ׳. לא מאומת — ראו docs/COURSE_CONTENT_MATRIX.md.
 */
export const SYSTEMATIC_DRIFT_DEGREES_PER_METER = 0.018;

/** שיפוע רוחבי שמעליו הסחיפה מוגברת */
export const DRIFT_CROSS_SLOPE_TRIGGER_DEGREES = 12;
export const DRIFT_CROSS_SLOPE_AMPLIFICATION = 1.6;

/** צפיפות יער שמעליה הסחיפה מוגברת */
export const DRIFT_FOREST_TRIGGER = 0.53;
export const DRIFT_FOREST_AMPLIFICATION = 2;

/** המרווח שבו החניך אמור לאמת כיוון מול נקודת מטרה או מול המצפן, במטרים */
export const DRIFT_VERIFICATION_INTERVAL_METERS: [number, number] = [100, 150];

/**
 * רעש חלק וחד־ממדי בטווח [-1,1] לאורך ציר המרחק. נגזר מ־fbm הקיים עם קואורדינטת
 * z קבועה, כדי שלא ייווצר מחולל רעש שני בפרויקט.
 */
export function driftNoise(phaseMeters: number) {
  return (fbm(phaseMeters / DRIFT_PERIOD_METERS, 41.7, 3) - 0.5) * 2;
}

/** מקדם ההגברה של הסחיפה בנקודה ובכיוון תנועה נתונים */
export function driftAmplification(crossSlopeDegrees: number, forest: number) {
  const slopeFactor = Math.abs(crossSlopeDegrees) > DRIFT_CROSS_SLOPE_TRIGGER_DEGREES ? DRIFT_CROSS_SLOPE_AMPLIFICATION : 1;
  const forestFactor = forest > DRIFT_FOREST_TRIGGER ? DRIFT_FOREST_AMPLIFICATION : 1;
  return slopeFactor * forestFactor;
}

/**
 * שיעור הסחיפה במעלות לכל מטר הליכה. אינטגרציה שלו על פני המסלול היא הסטייה
 * שהשטח הזריק לציר ההליכה.
 */
export function driftDegreesPerMeter(phaseMeters: number, crossSlopeDegrees: number, forest: number) {
  const wobble = (DRIFT_AMPLITUDE_DEGREES / DRIFT_PERIOD_METERS) * driftNoise(phaseMeters);
  return (wobble + SYSTEMATIC_DRIFT_DEGREES_PER_METER) * driftAmplification(crossSlopeDegrees, forest);
}

/** השיפוע הניצב לכיוון התנועה, במעלות — הצד שאליו רגל אחת "מחליקה" */
export function crossSlopeDegrees(x: number, z: number, directionX: number, directionZ: number) {
  const grade = directionalGrade(x, z, -directionZ, directionX);
  return (Math.atan(grade) * 180) / Math.PI;
}

/**
 * הסחיפה שנצברת לאורך צעד אחד של `moved` מטרים בנקודה ובכיוון נתונים, במעלות.
 * מקור אמת יחיד: המנוע קורא לה בכל פריים, ובדיקת הקבלה מריצה אותה כמות שהיא.
 */
export function driftStepDegrees(x: number, z: number, directionX: number, directionZ: number, phaseMeters: number, moved: number) {
  const cross = crossSlopeDegrees(x, z, directionX, directionZ);
  return driftDegreesPerMeter(phaseMeters, cross, forestDensity(x, z)) * moved;
}

/** מהירות ההליכה במטרים לשנייה עבור שיפוע נתון (Δh/Δxy) בכיוון התנועה. */
export function hikingSpeed(grade: number) {
  return (TOBLER_MAX_KMH * Math.exp(-TOBLER_DECAY * Math.abs(grade + TOBLER_OFFSET))) / 3.6;
}

/** מכפיל המהירות מהיטבעות במים, לפי עומק — ראו WATER_DEPTH_SPEED_ANCHORS. */
export function waterSpeedMultiplier(depthMeters: number): number {
  const anchors = WATER_DEPTH_SPEED_ANCHORS;
  if (depthMeters <= anchors[0][0]) return anchors[0][1];
  const last = anchors[anchors.length - 1];
  if (depthMeters >= last[0]) return last[1];
  for (let index = 0; index < anchors.length - 1; index += 1) {
    const [d0, s0] = anchors[index];
    const [d1, s1] = anchors[index + 1];
    if (depthMeters <= d1) {
      const t = (depthMeters - d0) / (d1 - d0);
      return s0 + (s1 - s0) * t;
    }
  }
  return last[1];
}

/** השיפוע בכיוון התנועה, נמדד על בסיס SLOPE_SAMPLE_METERS סביב הנקודה. */
export function directionalGrade(x: number, z: number, directionX: number, directionZ: number) {
  const length = Math.hypot(directionX, directionZ);
  if (length === 0) return 0;
  const dx = (directionX / length) * SLOPE_SAMPLE_METERS;
  const dz = (directionZ / length) * SLOPE_SAMPLE_METERS;
  return (terrainHeight(x + dx, z + dz) - terrainHeight(x - dx, z - dz)) / (SLOPE_SAMPLE_METERS * 2);
}

/** מכפיל המשטח: 1.25 על השביל, 1.0 בשטח פתוח, עם מעבר רך בשוליים, כפול היטבעות במים */
export function surfaceSpeedFactor(x: number, z: number) {
  const distance = distanceToTrail(x, z);
  const trailFactor = distance <= TRAIL_HALF_WIDTH
    ? TRAIL_SPEED_BONUS
    : distance >= TRAIL_SHOULDER_WIDTH
      ? 1
      : TRAIL_SPEED_BONUS + (1 - TRAIL_SPEED_BONUS) * (distance - TRAIL_HALF_WIDTH) / (TRAIL_SHOULDER_WIDTH - TRAIL_HALF_WIDTH);
  return trailFactor * waterSpeedMultiplier(channelSubmersionDepth(x, z));
}

/* ------------------------------------------------------------ מודל הצעד */

/**
 * יחידת הספירה. הקורס הישראלי סופר **צעד כפול** — מחזור שלם של אותה רגל — ולכן
 * המספר שהחניך מזין תלוי ביחידה שבה הוא מדד אותו בשטח.
 *
 * ⚠️ ההבחנה בין צעד בודד לצעד כפול והטווח הנומינלי לכל אחד מהם לא אומתו מול
 * חומר הקורס — ראו docs/COURSE_CONTENT_MATRIX.md.
 */
export type StepUnit = 'single' | 'double';

export const STEP_UNIT_LABEL: Record<StepUnit, string> = {
  single: 'צעד בודד',
  double: 'צעד כפול',
};

/**
 * קיצור הצעד בטיפוס, לכל מעלת שיפוע. ‎-1.2%‎ למעלה: בטיפוס 25° הצעד מתקצר ב־30%.
 * ⚠️ ערך מימוש שלא אומת מול חומר הקורס.
 */
export const STEP_CLIMB_SHORTENING_PER_DEGREE = 0.012;

/** התארכות הצעד בירידה מתונה, לכל מעלה, עד לזווית שמעליה הוא מתקצר בחזרה. */
export const STEP_DESCENT_LENGTHENING_PER_DEGREE = 0.006;
export const STEP_DESCENT_LENGTHENING_LIMIT_DEGREES = 12;

/** הצעד לעולם אינו מתקצר מתחת ליחס הזה מאורכו במישור. */
export const MIN_STEP_LENGTH_RATIO = 0.45;

/**
 * אורך הצעד בפועל בשיפוע נתון, ביחס לאורכו במישור.
 *
 * שיפוע חיובי = טיפוס. בטיפוס הצעד מתקצר; בירידה מתונה הוא מתארך; בירידה תלולה
 * הוא מתקצר בחזרה, כי בולמים במקום לפסוע.
 */
export function stepLengthFactor(slopeDegrees: number) {
  if (slopeDegrees >= 0) {
    return Math.max(MIN_STEP_LENGTH_RATIO, 1 - STEP_CLIMB_SHORTENING_PER_DEGREE * slopeDegrees);
  }
  const descent = -slopeDegrees;
  if (descent <= STEP_DESCENT_LENGTHENING_LIMIT_DEGREES) {
    return 1 + STEP_DESCENT_LENGTHENING_PER_DEGREE * descent;
  }
  const peak = 1 + STEP_DESCENT_LENGTHENING_PER_DEGREE * STEP_DESCENT_LENGTHENING_LIMIT_DEGREES;
  return Math.max(MIN_STEP_LENGTH_RATIO, peak - 0.01 * (descent - STEP_DESCENT_LENGTHENING_LIMIT_DEGREES));
}

/**
 * כמה צעדים נצברים על תת־צעד אחד.
 *
 * `surfaceMeters` הוא מרחק השטח (המשופע) ולא המרחק על המפה, ולכן טיפוס «עולה»
 * בצעדים כמו שהוא עולה בשטח. `stepsPer100m` הוא הכיול האישי במישור.
 */
export function stepsForSubStep(surfaceMeters: number, slopeDegrees: number, stepsPer100m: number) {
  const levelStepLength = 100 / Math.max(1, stepsPer100m);
  return surfaceMeters / (levelStepLength * stepLengthFactor(slopeDegrees));
}

/* ------------------------------------------------------------ מדדי מסלול */

/**
 * הערכת זמן לפי Naismith (1892): 1 שעה ל־5 ק״מ מישוריים ועוד שעה לכל 600 מ׳ טיפוס.
 * מוצגת בתחקיר לצד הזמן בפועל. הטיפוס נאסף מדגימות המסלול, שמרווחות ≥3 מ׳ זו מזו.
 */
export function naismithSeconds(path: WorldPoint[]) {
  let planar = 0;
  let ascent = 0;
  for (let index = 1; index < path.length; index += 1) {
    planar += distanceBetween(path[index - 1], path[index]);
    const rise = terrainHeight(path[index].x, path[index].z) - terrainHeight(path[index - 1].x, path[index - 1].z);
    if (rise > 0) ascent += rise;
  }
  return planar / (5000 / 3600) + (ascent / 600) * 3600;
}

/** מרחק השטח לאורך פוליליין, עם דוגם הגובה של הפרויקט */
export function surfaceDistance(points: WorldPoint[]) {
  return pathLength3D(points, terrainHeight);
}

/** טיפוס וירידה מצטברים לאורך פוליליין, עם דוגם הגובה של הפרויקט */
export function routeRelief(points: WorldPoint[]) {
  return ascentDescent(points, terrainHeight);
}
