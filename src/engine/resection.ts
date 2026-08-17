import type { AzimuthSight, ResectionFix, WorldPoint } from '../types';
import { azimuthBetween, distanceBetween, magneticToGrid, smallestAngleDifference } from './coordinates';

/**
 * חיתוך אחורי — התשובה המקצועית לשאלה «איפה אני».
 *
 * החניך מודד אזימוט אל שני פרטי שטח מזוהים או יותר, משרטט מכל פרט קו אחורי
 * בכיוון ההפוך, והמפגש ביניהם הוא מיקומו. שלושה קווים כמעט לעולם אינם נחתכים
 * בנקודה אחת, והמשולש שנוצר — «משולש השגיאה» — הוא מדד הדיוק שהמנווט מקבל.
 *
 * זה מה שמחליף את חץ המיקום החי: במקום שהמחשב יענה על השאלה, החניך עונה עליה
 * ומקבל מדד לאיכות התשובה.
 *
 * ⚠️ המונחים («חיתוך», «חיתוך אחורי», «קביעת מיקום»), סף הדיוק הנדרש והשלב
 * בקורס שבו מותר להציג מיקום חי — לא אומתו מול חומר הקורס
 * (docs/COURSE_CONTENT_MATRIX.md).
 */

/**
 * הפרדה זוויתית מזערית בין שני קווי אזימוט שמתחתיה החיתוך אינו יציב.
 * מתחת ל־20° שגיאה של מעלה אחת מזיזה את נקודת המפגש בעשרות מטרים.
 */
export const MIN_USABLE_SEPARATION_DEGREES = 20;

/** טווח ההפרדה המומלץ, שבו החיתוך הכי יציב */
export const IDEAL_SEPARATION_RANGE: [number, number] = [60, 120];

export type BackBearing = {
  landmarkId: string;
  /** מיקום הפרט — ממנו יוצא הקו האחורי */
  landmark: WorldPoint;
  /** אזימוט הרשת שנמדד מהמנווט אל הפרט */
  gridAzimuth: number;
};

/** וקטור יחידה בכיוון אזימוט רשת נתון, במוסכמת הצירים של הפרויקט */
export function azimuthVector(gridAzimuth: number) {
  const radians = (gridAzimuth * Math.PI) / 180;
  return { x: Math.sin(radians), z: -Math.cos(radians) };
}

/**
 * נקודת המפגש של שני קווים אחוריים.
 *
 * מחזירה null כששני הקווים כמעט מקבילים — כלומר כשההפרדה הזוויתית קטנה מדי
 * מכדי שהחיתוך יהיה בעל משמעות.
 */
export function intersectBackBearings(a: BackBearing, b: BackBearing): WorldPoint | null {
  // הקו האחורי יוצא מהפרט בכיוון ההפוך לאזימוט שנמדד אליו.
  const dirA = azimuthVector(a.gridAzimuth + 180);
  const dirB = azimuthVector(b.gridAzimuth + 180);
  const determinant = dirA.x * -dirB.z - -dirB.x * dirA.z;
  if (Math.abs(determinant) < 1e-9) return null;
  const deltaX = b.landmark.x - a.landmark.x;
  const deltaZ = b.landmark.z - a.landmark.z;
  const t = (deltaX * -dirB.z - -dirB.x * deltaZ) / determinant;
  return { x: a.landmark.x + dirA.x * t, z: a.landmark.z + dirA.z * t };
}

/** ההפרדה הזוויתית הקטנה ביותר בין זוג קווים ברשימה */
export function minSeparationDegrees(bearings: BackBearing[]) {
  let smallest = 180;
  for (let i = 0; i < bearings.length; i += 1) {
    for (let j = i + 1; j < bearings.length; j += 1) {
      smallest = Math.min(smallest, smallestAngleDifference(bearings[i].gridAzimuth, bearings[j].gridAzimuth));
    }
  }
  return bearings.length < 2 ? 0 : smallest;
}

export type ResectionResult = {
  estimate: WorldPoint;
  /** קודקודי משולש השגיאה — נקודות המפגש של כל זוג קווים */
  vertices: WorldPoint[];
  trianglePerimeterMeters: number;
  minSeparationDegrees: number;
};

/**
 * החיתוך עצמו. שני קווים נותנים נקודה יחידה ומשולש באפס היקף; שלושה ומעלה
 * נותנים משולש שגיאה שמרכזו הוא ההערכה.
 */
export function resect(bearings: BackBearing[]): ResectionResult | null {
  if (bearings.length < 2) return null;
  const vertices: WorldPoint[] = [];
  for (let i = 0; i < bearings.length; i += 1) {
    for (let j = i + 1; j < bearings.length; j += 1) {
      const point = intersectBackBearings(bearings[i], bearings[j]);
      if (point) vertices.push(point);
    }
  }
  if (!vertices.length) return null;
  const estimate = {
    x: vertices.reduce((sum, point) => sum + point.x, 0) / vertices.length,
    z: vertices.reduce((sum, point) => sum + point.z, 0) / vertices.length,
  };
  let perimeter = 0;
  if (vertices.length > 2) {
    for (let index = 0; index < vertices.length; index += 1) {
      perimeter += distanceBetween(vertices[index], vertices[(index + 1) % vertices.length]);
    }
  }
  return {
    estimate,
    vertices,
    trianglePerimeterMeters: perimeter,
    minSeparationDegrees: minSeparationDegrees(bearings),
  };
}

/**
 * בניית חיתוך ממדידות שהחניך ביצע בשטח.
 *
 * המדידות נשמרות באזימוט **מגנטי** — זה מה שהמצפן מראה — ולכן ההמרה לאזימוט
 * רשת נעשית כאן, במקום אחד, ולא בכל אתר שרטוט בנפרד.
 */
export function resectFromSights(
  sights: AzimuthSight[],
  landmarkPositions: Record<string, WorldPoint>,
  declinationDegrees: number,
  actual: WorldPoint,
  t: number,
): ResectionFix | null {
  const bearings: BackBearing[] = [];
  const seen = new Set<string>();
  // מדידה חוזרת לאותו פרט אינה מוסיפה מידע ורק מנפחת את המשולש; נשמרת האחרונה.
  [...sights].reverse().forEach((sight) => {
    if (seen.has(sight.landmarkId)) return;
    const landmark = landmarkPositions[sight.landmarkId];
    if (!landmark) return;
    seen.add(sight.landmarkId);
    bearings.push({
      landmarkId: sight.landmarkId,
      landmark,
      gridAzimuth: magneticToGrid(sight.magneticAzimuth, declinationDegrees),
    });
  });
  const result = resect(bearings);
  if (!result) return null;
  return {
    landmarkIds: bearings.map((bearing) => bearing.landmarkId),
    estimate: result.estimate,
    actual: { ...actual },
    errorMeters: distanceBetween(result.estimate, actual),
    trianglePerimeterMeters: result.trianglePerimeterMeters,
    minSeparationDegrees: result.minSeparationDegrees,
    t,
  };
}

/**
 * האזימוט האמיתי מנקודה אל פרט — הערך שמולו נמדדת שגיאת המדידה בתחקיר.
 * אינו נחשף לחניך בזמן הניווט.
 */
export function trueAzimuthTo(from: WorldPoint, landmark: WorldPoint) {
  return azimuthBetween(from, landmark);
}
