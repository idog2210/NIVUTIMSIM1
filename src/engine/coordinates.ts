import type { WorldPoint } from '../types';

/**
 * צלע גזרת האימון, במטרים.
 *
 * הוגדל מ־1000 ל־3000: בעולם של קילומטר המקטע הארוך ביותר האפשרי היה 1.4 ק״מ
 * אלכסונית ובפועל מומש מקטע יחיד של 767 מ׳, בעוד מקטע אקדמיה טיפוסי הוא 1–3
 * ק״מ עם 4–8 קטעים. סיפור דרך אמיתי — רצף נקודות זיהוי ואימות לאורך ציר —
 * פשוט לא נכנס לתוך קילומטר רבוע.
 *
 * ההגדלה גוררת שלוש חובות שמומשו יחד איתה: חלוקת השטח ל־chunks
 * (`terrainChunkGrid`), הצמדת מצלמת הצל לחניך (`world/lighting.ts`) והרחקת
 * טבעת הנוף הרחוק (`world/terrainSkirt.ts`).
 */
export const WORLD_SIZE_METERS = 3000;
export const WORLD_HALF_SIZE = WORLD_SIZE_METERS / 2;

export function worldToMap(point: WorldPoint, width: number, height: number) {
  return {
    x: ((point.x + WORLD_HALF_SIZE) / WORLD_SIZE_METERS) * width,
    y: ((point.z + WORLD_HALF_SIZE) / WORLD_SIZE_METERS) * height,
  };
}

export function mapToWorld(x: number, y: number, width: number, height: number): WorldPoint {
  return {
    x: (x / width) * WORLD_SIZE_METERS - WORLD_HALF_SIZE,
    z: (y / height) * WORLD_SIZE_METERS - WORLD_HALF_SIZE,
  };
}

export function distanceBetween(a: WorldPoint, b: WorldPoint) {
  return Math.hypot(b.x - a.x, b.z - a.z);
}

export function pathLength(points: WorldPoint[]) {
  return points.slice(1).reduce((sum, point, index) => sum + distanceBetween(points[index], point), 0);
}

/**
 * דוגם גובה בנקודה. מועבר כפרמטר ולא מיובא, כדי ש־coordinates.ts יישאר מודול
 * גיאומטריה טהור בלי תלות מעגלית ב־terrain.ts (ש־importing אותו כבר).
 */
export type HeightSampler = (x: number, z: number) => number;

/** מרווח הדגימה לאורך מקטע בחישוב מרחק שטח, במטרים */
export const SURFACE_SAMPLE_METERS = 5;

/**
 * מרחק השטח (המשופע) לאורך פוליליין, במטרים.
 *
 * זה המרחק שהרגליים עוברות, בניגוד ל־pathLength שהוא המרחק שנמדד על הגיליון.
 * ההפרש בין השניים הוא בדיוק הסיבה שבגללה המרת צעדים למרחק מפה היא נושא נלמד:
 * במקטע הפעיל 779 מ׳ שטח מול 767 מ׳ מפה.
 */
export function pathLength3D(points: WorldPoint[], sampleHeight: HeightSampler, step = SURFACE_SAMPLE_METERS) {
  let total = 0;
  for (let index = 1; index < points.length; index += 1) {
    const from = points[index - 1];
    const to = points[index];
    const planar = distanceBetween(from, to);
    const divisions = Math.max(1, Math.ceil(planar / step));
    let previousX = from.x;
    let previousZ = from.z;
    let previousY = sampleHeight(from.x, from.z);
    for (let division = 1; division <= divisions; division += 1) {
      const t = division / divisions;
      const x = from.x + (to.x - from.x) * t;
      const z = from.z + (to.z - from.z) * t;
      const y = sampleHeight(x, z);
      total += Math.hypot(Math.hypot(x - previousX, z - previousZ), y - previousY);
      previousX = x;
      previousZ = z;
      previousY = y;
    }
  }
  return total;
}

/** טיפוס וירידה מצטברים לאורך פוליליין, במטרים */
export function ascentDescent(points: WorldPoint[], sampleHeight: HeightSampler, step = SURFACE_SAMPLE_METERS) {
  let ascent = 0;
  let descent = 0;
  for (let index = 1; index < points.length; index += 1) {
    const from = points[index - 1];
    const to = points[index];
    const divisions = Math.max(1, Math.ceil(distanceBetween(from, to) / step));
    let previousY = sampleHeight(from.x, from.z);
    for (let division = 1; division <= divisions; division += 1) {
      const t = division / divisions;
      const y = sampleHeight(from.x + (to.x - from.x) * t, from.z + (to.z - from.z) * t);
      const rise = y - previousY;
      if (rise > 0) ascent += rise; else descent -= rise;
      previousY = y;
    }
  }
  return { ascent, descent };
}

export function azimuthBetween(from: WorldPoint, to: WorldPoint) {
  const degrees = Math.atan2(to.x - from.x, -(to.z - from.z)) * 180 / Math.PI;
  return (degrees + 360) % 360;
}

export function smallestAngleDifference(a: number, b: number) {
  return Math.abs(((a - b + 540) % 360) - 180);
}

/** מנרמל זווית לתחום [0,360), כולל ערכים שליליים או גדולים ממחזור שלם */
export function normalizeAzimuth(degrees: number) {
  return ((degrees % 360) + 360) % 360;
}

/**
 * מוסכמת הסימן, במקום אחד ומתועדת:
 *
 * `declination` חיובי = הצפון המגנטי **ממזרח** לצפון הרשת. מצפן שמודד את אותו
 * כיוון פיזי יראה אפוא ערך **קטן יותר** מאזימוט הרשת בגודל ההצהרה. לכן:
 *
 * - מאזימוט מפה (רשת) אל אזימוט מצפן (מגנטי) — **מפחיתים** את ההצהרה.
 * - ממצפן אל מפה — **מוסיפים** אותה.
 *
 * שתי הפונקציות הפוכות זו לזו בדיוק, כולל בגלישה סביב 0/360.
 */
export function gridToMagnetic(gridAzimuth: number, declinationDegrees: number) {
  return normalizeAzimuth(gridAzimuth - declinationDegrees);
}

export function magneticToGrid(magneticAzimuth: number, declinationDegrees: number) {
  return normalizeAzimuth(magneticAzimuth + declinationDegrees);
}

/* ------------------------------------------------- רשת ישראל החדשה (ITM) */

/**
 * עוגן גזרת האימון ברשת ישראל החדשה (ITM / EPSG:2039), במטרים.
 *
 * ‎(0,0)‎ בעולם המקומי יושב על הפינה הזו, ‎+X‎ הוא מזרחה ו־‎-Z‎ הוא צפונה. בזכות
 * זה כל שדה הגובה, המפה והמנוע ממשיכים לעבוד בקואורדינטות מקומיות, ורק שכבת
 * התצוגה מתרגמת לנ.צ.
 *
 * ⚠️ ערך העוגן לא אומת מול חומר הקורס ואינו מייצג גזרת אימון אמיתית —
 * ראו docs/COURSE_CONTENT_MATRIX.md.
 */
export const ITM_ORIGIN = { east: 210000, north: 630000 } as const;

export type ItmPoint = { east: number; north: number };

export function worldToItm(point: WorldPoint): ItmPoint {
  return { east: ITM_ORIGIN.east + point.x, north: ITM_ORIGIN.north - point.z };
}

export function itmToWorld(point: ItmPoint): WorldPoint {
  return { x: point.east - ITM_ORIGIN.east, z: ITM_ORIGIN.north - point.north };
}

/**
 * נ.צ. — נקודת ציון ברשת ישראל.
 *
 * שש ספרות = שלוש ספרות מזרח ואחריהן שלוש ספרות צפון ברזולוציית 100 מ׳;
 * שמונה ספרות = ארבע ואחריהן ארבע, ברזולוציית 10 מ׳. הקריאה תמיד «מזרחה ואז
 * צפונה», ולכן היא מוצגת בממשק כמספר מבודד ל־LTR.
 *
 * ⚠️ פורמט הנ.צ. ומספר הספרות לא אומתו מול חומר הקורס.
 */
export function nizFromItm(point: ItmPoint, digits: 6 | 8 = 6) {
  const resolution = digits === 6 ? 100 : 10;
  const width = digits / 2;
  const modulus = 10 ** width;
  const east = ((Math.floor(point.east / resolution) % modulus) + modulus) % modulus;
  const north = ((Math.floor(point.north / resolution) % modulus) + modulus) % modulus;
  return `${String(east).padStart(width, '0')}${String(north).padStart(width, '0')}`;
}

/** נ.צ. של נקודה בעולם המקומי */
export function nizToString(point: WorldPoint, digits: 6 | 8 = 6) {
  return nizFromItm(worldToItm(point), digits);
}

/**
 * מרכז התא שנ.צ. בן שש או שמונה ספרות מצביע עליו, בקואורדינטות עולם.
 * משמש למדידת שגיאת השרטוט: החניך מסמן נקודה, והמערכת משווה אותה לתא האמיתי.
 */
export function nizCentre(niz: string): WorldPoint | null {
  if (!/^\d{6}$|^\d{8}$/.test(niz)) return null;
  const width = niz.length / 2;
  const resolution = niz.length === 6 ? 100 : 10;
  const eastDigits = Number(niz.slice(0, width));
  const northDigits = Number(niz.slice(width));
  const modulus = 10 ** width;
  const originEastCell = Math.floor(ITM_ORIGIN.east / resolution);
  const originNorthCell = Math.floor(ITM_ORIGIN.north / resolution);
  // התא נבחר כקרוב ביותר לעוגן הגזרה, כדי שנ.צ. חלקי לא יהיה דו־משמעי.
  const nearestCell = (digits: number, originCell: number) => {
    const delta = (((digits - originCell) % modulus) + modulus) % modulus;
    return originCell + (delta > modulus / 2 ? delta - modulus : delta);
  };
  const eastCell = nearestCell(eastDigits, originEastCell);
  const northCell = nearestCell(northDigits, originNorthCell);
  return itmToWorld({
    east: eastCell * resolution + resolution / 2,
    north: northCell * resolution + resolution / 2,
  });
}

export function clampToWorld(point: WorldPoint, margin = 8): WorldPoint {
  const limit = WORLD_HALF_SIZE - margin;
  return {
    x: Math.max(-limit, Math.min(limit, point.x)),
    z: Math.max(-limit, Math.min(limit, point.z)),
  };
}
