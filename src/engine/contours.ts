import type { WorldPoint } from '../types';
import { WORLD_HALF_SIZE, WORLD_SIZE_METERS } from './coordinates';
import { terrainHeight, terrainVersion } from './terrain';

/**
 * חילוץ קווי גובה אמיתיים מהתבליט, ב־marching squares.
 *
 * מה שהיה קודם לכן אינו קווי גובה: מבחן modulo על הגובה בכל תא של 4 פיקסלים,
 * `Math.abs(((h+200)%10)-5) > 4.2`. זו רצועת גובה של 1.6 מ׳, שרוחבה על המסך תלוי
 * בשיפוע המקומי — 21.4px בשיפוע 3° אבל 1.6px ב־35°. מכיוון שהדגימה נעשתה בתאים
 * של 4px, כל רצועה צרה מכך נקטעה: דווקא במדרונות התלולים, שם קווי הגובה הם המידע
 * הקריטי, ה"קווים" נעלמו או התקווקוו, ובמישורים הם התנפחו לכתמים.
 *
 * כאן הקווים הם polylines עם עובי קבוע שאינו תלוי בשיפוע.
 */

/** מרווח קווי הגובה במטרים. ⚠️ ערך מ־docs/NAVIGATION_MAP_FORMAT.md — לא אומת מול גיליון מפה תקני. */
export const CONTOUR_INTERVAL_METERS = 10;

/** כל כמה מטרים מודגש קו ראשי. ⚠️ לא אומת מול חומר הקורס. */
export const INDEX_CONTOUR_INTERVAL_METERS = 50;

/** רזולוציית רשת הדגימה לחילוץ. 288² ≈ 83K קריאות גובה, פעם אחת בלבד. */
export const CONTOUR_RESOLUTION = 300;

export type ContourLine = {
  level: number;
  /** true לקו ראשי (מודגש ונושא תווית גובה) */
  isIndex: boolean;
  points: WorldPoint[];
  closed: boolean;
  /** true כשהטבעת הסגורה מקיפה שקע ולא גבשושית */
  depression: boolean;
};

type Segment = { a: WorldPoint; b: WorldPoint };

/** אינטרפולציה לינארית של נקודת החיתוך בין שני קודקודים */
function interpolate(x1: number, z1: number, h1: number, x2: number, z2: number, h2: number, level: number): WorldPoint {
  const t = Math.abs(h2 - h1) < 1e-9 ? 0.5 : (level - h1) / (h2 - h1);
  return { x: x1 + (x2 - x1) * t, z: z1 + (z2 - z1) * t };
}

/**
 * marching squares על תא אחד. הקידוד הוא ארבעה ביטים — פינה שגובהה ≥ המפלס
 * מדליקה את הביט שלה — ומכל מקרה נגזרים 0, 1 או 2 מקטעים.
 *
 * **כיוון המקטע אינו שרירותי:** כל מקטע מכוון כך שהשטח הגבוה מהמפלס נמצא לשמאלו.
 * בלי המוסכמה הזו מקרים משלימים (למשל 1 ו־14) מפיקים מקטעים באותו כיוון, האיחוי
 * זנב־אל־ראש נכשל, וכל טבעת סגורה מתפרקת לשברים פתוחים.
 */
function cellSegments(
  x0: number, z0: number, x1: number, z1: number,
  h00: number, h10: number, h11: number, h01: number,
  level: number,
): Segment[] {
  const mask = (h00 >= level ? 1 : 0) | (h10 >= level ? 2 : 0) | (h11 >= level ? 4 : 0) | (h01 >= level ? 8 : 0);
  if (mask === 0 || mask === 15) return [];

  const top = () => interpolate(x0, z0, h00, x1, z0, h10, level);
  const right = () => interpolate(x1, z0, h10, x1, z1, h11, level);
  const bottom = () => interpolate(x1, z1, h11, x0, z1, h01, level);
  const left = () => interpolate(x0, z1, h01, x0, z0, h00, level);

  switch (mask) {
    case 1: return [{ a: left(), b: top() }];
    case 2: return [{ a: top(), b: right() }];
    case 3: return [{ a: left(), b: right() }];
    case 4: return [{ a: right(), b: bottom() }];
    case 6: return [{ a: top(), b: bottom() }];
    case 7: return [{ a: left(), b: bottom() }];
    case 8: return [{ a: bottom(), b: left() }];
    case 9: return [{ a: bottom(), b: top() }];
    case 11: return [{ a: bottom(), b: right() }];
    case 12: return [{ a: right(), b: left() }];
    case 13: return [{ a: right(), b: top() }];
    case 14: return [{ a: top(), b: left() }];
    // מקרי האוכף: שני מקטעים נפרדים באותו תא.
    case 5: return [{ a: left(), b: top() }, { a: right(), b: bottom() }];
    case 10: return [{ a: top(), b: right() }, { a: bottom(), b: left() }];
    default: return [];
  }
}

/** מפתח חיבור: קואורדינטה מעוגלת לרבע מטר, מספיק כדי לאחות מקטעים שכנים */
const key = (point: WorldPoint) => `${Math.round(point.x * 4)}:${Math.round(point.z * 4)}`;

/**
 * איחוי מקטעים בודדים לפוליליינים רציפים.
 *
 * הצמיחה היא לשני הכיוונים: זרע שנפל באמצע שרשרת היה מפיק שני שברים אילו הלכנו
 * קדימה בלבד, וכל קו גובה ארוך היה מתפרק לעשרות קטעים.
 */
function stitch(segments: Segment[]): { points: WorldPoint[]; closed: boolean }[] {
  const byStart = new Map<string, Segment[]>();
  const byEnd = new Map<string, Segment[]>();
  segments.forEach((segment) => {
    const starts = byStart.get(key(segment.a));
    if (starts) starts.push(segment); else byStart.set(key(segment.a), [segment]);
    const ends = byEnd.get(key(segment.b));
    if (ends) ends.push(segment); else byEnd.set(key(segment.b), [segment]);
  });

  const used = new Set<Segment>();
  const lines: { points: WorldPoint[]; closed: boolean }[] = [];

  segments.forEach((seed) => {
    if (used.has(seed)) return;
    used.add(seed);
    const points = [seed.a, seed.b];
    let closed = false;

    for (let guard = 0; guard < 100000; guard += 1) {
      const next = byStart.get(key(points[points.length - 1]))?.find((segment) => !used.has(segment));
      if (!next) break;
      used.add(next);
      points.push(next.b);
      if (key(next.b) === key(points[0])) { closed = true; break; }
    }

    if (!closed) {
      for (let guard = 0; guard < 100000; guard += 1) {
        const previous = byEnd.get(key(points[0]))?.find((segment) => !used.has(segment));
        if (!previous) break;
        used.add(previous);
        points.unshift(previous.a);
        if (key(previous.a) === key(points[points.length - 1])) { closed = true; break; }
      }
    }

    if (points.length >= 3) lines.push({ points, closed });
  });

  return lines;
}

/** מרכז המסה של טבעת — משמש לזיהוי שקע */
function centroid(points: WorldPoint[]): WorldPoint {
  const sum = points.reduce((acc, point) => ({ x: acc.x + point.x, z: acc.z + point.z }), { x: 0, z: 0 });
  return { x: sum.x / points.length, z: sum.z / points.length };
}

let cache: ContourLine[] | null = null;
let cacheVersion = -1;

/**
 * כל קווי הגובה של העולם. מחושב פעם אחת ברמת המודול — ציור המפה מתרחש בקצב
 * הטלמטריה (10Hz) ואסור לו להריץ marching squares מחדש.
 */
export function buildContours(): ContourLine[] {
  if (cache && cacheVersion === terrainVersion()) return cache;
  cacheVersion = terrainVersion();

  const n = CONTOUR_RESOLUTION;
  const heights: number[] = new Array((n + 1) * (n + 1));
  let minHeight = Infinity;
  let maxHeight = -Infinity;
  for (let iz = 0; iz <= n; iz += 1) {
    const z = -WORLD_HALF_SIZE + (iz / n) * WORLD_SIZE_METERS;
    for (let ix = 0; ix <= n; ix += 1) {
      const x = -WORLD_HALF_SIZE + (ix / n) * WORLD_SIZE_METERS;
      const h = terrainHeight(x, z);
      heights[iz * (n + 1) + ix] = h;
      if (h < minHeight) minHeight = h;
      if (h > maxHeight) maxHeight = h;
    }
  }

  // טווח המפלסים נגזר מהמטריצה עצמה ואינו מקודד קשיח.
  const first = Math.ceil(minHeight / CONTOUR_INTERVAL_METERS) * CONTOUR_INTERVAL_METERS;
  const last = Math.floor(maxHeight / CONTOUR_INTERVAL_METERS) * CONTOUR_INTERVAL_METERS;
  const result: ContourLine[] = [];

  for (let level = first; level <= last; level += CONTOUR_INTERVAL_METERS) {
    const segments: Segment[] = [];
    for (let iz = 0; iz < n; iz += 1) {
      const z0 = -WORLD_HALF_SIZE + (iz / n) * WORLD_SIZE_METERS;
      const z1 = -WORLD_HALF_SIZE + ((iz + 1) / n) * WORLD_SIZE_METERS;
      for (let ix = 0; ix < n; ix += 1) {
        const x0 = -WORLD_HALF_SIZE + (ix / n) * WORLD_SIZE_METERS;
        const x1 = -WORLD_HALF_SIZE + ((ix + 1) / n) * WORLD_SIZE_METERS;
        const h00 = heights[iz * (n + 1) + ix];
        const h10 = heights[iz * (n + 1) + ix + 1];
        const h11 = heights[(iz + 1) * (n + 1) + ix + 1];
        const h01 = heights[(iz + 1) * (n + 1) + ix];
        const cell = cellSegments(x0, z0, x1, z1, h00, h10, h11, h01, level);
        if (cell.length) segments.push(...cell);
      }
    }

    const isIndex = Math.abs(level % INDEX_CONTOUR_INTERVAL_METERS) < 1e-9;
    stitch(segments).forEach((line) => {
      // שקע: הטבעת סגורה והשטח בתוכה נמוך מהמפלס עצמו.
      const depression = line.closed && terrainHeight(centroid(line.points).x, centroid(line.points).z) < level;
      result.push({ level, isIndex, points: line.points, closed: line.closed, depression });
    });
  }

  cache = result;
  return result;
}

/** נקודת הגובה המסומנת — הפסגה האמיתית בגזרה, מחושבת ולא מוקלדת */
export function highestPoint(step = 15): { point: WorldPoint; height: number } {
  let best = { point: { x: 0, z: 0 }, height: -Infinity };
  for (let z = -WORLD_HALF_SIZE; z <= WORLD_HALF_SIZE; z += step) {
    for (let x = -WORLD_HALF_SIZE; x <= WORLD_HALF_SIZE; x += step) {
      const h = terrainHeight(x, z);
      if (h > best.height) best = { point: { x, z }, height: h };
    }
  }
  // ליטוש מקומי: סריקה גסה על גזרה של 3 ק״מ עלתה 361 אלף קריאות גובה ושנייה
  // וחצי של main thread; כאן היא גסה ורק הסביבה המיידית נדגמת בצפיפות.
  for (let z = best.point.z - step; z <= best.point.z + step; z += 2) {
    for (let x = best.point.x - step; x <= best.point.x + step; x += 2) {
      const h = terrainHeight(x, z);
      if (h > best.height) best = { point: { x, z }, height: h };
    }
  }
  return best;
}
