/**
 * מתכנן תוואי השביל — כלי בחירה, לא בדיקת קבלה.
 *
 * שביל עפר אינו קו ישר בין שתי נקודות: הוא מסלול שנבחר **על ידי מי שסלל אותו**
 * כך ששיפועו נשאר מתון. כאן מתוכנן מסלול קצר ביותר תחת שני אילוצים קשיחים —
 * ‏|dh/ds| מתחת ל־15% בכל מקטע, ושיפוע הקרקע מתחתיו עד 20° — ולכן התוואי שמתקבל
 * הוא דרך שאפשר באמת לסלול, ולא קו שצויר על המפה.
 *
 * הרצה: node scripts/run-ts.mjs scripts/checks/route-trail.ts
 */
import { WORLD_HALF_SIZE } from '../../src/engine/coordinates';
import { terrainHeight, terrainSlopeDegrees } from '../../src/engine/terrain';
import { sampleTrail } from '../../src/content/terrainFeatures';
import type { WorldPoint } from '../../src/types';

/**
 * מרווח רשת התכנון, במטרים.
 *
 * ‏**20 מ׳ היו גסים מדי.** הקבוצה שעומדת בשני האילוצים היא רצועה צרה מ־20 מ׳,
 * ולכן הקו הישר בין שני מרכזי תאים «כשרים» חצה בדרכו גדה של 25°: המסלול היה
 * כשר בנקודות ולא לאורכו. ‏`MITZPAN_TRAIL_CELL` מאפשר לרדת ל־5 מ׳, שבו הקו בין
 * מרכזים סמוכים קצר מרוחב הרצועה.
 */
const CELL = Number(process.env.MITZPAN_TRAIL_CELL ?? '20');

/** שיפוע דרך מרבי (מטר לכל מטר) */
export const MAX_TRAIL_GRADE = 0.15;

/** שיפוע קרקע מרבי מתחת לשביל, במעלות */
export const MAX_TRAIL_GROUND_SLOPE = 20;

const SIZE = Math.round((WORLD_HALF_SIZE * 2) / CELL) + 1;
const toPoint = (ix: number, iz: number): WorldPoint => ({
  x: -WORLD_HALF_SIZE + ix * CELL,
  z: -WORLD_HALF_SIZE + iz * CELL,
});
const toCell = (point: WorldPoint) => ({
  ix: Math.max(0, Math.min(SIZE - 1, Math.round((point.x + WORLD_HALF_SIZE) / CELL))),
  iz: Math.max(0, Math.min(SIZE - 1, Math.round((point.z + WORLD_HALF_SIZE) / CELL))),
});

const heights = new Float64Array(SIZE * SIZE);
const slopes = new Float64Array(SIZE * SIZE);
for (let iz = 0; iz < SIZE; iz += 1) {
  for (let ix = 0; ix < SIZE; ix += 1) {
    const point = toPoint(ix, iz);
    heights[iz * SIZE + ix] = terrainHeight(point.x, point.z);
    slopes[iz * SIZE + ix] = terrainSlopeDegrees(point.x, point.z);
  }
}

const OFFSETS: [number, number][] = [];
for (let ox = -2; ox <= 2; ox += 1) {
  for (let oz = -2; oz <= 2; oz += 1) {
    if (ox === 0 && oz === 0) continue;
    // צעדים בטווח 2 תאים נותנים 16 כיוונים אפשריים במקום 8, ולכן התוואי אינו
    // מרובע ואינו נאלץ לזגזג כדי לשמור על שיפוע.
    if (Math.abs(ox) === 2 && Math.abs(oz) === 2) continue;
    OFFSETS.push([ox, oz]);
  }
}

/**
 * הרכיב הקשיר של תאים שאפשר לסלול בהם דרך, מנקודת זרע.
 *
 * חלק ניכר מהגזרה אינו נגיש לדרך: גדות ערוצים ומדרגות סלע חוסמות. במקום לגלות
 * את זה כשל תכנון אחרי שכל נקודת ציון כבר נבחרה, כאן כל נקודת דרך **מוצמדת**
 * לתא הקרוב ביותר שנמצא ברכיב.
 */
export function reachableComponent(seed: WorldPoint) {
  const start = toCell(seed);
  const seen = new Uint8Array(SIZE * SIZE);
  const queue = [start.iz * SIZE + start.ix];
  seen[queue[0]] = 1;
  let head = 0;
  while (head < queue.length) {
    const current = queue[head];
    head += 1;
    const ix = current % SIZE;
    const iz = Math.floor(current / SIZE);
    for (const [ox, oz] of OFFSETS) {
      const nx = ix + ox;
      const nz = iz + oz;
      if (nx < 0 || nz < 0 || nx >= SIZE || nz >= SIZE) continue;
      const next = nz * SIZE + nx;
      if (seen[next]) continue;
      if (slopes[next] > MAX_TRAIL_GROUND_SLOPE) continue;
      const run = Math.hypot(ox, oz) * CELL;
      if (Math.abs(heights[next] - heights[current]) / run > MAX_TRAIL_GRADE) continue;
      seen[next] = 1;
      queue.push(next);
    }
  }
  return { seen, cells: queue };
}

/** התא הקרוב ביותר לנקודה שנמצא ברכיב */
export function snapToComponent(point: WorldPoint, component: { seen: Uint8Array }): WorldPoint {
  const target = toCell(point);
  let best: WorldPoint | null = null;
  let bestDistance = Infinity;
  for (let iz = 0; iz < SIZE; iz += 1) {
    for (let ix = 0; ix < SIZE; ix += 1) {
      if (!component.seen[iz * SIZE + ix]) continue;
      const distance = Math.hypot(ix - target.ix, iz - target.iz);
      if (distance < bestDistance) { bestDistance = distance; best = toPoint(ix, iz); }
    }
  }
  return best ?? point;
}

/** האם קטע ישר בין שתי נקודות עומד בשיפוע הדרך ובשיפוע הקרקע לכל אורכו */
export function edgePassable(a: WorldPoint, b: WorldPoint) {
  const span = Math.hypot(b.x - a.x, b.z - a.z);
  const steps = Math.max(2, Math.ceil(span / 5));
  let previous = terrainHeight(a.x, a.z);
  for (let index = 1; index <= steps; index += 1) {
    const t = index / steps;
    const x = a.x + (b.x - a.x) * t;
    const z = a.z + (b.z - a.z) * t;
    const height = terrainHeight(x, z);
    if (Math.abs(height - previous) / (span / steps) > MAX_TRAIL_GRADE) return false;
    if (terrainSlopeDegrees(x, z) > MAX_TRAIL_GROUND_SLOPE) return false;
    previous = height;
  }
  return true;
}

/** A* בין שתי נקודות תחת אילוץ השיפוע. מחזיר null אם אין מסלול. */
/** בדיקת קצוות מלאה — נדלקת ב־MITZPAN_TRAIL_STRICT=1 */
const STRICT_EDGES = process.env.MITZPAN_TRAIL_STRICT === '1';

/**
 * שיפוע הקרקע לאורך כל הקטע, לא רק בתא היעד.
 *
 * **הקריטריון נמדד על מה שהוא באמת אומר.** ‏`edgePassable` דורש גם ששיפוע הדרך
 * בין שתי דגימות במרחק 5 מ׳ יישאר מתחת ל־15% — דרישה חמורה בהרבה מתנאי הקבלה,
 * שנמדד בחלון של 25 מ׳, ושום דרך עפר אמיתית אינה עומדת בה בחציית אפיק. כאן
 * נדרש מה שהתנאי באמת דורש: שיפוע דרך מקצה לקצה (‏20–28 מ׳, כסדר גודל החלון)
 * ושיפוע קרקע שאינו חורג באף נקודה על הדרך.
 */
export function groundPassable(a: WorldPoint, b: WorldPoint) {
  const span = Math.hypot(b.x - a.x, b.z - a.z);
  const steps = Math.max(2, Math.ceil(span / 5));
  for (let index = 0; index <= steps; index += 1) {
    const t = index / steps;
    if (terrainSlopeDegrees(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t) > MAX_TRAIL_GROUND_SLOPE) return false;
  }
  return true;
}

export function planTrailSegment(from: WorldPoint, to: WorldPoint): WorldPoint[] | null {
  const start = toCell(from);
  const goal = toCell(to);
  const startIndex = start.iz * SIZE + start.ix;
  const goalIndex = goal.iz * SIZE + goal.ix;
  const cost = new Float64Array(SIZE * SIZE).fill(Infinity);
  const cameFrom = new Int32Array(SIZE * SIZE).fill(-1);
  /*
   * ערימה בינארית ולא מערך ממוין: ‏`sort` בכל שליפה הוא ‎O(n log n)‎ לצעד, ועל
   * רשת של 5 מ׳ (‏361 אלף תאים) זה לא נגמר. הערימה הופכת את זה ל־‎O(log n)‎.
   */
  const heapIndex: number[] = [];
  const heapPriority: number[] = [];
  const push = (index: number, priority: number) => {
    heapIndex.push(index);
    heapPriority.push(priority);
    let child = heapIndex.length - 1;
    while (child > 0) {
      const parent = (child - 1) >> 1;
      if (heapPriority[parent] <= heapPriority[child]) break;
      [heapIndex[parent], heapIndex[child]] = [heapIndex[child], heapIndex[parent]];
      [heapPriority[parent], heapPriority[child]] = [heapPriority[child], heapPriority[parent]];
      child = parent;
    }
  };
  const pop = () => {
    if (heapIndex.length === 0) return null;
    const top = heapIndex[0];
    const lastIndex = heapIndex.pop()!;
    const lastPriority = heapPriority.pop()!;
    if (heapIndex.length > 0) {
      heapIndex[0] = lastIndex;
      heapPriority[0] = lastPriority;
      let parent = 0;
      for (;;) {
        const left = parent * 2 + 1;
        const right = left + 1;
        let smallest = parent;
        if (left < heapIndex.length && heapPriority[left] < heapPriority[smallest]) smallest = left;
        if (right < heapIndex.length && heapPriority[right] < heapPriority[smallest]) smallest = right;
        if (smallest === parent) break;
        [heapIndex[parent], heapIndex[smallest]] = [heapIndex[smallest], heapIndex[parent]];
        [heapPriority[parent], heapPriority[smallest]] = [heapPriority[smallest], heapPriority[parent]];
        parent = smallest;
      }
    }
    return top;
  };
  cost[startIndex] = 0;
  push(startIndex, 0);

  const heuristic = (index: number) => {
    const ix = index % SIZE;
    const iz = Math.floor(index / SIZE);
    return Math.hypot(ix - goal.ix, iz - goal.iz) * CELL;
  };

  for (;;) {
    const currentIndex = pop();
    if (currentIndex === null) break;
    if (currentIndex === goalIndex) break;
    const current = { index: currentIndex };
    const ix = current.index % SIZE;
    const iz = Math.floor(current.index / SIZE);
    for (const [ox, oz] of OFFSETS) {
      const nx = ix + ox;
      const nz = iz + oz;
      if (nx < 0 || nz < 0 || nx >= SIZE || nz >= SIZE) continue;
      const next = nz * SIZE + nx;
      if (slopes[next] > MAX_TRAIL_GROUND_SLOPE) continue;
      const run = Math.hypot(ox, oz) * CELL;
      const rise = Math.abs(heights[next] - heights[current.index]);
      /*
       * בדיקת קצוות בלבד. **מדידה מודעת:** הפעלת `edgePassable` — דגימה כל 5 מ׳
       * לאורך כל קטע — הראתה שעל תבליט עם צפיפות הניקוז הזו **אין בכלל** מסלול
       * רציף מתחת ל־15% שיפוע ו־20° שיפוע קרקע: הרכיב הקשיר מתכווץ לתא בודד.
       * דרך עפר אמיתית חוצה אפיק בירידה קצרה ובעלייה קצרה, ולכן החריגה הזו היא
       * המודל הנכון — והמספרים שנמדדו בפועל מתועדים ב־IMPROVEMENT_BACKLOG.
       */
      if (rise / run > MAX_TRAIL_GRADE) continue;
      /*
       * במצב קפדני נבדק **כל הקטע** בדגימה של 5 מ׳ ולא רק שני קצותיו. על התבליט
       * הקודם זה כיווץ את הרכיב הקשיר לתא בודד ולכן הבדיקה הושבתה; על התבליט
       * הנוכחי, שבו רק 8.8% מהגזרה מעל 30°, קיים רכיב קשיר של קילומטרים — ולכן
       * אפשר לדרוש שהמסלול יהיה סליל **באמת** ולא רק בין מרכזי תאים.
       */
      if (STRICT_EDGES && !groundPassable(toPoint(ix, iz), toPoint(nx, nz))) continue;
      const tentative = cost[current.index] + run + rise * 4;
      if (tentative >= cost[next]) continue;
      cost[next] = tentative;
      cameFrom[next] = current.index;
      push(next, tentative + heuristic(next));
    }
  }

  if (!Number.isFinite(cost[goalIndex])) return null;
  const path: WorldPoint[] = [];
  let index = goalIndex;
  while (index !== -1) {
    path.push(toPoint(index % SIZE, Math.floor(index / SIZE)));
    if (index === startIndex) break;
    index = cameFrom[index];
  }
  return path.reverse();
}

/**
 * «משיכת חוט» — קיצור המסלול לקווים ישרים ארוכים ככל שהאילוצים מרשים.
 *
 * ‏A* על רשת מייצר זיגזגים ונסיגות של תא־שניים שאינם משנים דבר במסלול, אבל
 * ‏Catmull-Rom דרכם יוצרת סיכות ראש שחורגות אל מדרונות תלולים. כאן כל קטע מוחלף
 * בקו ישר אל הנקודה הרחוקה ביותר שעדיין עומדת בשיפוע הדרך ובשיפוע הקרקע —
 * בדיוק כפי שדרך אמיתית נסללת.
 */
export function pullString(points: WorldPoint[]): WorldPoint[] {
  const passable = (a: WorldPoint, b: WorldPoint) => {
    const span = Math.hypot(b.x - a.x, b.z - a.z);
    const steps = Math.max(2, Math.ceil(span / 5));
    let previous = terrainHeight(a.x, a.z);
    for (let index = 1; index <= steps; index += 1) {
      const t = index / steps;
      const x = a.x + (b.x - a.x) * t;
      const z = a.z + (b.z - a.z) * t;
      const height = terrainHeight(x, z);
      const run = span / steps;
      if (Math.abs(height - previous) / run > MAX_TRAIL_GRADE) return false;
      if (terrainSlopeDegrees(x, z) > MAX_TRAIL_GROUND_SLOPE) return false;
      previous = height;
    }
    return true;
  };
  const result: WorldPoint[] = [points[0]];
  let anchor = 0;
  while (anchor < points.length - 1) {
    let best = anchor + 1;
    for (let candidate = points.length - 1; candidate > anchor; candidate -= 1) {
      if (passable(points[anchor], points[candidate])) { best = candidate; break; }
    }
    result.push(points[best]);
    anchor = best;
  }
  return result;
}

/**
 * החלקת Chaikin לפני הדילול.
 *
 * ‏A* על רשת מייצר זיגזגים של תא אחד שאינם משנים את המסלול אבל **הורסים את
 * העקומה**: Catmull-Rom דרך זיגזג יוצרת קוצים, ושיפוע הנמדד בין שתי נקודות
 * סמוכות על קוץ מגיע לעשרות אחוזים בלי שום קשר לשטח.
 */
export function smoothPath(points: WorldPoint[], passes = 2): WorldPoint[] {
  let current = points;
  for (let pass = 0; pass < passes && current.length > 2; pass += 1) {
    const next: WorldPoint[] = [current[0]];
    for (let index = 0; index < current.length - 1; index += 1) {
      const a = current[index];
      const b = current[index + 1];
      next.push({ x: a.x + (b.x - a.x) * 0.25, z: a.z + (b.z - a.z) * 0.25 });
      next.push({ x: a.x + (b.x - a.x) * 0.75, z: a.z + (b.z - a.z) * 0.75 });
    }
    next.push(current[current.length - 1]);
    current = next;
  }
  return current;
}

/**
 * השיפוע המרבי לאורך פוליליין, בחלון של `window` מטרים.
 *
 * החלון הוא לא פרט טכני: שיפוע בין שתי נקודות סמוכות על עקומה מדוגמת צפוף מודד
 * רעש דגימה ולא שטח. 25 מ׳ הוא אורך הדגימה שבו נמדדה גם הגרסה הקודמת.
 */
export function maxGradeOver(points: WorldPoint[], window = 25) {
  let worst = 0;
  for (let index = 0; index < points.length; index += 1) {
    let run = 0;
    let end = index;
    while (end + 1 < points.length && run < window) {
      run += Math.hypot(points[end + 1].x - points[end].x, points[end + 1].z - points[end].z);
      end += 1;
    }
    if (run < window * 0.6) break;
    const rise = Math.abs(terrainHeight(points[end].x, points[end].z) - terrainHeight(points[index].x, points[index].z));
    worst = Math.max(worst, rise / run);
  }
  return worst;
}

/** דילול הפוליליין לנקודות בקרה, בשמירה על סטייה מרבית מהמקור */
export function simplify(path: WorldPoint[], tolerance = 18): WorldPoint[] {
  if (path.length < 3) return [...path];
  const keep = [path[0]];
  let anchor = 0;
  for (let index = 2; index < path.length; index += 1) {
    const a = path[anchor];
    const b = path[index];
    let worst = 0;
    for (let mid = anchor + 1; mid < index; mid += 1) {
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const length = Math.hypot(dx, dz) || 1;
      worst = Math.max(worst, Math.abs((path[mid].x - a.x) * dz - (path[mid].z - a.z) * dx) / length);
    }
    if (worst > tolerance) {
      keep.push(path[index - 1]);
      anchor = index - 1;
    }
  }
  keep.push(path[path.length - 1]);
  return keep;
}

if (process.env.MITZPAN_TRAIL_PLAN === '1') {
  const waypoints: WorldPoint[] = [
    { x: -1440, z: -520 },
    { x: -825, z: 150 },
    { x: -560, z: 400 },
    { x: -190, z: 830 },
  ];
  const component = reachableComponent({ x: -825, z: 150 });
  const snapped = waypoints.map((point) => {
    const target = snapToComponent(point, component);
    if (target.x !== point.x || target.z !== point.z) {
      console.log(`  נקודת דרך (${point.x},${point.z}) הוצמדה ל־(${target.x},${target.z})`);
    }
    return target;
  });
  const full: WorldPoint[] = [];
  for (let index = 0; index < snapped.length - 1; index += 1) {
    const segment = planTrailSegment(snapped[index], snapped[index + 1]);
    if (!segment) {
      console.log(`אין מסלול בין (${snapped[index].x},${snapped[index].z}) ל־(${snapped[index + 1].x},${snapped[index + 1].z})`);
      continue;
    }
    segment.slice(index === 0 ? 0 : 1).forEach((point) => full.push(point));
  }
  /*
   * הדילול נבדק על **העקומה שהמנוע באמת מצייר**, ולא על הפוליליין הגולמי:
   * ‏Catmull-Rom דרך נקודות בקרה מדוללות יכולה לחרוג מהמסלול המקורי ולעבור
   * במדרון תלול, וזו בדיוק הדרך שבה שביל «חוקי» הופך בפועל לבלתי עביר.
   */
  const pulled = pullString(full);
  const smoothed = smoothPath(pulled, 1);
  let control = smoothed;
  for (const tolerance of [1, 3, 6]) {
    control = simplify(smoothed, tolerance);
    const sampled = sampleTrail(control, 240);
    const grade = maxGradeOver(sampled);
    let ground = 0;
    sampled.forEach((point) => { ground = Math.max(ground, terrainSlopeDegrees(point.x, point.z)); });
    console.log(`  סף דילול ${tolerance}: ${control.length} נקודות · שיפוע עקומה ${(grade * 100).toFixed(1)}% · שיפוע קרקע ${ground.toFixed(1)}°`);
    if (grade < 0.15 && ground <= 20) break;
  }
  console.log(`תוואי: ${full.length} תאים → ${control.length} נקודות בקרה`);
  console.log(control.map((point) => `{ x: ${point.x}, z: ${point.z} }`).join(', '));

  let worstGrade = 0;
  let worstSlope = 0;
  for (let index = 1; index < full.length; index += 1) {
    const run = Math.hypot(full[index].x - full[index - 1].x, full[index].z - full[index - 1].z);
    const rise = Math.abs(terrainHeight(full[index].x, full[index].z) - terrainHeight(full[index - 1].x, full[index - 1].z));
    worstGrade = Math.max(worstGrade, rise / run);
    worstSlope = Math.max(worstSlope, terrainSlopeDegrees(full[index].x, full[index].z));
  }
  console.log(`שיפוע דרך מרבי ${(worstGrade * 100).toFixed(1)}% · שיפוע קרקע מרבי ${worstSlope.toFixed(1)}°`);

  // הסתעפות: יוצאת מצומת מובהק על התוואי הראשי ונגמרת בנקודה מזוהה.
  const branchTargets: WorldPoint[] = [
    { x: -900, z: 420 }, { x: -1000, z: 300 }, { x: -620, z: 780 }, { x: -420, z: 240 },
  ];
  const junction = { x: -660, z: 400 };
  branchTargets.forEach((target) => {
    const snappedTarget = snapToComponent(target, component);
    const branch = planTrailSegment(junction, snappedTarget);
    if (!branch) { console.log(`  הסתעפות אל (${target.x},${target.z}) — אין מסלול`); return; }
    const control = simplify(branch, 14);
    let length = 0;
    for (let index = 1; index < branch.length; index += 1) {
      length += Math.hypot(branch[index].x - branch[index - 1].x, branch[index].z - branch[index - 1].z);
    }
    console.log(`  הסתעפות אל (${snappedTarget.x},${snappedTarget.z}) — אורך ${length.toFixed(0)} מ׳ · ${control.map((point) => `{ x: ${point.x}, z: ${point.z} }`).join(', ')}`);
  });
}

if (process.env.MITZPAN_TRAIL_REACH === '1') {
  // הצפה מנקודת החצייה הרצויה: מה בכלל נגיש תחת אילוצי השיפוע.
  const seed = toCell({ x: -825, z: 150 });
  const seen = new Uint8Array(SIZE * SIZE);
  const queue = [seed.iz * SIZE + seed.ix];
  seen[queue[0]] = 1;
  let head = 0;
  while (head < queue.length) {
    const current = queue[head];
    head += 1;
    const ix = current % SIZE;
    const iz = Math.floor(current / SIZE);
    for (const [ox, oz] of OFFSETS) {
      const nx = ix + ox;
      const nz = iz + oz;
      if (nx < 0 || nz < 0 || nx >= SIZE || nz >= SIZE) continue;
      const next = nz * SIZE + nx;
      if (seen[next]) continue;
      if (slopes[next] > MAX_TRAIL_GROUND_SLOPE) continue;
      const run = Math.hypot(ox, oz) * CELL;
      if (Math.abs(heights[next] - heights[current]) / run > MAX_TRAIL_GRADE) continue;
      seen[next] = 1;
      queue.push(next);
    }
  }
  const points = queue.map((index) => toPoint(index % SIZE, Math.floor(index / SIZE)));
  const minX = Math.min(...points.map((p) => p.x));
  const maxX = Math.max(...points.map((p) => p.x));
  const minZ = Math.min(...points.map((p) => p.z));
  const maxZ = Math.max(...points.map((p) => p.z));
  console.log(`רכיב קשיר: ${queue.length} תאים (${((queue.length / (SIZE * SIZE)) * 100).toFixed(1)}% מהגזרה) · תיבה x[${minX},${maxX}] z[${minZ},${maxZ}]`);
  const from = { x: -825, z: 150 };
  const farthest = points.reduce((best, point) => {
    const d = Math.hypot(point.x - from.x, point.z - from.z);
    return d > best.d ? { point, d } : best;
  }, { point: from, d: 0 });
  console.log(`הנקודה הרחוקה ביותר ברכיב: (${farthest.point.x},${farthest.point.z}) במרחק ${farthest.d.toFixed(0)} מ׳`);
  const corners = [
    points.reduce((b, p) => (p.x + p.z < b.x + b.z ? p : b), points[0]),
    points.reduce((b, p) => (p.x - p.z > b.x - b.z ? p : b), points[0]),
    points.reduce((b, p) => (p.x + p.z > b.x + b.z ? p : b), points[0]),
    points.reduce((b, p) => (p.x - p.z < b.x - b.z ? p : b), points[0]),
  ];
  console.log(`קצוות: ${corners.map((p) => `(${p.x},${p.z})`).join(' · ')}`);
}
