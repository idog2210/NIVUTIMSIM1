import { CatmullRomCurve3, Vector3 } from 'three';
import type { WorldPoint } from '../types';

/**
 * שביל העפר כחלק מהתבליט — התוואי **וגם** החפירה שסללה אותו.
 *
 * **דרך עפר אינה קו שמצויר על השטח אלא חתך שנחפר בו.** כל עוד השביל היה רק
 * פוליליין לציור, שיפועו היה שיפוע השטח שמתחתיו — 32% במקומות, פי שניים ממה
 * שרכב או חוליה יכולים לעלות — ושום בחירת תוואי לא תיקנה את זה, כי על תבליט עם
 * ‏100 ק״מ אפיקים אין רצועה רציפה שכבר עומדת בתנאי. כאן הסדר הפוך, וזה גם הסדר
 * האמיתי בשטח: התוואי נבחר לפי היגיון ניווטי (קווי פרשת מים, ריחוק מציר המשימה),
 * ואז **הקרקע עצמה מוחלקת לאורכו** — חפירה בגב, מילוי באוכף — עד ששיפוע הדרך
 * יורד מתחת ל־`MAX_TRAIL_GRADE`.
 *
 * שני שומרי סף שומרים על התבליט מפני החפירה הזו:
 *
 * 1. התוואי נבחר כך שאינו מתקרב לאף ציר אפיק, ולכן החפירה **אינה סוכרת ניקוז**
 *    ואינה יוצרת שקע סגור.
 * 2. החפירה נדעכת לאפס בתוך `TRAIL_SHOULDER_METERS`, ושטחה הכולל הוא כ־0.3%
 *    מהגזרה — כלומר היא אינה מזיזה את פילוג השיפועים שכויל ב־`L9`.
 *
 * ⚠️ רוחב הדרך, רוחב הכתף ושיפוע הדרך המרבי הם החלטות עיצוב שלא אומתו מול חומר
 * הקורס — ראו docs/COURSE_CONTENT_MATRIX.md.
 */

/** שיפוע הדרך המרבי שהחפירה מכשירה (מטר לכל מטר) */
export const MAX_TRAIL_GRADE = 0.12;

/** חצי רוחב מיטת הדרך, במטרים */
export const TRAIL_HALF_WIDTH = 2.4;

/** רוחב הכתף שבה החפירה נדעכת אל השטח הטבעי, במטרים */
export const TRAIL_SHOULDER_METERS = 13;

/** מרווח הדגימה לאורך התוואי, במטרים */
const STATION_METERS = 4;

/**
 * תוואי הציר הראשי.
 *
 * תוכנן ב־`scripts/checks/plan-trail.ts`: ‏A* על רשת 10 מ׳ שאסור לה להתקרב
 * לאפיק ואסור לה להתקרב לנקודות של משימה 03, עם מחיר שמעדיף קרקע מתונה.
 */
export const TRAIL_CONTROL_POINTS: WorldPoint[] = [
  { x: -560, z: 660 }, { x: -540, z: 600 }, { x: -570, z: 520 }, { x: -570, z: 100 },
  { x: -540, z: -60 }, { x: -560, z: -230 }, { x: -610, z: -250 }, { x: -760, z: -270 },
  { x: -840, z: -200 }, { x: -880, z: -170 }, { x: -960, z: -170 }, { x: -1030, z: -130 },
  { x: -1150, z: -10 }, { x: -1170, z: 40 }, { x: -1210, z: 100 }, { x: -1220, z: 320 },
  { x: -1250, z: 420 }, { x: -1240, z: 490 }, { x: -1210, z: 510 },
];

/** ההסתעפות היוצאת מהצומת ונוגעת בציר משימה 03 בערך ב־44% מאורכו */
export const BRANCH_CONTROL_POINTS: WorldPoint[] = [
  { x: -871, z: -174 }, { x: -870, z: -40 }, { x: -890, z: 20 }, { x: -870, z: 200 },
  { x: -780, z: 200 }, { x: -770, z: 190 },
];

/** צומת ההסתעפות — פרט נקודתי מובהק, ולכן נקודת אימות מדרגה ראשונה */
export const TRAIL_JUNCTION_POINT: WorldPoint = { x: -871, z: -174 };

/** מספר הדגימות שבהן המנוע והמפה מציירים את השביל */
export const TRAIL_SAMPLE_COUNT = 180;

const sampleCache = new Map<string, WorldPoint[]>();

/**
 * הפוליליין המדגם של תוואי שביל. `centripetal` הוא אותו פרמטריזציה שבה המנוע
 * בונה את הרצועה, ולכן המפה מציירת בדיוק את מה שקיים בשטח.
 */
export function sampleTrailPolyline(points: WorldPoint[] = TRAIL_CONTROL_POINTS, count = TRAIL_SAMPLE_COUNT): WorldPoint[] {
  const key = `${count}:${points.map((point) => `${point.x},${point.z}`).join(';')}`;
  const cached = sampleCache.get(key);
  if (cached) return cached;
  const curve = new CatmullRomCurve3(points.map((point) => new Vector3(point.x, 0, point.z)), false, 'centripetal');
  const sampled = curve.getPoints(count).map((point) => ({ x: point.x, z: point.z }));
  sampleCache.set(key, sampled);
  return sampled;
}

type Station = { x: number; z: number; height: number; shoulder: number };

export type TrailCorridor = {
  /** הגובה אחרי החפירה. מחזיר את הגובה הנתון כשהנקודה רחוקה מהשביל */
  grade: (x: number, z: number, height: number) => number;
  /** החפירה המרבית והמילוי המרבי, למדידה */
  maxCut: number;
  maxFill: number;
  stations: number;
};

/** הכתף מתרחבת עם עומק החפירה, כדי שהמדרון שלה יישאר מתחת ל־20° */
const SHOULDER_PER_METER = 2.9;

/** רוחב כתף מרבי — מעבר לזה הצלקת רחבה מכדי להיות דרך */
const MAX_SHOULDER_METERS = 40;

const MAX_REACH = TRAIL_HALF_WIDTH + MAX_SHOULDER_METERS;
const INDEX_CELL = 64;

function densify(points: WorldPoint[]): WorldPoint[] {
  const result: WorldPoint[] = [];
  for (let index = 1; index < points.length; index += 1) {
    const a = points[index - 1];
    const b = points[index];
    const span = Math.hypot(b.x - a.x, b.z - a.z);
    const steps = Math.max(1, Math.round(span / STATION_METERS));
    for (let step = 0; step < steps; step += 1) {
      const t = step / steps;
      result.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });
    }
  }
  result.push(points[points.length - 1]);
  return result;
}

/**
 * הכשרת פרופיל הגובה: מעבר הלוך־חזור שמפזר כל חריגה משיפוע הדרך בין שני
 * קצות המקטע.
 *
 * **סימטרי בכוונה.** הורדה בלבד הייתה חופרת את כל התוואי אל המעטפת התחתונה שלו
 * — חפירה של עשרות מטרים בגב אחד — והעלאה בלבד הייתה בונה סוללה. חלוקת החריגה
 * שווה בשווה בין שתי התחנות היא בדיוק «חפירה ומילוי» של סלילה אמיתית, והיא
 * מתכנסת לפרופיל הקרוב ביותר לשטח שעומד באילוץ.
 */
function gradeProfile(stations: Station[]) {
  const run = (index: number) => Math.hypot(
    stations[index].x - stations[index - 1].x,
    stations[index].z - stations[index - 1].z,
  );
  /*
   * **חפירה בלבד, בשני מעברים.** מעבר קדימה ומעבר אחורה של `min` נותנים בדיוק
   * את הפרופיל הגבוה ביותר שאינו עולה על השטח ושומר על מגבלת השיפוע — פתרון
   * סגור, לא איטרציה. הניסיון הקודם פיזר את החריגה בין שכנים והתכנס לאט מכדי
   * להועיל: על 600 תחנות, מאות מעברים עדיין השאירו 22% שיפוע.
   *
   * חפירה בלבד גם בטוחה יותר מבחינת הידרולוגיה: היא לעולם אינה מרימה קרקע, ולכן
   * אינה יכולה לסכור זרימה גם אם התוואי יעבור יום אחד ליד אפיק.
   */
  const lower = stations.map((station) => station.height);
  const upper = stations.map((station) => station.height);
  for (let index = 1; index < stations.length; index += 1) {
    const limit = run(index) * MAX_TRAIL_GRADE;
    lower[index] = Math.min(lower[index], lower[index - 1] + limit);
    upper[index] = Math.max(upper[index], upper[index - 1] - limit);
  }
  for (let index = stations.length - 2; index >= 0; index -= 1) {
    const limit = run(index + 1) * MAX_TRAIL_GRADE;
    lower[index] = Math.min(lower[index], lower[index + 1] + limit);
    upper[index] = Math.max(upper[index], upper[index + 1] - limit);
  }
  /*
   * ‏`lower` הוא הפרופיל הגבוה ביותר שאינו עולה על השטח (חפירה בלבד), ו־`upper`
   * הנמוך ביותר שאינו יורד מתחתיו (מילוי בלבד). שניהם עומדים במגבלת השיפוע,
   * ולכן גם הממוצע שלהם — והוא **הפרופיל הקרוב ביותר לשטח** מבין כל הפרופילים
   * הכשרים: חפירה בלבד דרשה 36 מ׳ עומק במקום אחד, והממוצע חוצה את זה לשניים
   * ומחלק אותו בין חפירה למילוי, כפי שנסללת דרך אמיתית.
   */
  stations.forEach((station, index) => { station.height = (lower[index] + upper[index]) / 2; });
}

/**
 * עבודת העפר הנדרשת לתוואי נתון — כלי מדידה לבחירת התוואי.
 *
 * תוואי שדורש חפירה של 18 מ׳ אינו דרך אלא תעלה, ולכן הבחירה בין תוואים נעשית
 * גם לפי המספר הזה ולא רק לפי אורך.
 */
export function earthworkFor(control: WorldPoint[], heightAt: (x: number, z: number) => number) {
  const path = densify(sampleTrailPolyline(control));
  const stations: Station[] = path.map((point) => ({
    x: point.x,
    z: point.z,
    height: heightAt(point.x, point.z),
    shoulder: TRAIL_SHOULDER_METERS,
  }));
  const natural = stations.map((station) => station.height);
  gradeProfile(stations);
  let maxCut = 0;
  let maxFill = 0;
  stations.forEach((station, index) => {
    maxCut = Math.max(maxCut, natural[index] - station.height);
    maxFill = Math.max(maxFill, station.height - natural[index]);
  });
  return { maxCut, maxFill, stations: stations.length };
}

/**
 * בונה את מסדרון הדרך מעל שדה גובה נתון. נקרא **אחרי** חריטת האפיקים, כי הדרך
 * נסללת על השטח כפי שהוא ולא על השטח שלפני הניקוז.
 */
export function buildTrailCorridor(heightAt: (x: number, z: number) => number): TrailCorridor {
  const stations: Station[] = [];
  [TRAIL_CONTROL_POINTS, BRANCH_CONTROL_POINTS].forEach((control) => {
    const path = densify(sampleTrailPolyline(control));
    const section: Station[] = path.map((point) => ({
      x: point.x,
      z: point.z,
      height: heightAt(point.x, point.z),
      shoulder: TRAIL_SHOULDER_METERS,
    }));
    const naturalSection = section.map((station) => station.height);
    gradeProfile(section);
    /*
     * **הכתף מתרחבת עם החפירה.** כתף בעובי קבוע ליד חפירה של 9 מ׳ הייתה יוצרת
     * מדרון של 36° לאורך הדרך — צלקת תלולה יותר מכל דבר בסביבתה, ובדיוק מה
     * שהמדד «שיפוע קרקע מתחת לשביל» אמור למנוע.
     */
    section.forEach((station, index) => {
      const work = Math.abs(naturalSection[index] - station.height);
      station.shoulder = Math.max(TRAIL_SHOULDER_METERS, Math.min(MAX_SHOULDER_METERS, work * SHOULDER_PER_METER));
    });
    stations.push(...section);
  });

  const natural = stations.map((station) => heightAt(station.x, station.z));
  let maxCut = 0;
  let maxFill = 0;
  stations.forEach((station, index) => {
    maxCut = Math.max(maxCut, natural[index] - station.height);
    maxFill = Math.max(maxFill, station.height - natural[index]);
  });

  const index = new Map<number, number[]>();
  const key = (ix: number, iz: number) => ix * 100000 + iz;
  stations.forEach((station, position) => {
    const ix = Math.floor(station.x / INDEX_CELL);
    const iz = Math.floor(station.z / INDEX_CELL);
    for (let ox = -1; ox <= 1; ox += 1) {
      for (let oz = -1; oz <= 1; oz += 1) {
        const cell = key(ix + ox, iz + oz);
        const bucket = index.get(cell);
        if (bucket) bucket.push(position); else index.set(cell, [position]);
      }
    }
  });

  const grade = (x: number, z: number, height: number) => {
    const bucket = index.get(key(Math.floor(x / INDEX_CELL), Math.floor(z / INDEX_CELL)));
    if (!bucket) return height;
    let nearest = -1;
    let nearestDistance = MAX_REACH;
    for (let position = 0; position < bucket.length; position += 1) {
      const station = stations[bucket[position]];
      const distance = Math.hypot(station.x - x, station.z - z);
      if (distance < nearestDistance) { nearestDistance = distance; nearest = bucket[position]; }
    }
    if (nearest < 0) return height;
    /*
     * מיטת הדרך שטוחה עד `TRAIL_HALF_WIDTH`, ומשם החפירה נדעכת ב־smoothstep אל
     * השטח הטבעי. דעיכה חלקה, ולא ליניארית, כדי שלא ייווצר קו שבר בשפת הכתף —
     * קו שבר כזה נמדד כשיפוע של עשרות מעלות ברוחב מטר.
     */
    const t = Math.max(0, Math.min(1, (nearestDistance - TRAIL_HALF_WIDTH) / stations[nearest].shoulder));
    const weight = 1 - t * t * (3 - 2 * t);
    return height + (stations[nearest].height - height) * weight;
  };

  return { grade, maxCut, maxFill, stations: stations.length };
}
