/**
 * תכנון תוואי השביל וההסתעפות — כלי בחירה, לא בדיקת קבלה.
 *
 * **שביל אינו נמצא בשטח, הוא נסלל בו.** הניסיון הקודם חיפש מסלול שכבר עומד
 * ב־15% שיפוע וב־20° שיפוע קרקע על התבליט הגולמי, ולא מצא: הקבוצה שעומדת בשני
 * האילוצים היא רצועה צרה ומקוטעת, צרה אף מרוחב תא התכנון. דרך עפר אמיתית נסללת
 * אחרת — בוחרים **מיקום** הגיוני, ואז חופרים וממלאים עד שהשיפוע מתאים. לכן כאן
 * נבחר תוואי לפי היגיון ניווטי בלבד:
 *
 * 1. הוא רץ על **קווי פרשת מים** — לעולם אינו נכנס לאפיק, ולכן אינו סוכר ניקוז.
 * 2. הוא מתרחק ≥150 מ׳ מיעד 03 ו־≥80 מ׳ מנקודת ההתחלה שלו.
 * 3. יש לו הסתעפות שנוגעת בציר 03 בערך ב־44% מאורכו — פרט אימות, לא קיצור דרך.
 *
 * הכשרת השיפוע נעשית אחר כך, ב־`src/engine/terrainTrail.ts`, שמחליק את הקרקע
 * לאורך התוואי בדיוק כפי שדחפור מחליק דרך.
 *
 * הרצה: node scripts/run-ts.mjs scripts/checks/plan-trail.ts
 */
import { distanceBetween, WORLD_HALF_SIZE } from '../../src/engine/coordinates';
import { channelDistance, terrainHeight, terrainSlopeDegrees } from '../../src/engine/terrain';
import { findMission } from '../../src/content/missions';
import type { WorldPoint } from '../../src/types';
import { simplify } from './route-trail';
import { sampleTrail } from '../../src/content/terrainFeatures';
import { earthworkFor } from '../../src/engine/terrainTrail';

const say = (text: string) => console.log(text);
const route = findMission('route-story')!;

/** מרווח רשת התכנון, במטרים */
const CELL = 10;

/** מרווח מזערי מציר אפיק — שביל שנכנס לאפיק סוכר אותו */
const CHANNEL_CLEARANCE = 24;

/** שיפוע קרקע שמעליו לא נסללת דרך גם אחרי חפירה */
const MAX_LOCATION_SLOPE = Number(process.env.MITZPAN_TRAIL_SLOPE ?? '27');

/**
 * מחיר כל מטר של עלייה או ירידה, ביחס למטר של אורך.
 *
 * זה מה שהופך את התוואי ל**דרך שהולכת עם קווי הגובה** ולא לקו ישר שחוצה אותם:
 * מחיר גבוה מכריח את המתכנן לעקוף גב במקום לטפס עליו, ובדיוק זה מה שמקטין את
 * החפירה שתידרש אחר כך.
 */
const RISE_PENALTY = Number(process.env.MITZPAN_TRAIL_RISE ?? '3');

const SIZE = Math.round((WORLD_HALF_SIZE * 2) / CELL) + 1;
const toPoint = (ix: number, iz: number): WorldPoint => ({
  x: -WORLD_HALF_SIZE + ix * CELL,
  z: -WORLD_HALF_SIZE + iz * CELL,
});
const toCell = (point: WorldPoint) => ({
  ix: Math.max(0, Math.min(SIZE - 1, Math.round((point.x + WORLD_HALF_SIZE) / CELL))),
  iz: Math.max(0, Math.min(SIZE - 1, Math.round((point.z + WORLD_HALF_SIZE) / CELL))),
});

const passable = new Uint8Array(SIZE * SIZE);
const slopes = new Float64Array(SIZE * SIZE);
const heights = new Float64Array(SIZE * SIZE);
for (let iz = 0; iz < SIZE; iz += 1) {
  for (let ix = 0; ix < SIZE; ix += 1) {
    const point = toPoint(ix, iz);
    const index = iz * SIZE + ix;
    heights[index] = terrainHeight(point.x, point.z);
    slopes[index] = terrainSlopeDegrees(point.x, point.z);
    const channel = channelDistance(point.x, point.z);
    const clearsChannel = !Number.isFinite(channel) || channel > CHANNEL_CLEARANCE;
    const inside = Math.abs(point.x) < WORLD_HALF_SIZE - 60 && Math.abs(point.z) < WORLD_HALF_SIZE - 60;
    /*
     * ריחוק ממשימה 03 הוא **תנאי סליליות** ולא סינון של הקצוות בלבד: שביל שעובר
     * ליד היעד פותר את המשימה בהליכה עיוורת עליו, וזו בדיוק התקלה ש־M8 קיים
     * בשבילה. המרווח כאן גדול מהנדרש בבדיקה, כדי שההחלקה לעקומה לא תכרסם בו.
     */
    const clearsMission = distanceBetween(point, route.goal) >= 170 && distanceBetween(point, route.start) >= 100;
    passable[index] = clearsChannel && inside && clearsMission && slopes[index] <= MAX_LOCATION_SLOPE ? 1 : 0;
  }
}
say(`תאים שאפשר לסלול בהם: ${passable.reduce((sum: number, value: number) => sum + value, 0)} מתוך ${SIZE * SIZE} (רשת ${CELL} מ׳, מרווח ${CHANNEL_CLEARANCE} מ׳ מאפיק)`);

const OFFSETS: [number, number][] = [];
for (let ox = -1; ox <= 1; ox += 1) {
  for (let oz = -1; oz <= 1; oz += 1) if (ox || oz) OFFSETS.push([ox, oz]);
}

/** ‏BFS על התאים הסלילים — מחזיר את מפת המרחקים מהמקור */
function flood(from: WorldPoint) {
  const seed = toCell(from);
  const distance = new Float64Array(SIZE * SIZE).fill(Infinity);
  const start = seed.iz * SIZE + seed.ix;
  if (!passable[start]) return distance;
  distance[start] = 0;
  const queue = [start];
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
      if (!passable[next] || Number.isFinite(distance[next])) continue;
      distance[next] = distance[current] + Math.hypot(ox, oz) * CELL;
      queue.push(next);
    }
  }
  return distance;
}

/** התא הסליל הקרוב ביותר לנקודה */
function snap(point: WorldPoint) {
  let best: WorldPoint = point;
  let bestDistance = Infinity;
  for (let iz = 0; iz < SIZE; iz += 1) {
    for (let ix = 0; ix < SIZE; ix += 1) {
      if (!passable[iz * SIZE + ix]) continue;
      const candidate = toPoint(ix, iz);
      const distance = distanceBetween(point, candidate);
      if (distance < bestDistance) { bestDistance = distance; best = candidate; }
    }
  }
  return best;
}

/** ‏A* עם ערימה בינארית; המחיר מעדיף קרקע מתונה, כפי שסולל דרך בוחר */
function plan(from: WorldPoint, to: WorldPoint): WorldPoint[] | null {
  const start = toCell(from);
  const goal = toCell(to);
  const startIndex = start.iz * SIZE + start.ix;
  const goalIndex = goal.iz * SIZE + goal.ix;
  if (!passable[startIndex] || !passable[goalIndex]) return null;
  const cost = new Float64Array(SIZE * SIZE).fill(Infinity);
  const cameFrom = new Int32Array(SIZE * SIZE).fill(-1);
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
  for (;;) {
    const current = pop();
    if (current === null) break;
    if (current === goalIndex) break;
    const ix = current % SIZE;
    const iz = Math.floor(current / SIZE);
    for (const [ox, oz] of OFFSETS) {
      const nx = ix + ox;
      const nz = iz + oz;
      if (nx < 0 || nz < 0 || nx >= SIZE || nz >= SIZE) continue;
      const next = nz * SIZE + nx;
      if (!passable[next]) continue;
      const run = Math.hypot(ox, oz) * CELL;
      const rise = Math.abs(heights[next] - heights[current]);
      // מחיר החפירה: כל מטר של עודף שיפוע הוא עבודת דחפור, ולכן הוא נקנס.
      const tentative = cost[current] + run + rise * RISE_PENALTY + Math.max(0, slopes[next] - 12) * run * 0.3;
      if (tentative >= cost[next]) continue;
      cost[next] = tentative;
      cameFrom[next] = current;
      push(next, tentative + Math.hypot(nx - goal.ix, nz - goal.iz) * CELL);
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

/* --------------------------------------------- בחירת הקצוות */

/** נקודת הסיום של ההסתעפות: על ציר 03, ב־44% מאורכו */
const AXIS_T = 0.44;
const axisEnd = snap({
  x: Math.round(route.start.x + (route.goal.x - route.start.x) * AXIS_T),
  z: Math.round(route.start.z + (route.goal.z - route.start.z) * AXIS_T),
});
say(`נקודת המפגש עם ציר 03 (${(AXIS_T * 100).toFixed(0)}%): (${axisEnd.x},${axisEnd.z}) · שיפוע ${terrainSlopeDegrees(axisEnd.x, axisEnd.z).toFixed(1)}°`);

/*
 * הקצוות נבחרים בשיטת «הקוטר»: הנקודה הרחוקה ביותר מנקודת המפגש היא קצה אחד,
 * והרחוקה ביותר ממנה היא הקצה השני. כך מתקבל התוואי הארוך ביותר שקיים ברכיב
 * הקשיר של קווי פרשת המים — ושביל ארוך הוא שביל שאפשר ללכת לאורכו כמעקה.
 */
const fromAxis = flood(axisEnd);
const pickFarthest = (distances: Float64Array, guard: () => boolean) => {
  let best: WorldPoint | null = null;
  let bestDistance = 0;
  for (let index = 0; index < distances.length; index += 1) {
    if (!Number.isFinite(distances[index]) || distances[index] <= bestDistance) continue;
    const point = toPoint(index % SIZE, Math.floor(index / SIZE));
    if (!guard()) continue;
    bestDistance = distances[index];
    best = point;
  }
  return best;
};
/* הקצוות כבר מובטחים על ידי מסכת הסליליות; כאן רק נשמרת החתימה */
const clearOfMission = () => true;

const endA = pickFarthest(fromAxis, clearOfMission);
if (!endA) {
  say('אין רכיב קשיר של קווי פרשת מים סביב נקודת המפגש');
} else {
  const fromA = flood(endA);
  const endB = pickFarthest(fromA, clearOfMission) ?? axisEnd;
  say(`קצוות התוואי: (${endA.x},${endA.z}) ↔ (${endB.x},${endB.z})`);

  const main = plan(endA, endB);
  if (!main) {
    say('לא נמצא מסלול בין הקצוות');
  } else {
    const control = simplify(main, 12).map((point) => ({ x: Math.round(point.x), z: Math.round(point.z) }));
    const length = main.slice(1).reduce((sum, point, index) => sum + distanceBetween(main[index], point), 0);
    say('');
    const work = earthworkFor(control, terrainHeight);
    say(`=== הציר הראשי · ${length.toFixed(0)} מ׳ · ${control.length} נקודות בקרה · חפירה ${work.maxCut.toFixed(1)} מ׳ · מילוי ${work.maxFill.toFixed(1)} מ׳ ===`);
    say('export const ridgeTrail: WorldPoint[] = [');
    say(`  ${control.map((point) => `{ x: ${point.x}, z: ${point.z} }`).join(', ')},`);
    say('];');

    /*
     * הצומת נלקחת מ**העקומה המצוירת** ולא ממסלול הרשת: העקומה סוטה ממנו במטרים
     * בודדים, וצומת שאינה יושבת על הקו שהחניך רואה אינה צומת.
     */
    const drawn = sampleTrail(control);
    /*
     * הצומת נבחרת לפי **אורך ההסתעפות בפועל** ולא לפי הקרבה האווירית לציר:
     * הנקודה הקרובה ביותר בקו אווירי הייתה מעבר למערכת אפיקים, וההסתעפות ממנה
     * נאלצה להקיף 1.3 ק״מ — כלומר לחזור על הציר הראשי עצמו.
     */
    let junction = drawn[0];
    let branch: WorldPoint[] | null = null;
    let branchBest = Infinity;
    for (let index = 0; index < drawn.length; index += 4) {
      const candidate = plan(drawn[index], axisEnd);
      if (!candidate) continue;
      const span = candidate.slice(1).reduce((sum, point, position) => sum + distanceBetween(candidate[position], point), 0);
      if (span < 100 || span > 800 || span >= branchBest) continue;
      branchBest = span;
      branch = candidate;
      junction = drawn[index];
    }
    say('');
    if (!branch) {
      say('לא נמצאה הסתעפות אל הציר');
    } else {
      const branchControl = simplify(branch, 10).map((point) => ({ x: Math.round(point.x), z: Math.round(point.z) }));
      // הנקודה הראשונה של ההסתעפות היא הצומת עצמה, ולא התא שהמתכנן יצא ממנו.
      branchControl[0] = { x: Math.round(junction.x), z: Math.round(junction.z) };
      const branchLength = branch.slice(1).reduce((sum, point, index) => sum + distanceBetween(branch[index], point), 0);
      const branchWork = earthworkFor(branchControl, terrainHeight);
      say(`=== ההסתעפות · ${branchLength.toFixed(0)} מ׳ · צומת (${junction.x},${junction.z}) · חפירה ${branchWork.maxCut.toFixed(1)} מ׳ · מילוי ${branchWork.maxFill.toFixed(1)} מ׳ ===`);
      say('export const branchTrail: WorldPoint[] = [');
      say(`  ${branchControl.map((point) => `{ x: ${point.x}, z: ${point.z} }`).join(', ')},`);
      say('];');
      say(`export const TRAIL_JUNCTION_POINT: WorldPoint = { x: ${Math.round(junction.x)}, z: ${Math.round(junction.z)} };`);
      say('');
      say(`מרחק מיעד 03: ${Math.min(...main.map((point) => distanceBetween(point, route.goal))).toFixed(0)} מ׳ · מהתחלה: ${Math.min(...main.map((point) => distanceBetween(point, route.start))).toFixed(0)} מ׳`);
      say(`גובה לאורך הציר: ${Math.min(...main.map((point) => terrainHeight(point.x, point.z))).toFixed(0)}–${Math.max(...main.map((point) => terrainHeight(point.x, point.z))).toFixed(0)} מ׳`);
    }
  }
}
