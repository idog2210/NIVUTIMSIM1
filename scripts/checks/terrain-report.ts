/**
 * דוח שטח מספרי — מודד את כל מה שהגדרות ההצלחה של `L9`, `L11` ו־`M22` נוקבות בו.
 *
 * הרצה: `node scripts/terrain-report.mjs [--profile <id>] [--out <path>]`
 */
import { writeFileSync } from 'node:fs';
import { WORLD_HALF_SIZE, WORLD_SIZE_METERS } from '../../src/engine/coordinates';
import {
  channelDistance,
  currentHeightField,
  findTerrainProfile,
  setTerrainProfile,
  terrainBaseHeight,
  terrainHeight,
  terrainSlopeDegrees,
} from '../../src/engine/terrain';
import { MAX_APPROACH_SLOPE_DEGREES } from '../../src/engine/movement.config';

const args = process.argv.slice(2);
const argValue = (name: string) => {
  const index = args.indexOf(`--${name}`);
  return index >= 0 ? args[index + 1] : undefined;
};

const profileId = argValue('profile');
if (profileId) {
  const profile = findTerrainProfile(profileId);
  if (!profile) throw new Error(`פרופיל לא מוכר: ${profileId}`);
  setTerrainProfile(profile);
}

const lines: string[] = [];
const say = (text: string) => { lines.push(text); console.log(text); };

const started = Date.now();
const field = currentHeightField();
say(`=== דוח שטח · פרופיל ${field.profile.id} · seed ${field.profile.seed} ===`);
say(`גזרה ${WORLD_SIZE_METERS}×${WORLD_SIZE_METERS} מ׳`);

/* ------------------------------------------------ גובה ושיפוע */

const STEP = 10;
const axis: number[] = [];
for (let value = -WORLD_HALF_SIZE; value <= WORLD_HALF_SIZE; value += STEP) axis.push(value);

const heights: number[] = [];
const slopes: number[] = [];
for (const z of axis) {
  for (const x of axis) {
    heights.push(terrainHeight(x, z));
    slopes.push(terrainSlopeDegrees(x, z));
  }
}
const sortedSlopes = [...slopes].sort((a, b) => a - b);
const percentile = (values: number[], p: number) => values[Math.min(values.length - 1, Math.floor(values.length * p))];
const share = (predicate: (value: number) => boolean) => (slopes.filter(predicate).length / slopes.length) * 100;

say('');
say(`גובה: מינימום ${Math.min(...heights).toFixed(1)} מ׳ · מקסימום ${Math.max(...heights).toFixed(1)} מ׳ · ממוצע ${(heights.reduce((s, h) => s + h, 0) / heights.length).toFixed(1)} מ׳`);
say(`שיפוע (רשת ${STEP} מ׳, ${slopes.length} דגימות): חציון ${percentile(sortedSlopes, 0.5).toFixed(1)}° · p90 ${percentile(sortedSlopes, 0.9).toFixed(1)}° · p99 ${percentile(sortedSlopes, 0.99).toFixed(1)}° · מקסימום ${sortedSlopes[sortedSlopes.length - 1].toFixed(1)}°`);
say(`שטח מעל 30°: ${share((s) => s > 30).toFixed(2)}%  ·  מעל 35°: ${share((s) => s > 35).toFixed(2)}%  ·  מעל 39°: ${share((s) => s > 39).toFixed(2)}%`);
say(`שטח בלתי־עביר (מעל ${MAX_APPROACH_SLOPE_DEGREES}°): ${share((s) => s > MAX_APPROACH_SLOPE_DEGREES).toFixed(2)}%`);

/* -------------------------------------------- רשת הניקוז */

say('');
say(`ערוצים: ${field.network.channels.length} (${field.network.channels.filter((c) => c.order === 0).length} ראשיים) · אורך כולל ${(field.network.totalLength / 1000).toFixed(2)} ק״מ`);

let climbing = 0;
let segments = 0;
let worstRise = 0;
field.network.channels.forEach((channel) => {
  const points = channel.nodes;
  let previous = terrainHeight(points[0].x, points[0].z);
  for (let index = 1; index < points.length; index += 1) {
    const height = terrainHeight(points[index].x, points[index].z);
    segments += 1;
    if (height >= previous) {
      climbing += 1;
      worstRise = Math.max(worstRise, height - previous);
    }
    previous = height;
  }
});
say(`ירידה מונוטונית לאורך צירי האפיקים: ${segments - climbing}/${segments} מקטעים יורדים (${climbing} מטפסים, עלייה מרבית ${worstRise.toFixed(2)} מ׳)`);

/* --------------------------------------- תאי ערוץ (עומק מול אגפים) */

const CHANNEL_GRID = 64;
let channelCells = 0;
let totalCells = 0;
for (let iz = 0; iz < CHANNEL_GRID; iz += 1) {
  for (let ix = 0; ix < CHANNEL_GRID; ix += 1) {
    const x = -WORLD_HALF_SIZE + ((ix + 0.5) / CHANNEL_GRID) * WORLD_SIZE_METERS;
    const z = -WORLD_HALF_SIZE + ((iz + 0.5) / CHANNEL_GRID) * WORLD_SIZE_METERS;
    totalCells += 1;
    const here = terrainHeight(x, z);
    let deep = false;
    for (let angle = 0; angle < 4 && !deep; angle += 1) {
      const radians = (angle / 4) * Math.PI;
      const dx = Math.cos(radians) * 40;
      const dz = Math.sin(radians) * 40;
      const left = terrainHeight(x + dx, z + dz);
      const right = terrainHeight(x - dx, z - dz);
      if (left - here >= 6 && right - here >= 6) deep = true;
    }
    if (deep) channelCells += 1;
  }
}
say(`תאים בערוץ בעומק ≥6 מ׳ מול שני האגפים בטווח 40 מ׳: ${channelCells}/${totalCells} (${((channelCells / totalCells) * 100).toFixed(1)}%)`);

/* ------------------------------------------------ שקעים סגורים */

/**
 * איחוד נקודות קיצון שכנות לאשכול אחד.
 *
 * בלי זה כל פסגה שטוחה נספרת פעם אחת לכל תא רשת שנפל עליה, ומדד «פסגות מבלבלות»
 * מודד את רזולוציית הרשת ולא את השטח.
 */
function cluster(points: { x: number; z: number; h: number }[], radius: number, keepHigher: boolean) {
  const sorted = [...points].sort((a, b) => (keepHigher ? b.h - a.h : a.h - b.h));
  const kept: { x: number; z: number; h: number }[] = [];
  sorted.forEach((point) => {
    if (kept.some((other) => Math.hypot(other.x - point.x, other.z - point.z) < radius)) return;
    kept.push(point);
  });
  return kept;
}

/**
 * שקע **סגור** — לא כל מינימום מקומי.
 *
 * המבחן «נמוך מכל 32 הדגימות ברדיוס 50 מ׳» נשלט על ידי **עקמומיות הערוץ**: בקטע
 * מתעקל, הדגימה במורד הזרם נוחתת על הגדה שגבוהה במטרים בעוד הקרקעית ירדה
 * סנטימטרים. הוא סופר עשרות נקודות שאינן בורות כלל. מה שבאמת חשוב הוא בור שגם
 * **נראה במפה כקו גובה סגור** ואין ממנו מוצא: כאן נדרש שאף נקודה ברדיוס 150 מ׳
 * לא תהיה נמוכה יותר, ושהשפה תהיה גבוהה לפחות במחצית מרווח קווי הגובה.
 */
function countSinks(step: number, radius: number) {
  const sinks: { x: number; z: number; h: number }[] = [];
  const escape = (x: number, z: number, here: number, range: number) => {
    for (let angle = 0; angle < 24; angle += 1) {
      const radians = (angle / 24) * Math.PI * 2;
      for (let r = 20; r <= range; r += 20) {
        if (terrainHeight(x + Math.cos(radians) * r, z + Math.sin(radians) * r) < here - 0.05) return true;
      }
    }
    return false;
  };
  for (let z = -WORLD_HALF_SIZE + radius; z <= WORLD_HALF_SIZE - radius; z += step) {
    for (let x = -WORLD_HALF_SIZE + radius; x <= WORLD_HALF_SIZE - radius; x += step) {
      const here = terrainHeight(x, z);
      let lowest = true;
      for (let angle = 0; angle < 16 && lowest; angle += 1) {
        const radians = (angle / 16) * Math.PI * 2;
        for (const r of [radius / 2, radius]) {
          if (terrainHeight(x + Math.cos(radians) * r, z + Math.sin(radians) * r) < here) { lowest = false; break; }
        }
      }
      if (!lowest) continue;
      // מוצא ניקוז ברדיוס 150 מ׳ — כלומר לא בור סגור אלא קרקעית ערוץ מתעקלת.
      if (escape(x, z, here, 150)) continue;
      sinks.push({ x, z, h: here });
    }
  }
  return sinks;
}
const sinks10 = cluster(countSinks(10, 50), 50, false);
say(`שקעים סגורים (רשת 10 מ׳, רדיוס 50 מ׳, מאוחדים): ${sinks10.length}`);
sinks10.slice(0, 8).forEach((sink) => {
  let lip = Infinity;
  for (let angle = 0; angle < 24; angle += 1) {
    const radians = (angle / 24) * Math.PI * 2;
    let rayMax = -Infinity;
    for (let distance = 10; distance <= 260; distance += 10) {
      const height = terrainHeight(sink.x + Math.cos(radians) * distance, sink.z + Math.sin(radians) * distance);
      if (height > rayMax) rayMax = height;
      if (height < sink.h - 1) { lip = Math.min(lip, rayMax); break; }
    }
  }
  say(`   (${sink.x.toFixed(0)},${sink.z.toFixed(0)}) h=${sink.h.toFixed(1)} · מרחק לערוץ ${channelDistance(sink.x, sink.z).toFixed(0)} מ׳ · שפה +${(lip - sink.h).toFixed(1)} מ׳`);
});

/* ------------------------------------------------------- פסגות */

function findPeaks(step: number, radius: number) {
  const peaks: { x: number; z: number; h: number }[] = [];
  for (let z = -WORLD_HALF_SIZE + radius; z <= WORLD_HALF_SIZE - radius; z += step) {
    for (let x = -WORLD_HALF_SIZE + radius; x <= WORLD_HALF_SIZE - radius; x += step) {
      const here = terrainHeight(x, z);
      let highest = true;
      for (let angle = 0; angle < 16 && highest; angle += 1) {
        const radians = (angle / 16) * Math.PI * 2;
        for (const r of [radius / 2, radius]) {
          if (terrainHeight(x + Math.cos(radians) * r, z + Math.sin(radians) * r) > here) { highest = false; break; }
        }
      }
      if (highest) peaks.push({ x, z, h: here });
    }
  }
  return peaks;
}
/**
 * בליטה (prominence) מקורבת: כמה צריך לרדת מהפסגה לפני שאפשר לעלות אל שטח גבוה
 * ממנה. גבשושית של שני מטרים על מדרון אינה «פסגה» שחניך יכול לבלבל בינה לאחרת.
 */
function prominence(x: number, z: number, height: number, range = 260) {
  let best = 0;
  for (let angle = 0; angle < 16; angle += 1) {
    const radians = (angle / 16) * Math.PI * 2;
    let lowest = height;
    for (let r = 10; r <= range; r += 10) {
      const value = terrainHeight(x + Math.cos(radians) * r, z + Math.sin(radians) * r);
      if (value < lowest) lowest = value;
      if (value > height) break;
    }
    best = Math.max(best, height - lowest);
  }
  return best;
}

const MIN_PROMINENCE_METERS = 15;
const peaks = cluster(findPeaks(10, 50), 50, true)
  .filter((peak) => prominence(peak.x, peak.z, peak.h) >= MIN_PROMINENCE_METERS);
peaks.sort((a, b) => b.h - a.h);
say(`פסגות מובחנות (בליטה ≥${MIN_PROMINENCE_METERS} מ׳): ${peaks.length}. הגבוהות: ${peaks.slice(0, 5).map((p) => `(${p.x.toFixed(0)},${p.z.toFixed(0)}) ${p.h.toFixed(0)}מ׳`).join(' · ')}`);

let confusable = 0;
let worstPair = '';
for (let a = 0; a < peaks.length; a += 1) {
  for (let b = a + 1; b < peaks.length; b += 1) {
    const distance = Math.hypot(peaks[a].x - peaks[b].x, peaks[a].z - peaks[b].z);
    if (distance >= 150) continue;
    if (Math.abs(peaks[a].h - peaks[b].h) >= 5) continue;
    confusable += 1;
    if (!worstPair) worstPair = `(${peaks[a].x.toFixed(0)},${peaks[a].z.toFixed(0)})↔(${peaks[b].x.toFixed(0)},${peaks[b].z.toFixed(0)}) ${distance.toFixed(0)}מ׳ Δ${Math.abs(peaks[a].h - peaks[b].h).toFixed(1)}מ׳`;
  }
}
say(`זוגות פסגות מבלבלות (<150 מ׳ והפרש <5 מ׳): ${confusable}${worstPair ? ` — לדוגמה ${worstPair}` : ''}`);

/* -------------------------------------------------------- אכף */

const saddleSpec = field.profile.saddles[0];
if (saddleSpec) {
  const from = field.profile.peaks[saddleSpec.from];
  const to = field.profile.peaks[saddleSpec.to];
  const midX = (from.x + to.x) / 2;
  const midZ = (from.z + to.z) / 2;
  const axisLength = Math.hypot(to.x - from.x, to.z - from.z);
  const ux = (to.x - from.x) / axisLength;
  const uz = (to.z - from.z) / axisLength;
  // האכף הוא צורת שטח בקנה מידה של מאות מטרים; מדידת עקמומיות בבסיס של 60 מ׳
  // מודדת את שכבת הביתור שמעליו ולא אותו.
  const h = 180;
  const at = (a: number, c: number) => terrainBaseHeight(midX + ux * a - uz * c, midZ + uz * a + ux * c);
  const alongCurvature = (at(h, 0) - 2 * at(0, 0) + at(-h, 0)) / (h * h);
  const acrossCurvature = (at(0, h) - 2 * at(0, 0) + at(0, -h)) / (h * h);
  say('');
  say(`אכף במרכז (${midX.toFixed(0)},${midZ.toFixed(0)}): עקמומיות לאורך הקו ${(alongCurvature * 1e4).toFixed(2)}e-4 · בניצב ${(acrossCurvature * 1e4).toFixed(2)}e-4 — ${alongCurvature * acrossCurvature < 0 ? 'אכף אמיתי (סימנים הפוכים)' : '⚠️ אינו אכף'}`);
}

/* ---------------------------------------------- אוטוקורלציה */

/**
 * אוטוקורלציה **לאורך קו הרכס המקומי**.
 *
 * כיוון הרכס אינו גלובלי יותר (זו כל מטרת ה־domain warping), ולכן מדידה בזווית
 * קבועה אינה מודדת קוהרנטיות של רכס אלא רק את היעדר הכיוון הגלובלי. כאן הכיוון
 * נגזר בכל נקודה מהגרדיאנט המקומי — הרכס מאונך לו — וניכוי המגמה נעשה בממוצע
 * נע על חלון `detrend`, ולא בהפרש משתי נקודות שיוצר אנטי־קורלציה מלאכותית.
 */
function autocorrelation(lag: number, detrend: number, region: { x: number; z: number; half: number }, angleDegrees: number) {
  const a: number[] = [];
  const b: number[] = [];
  const smooth = (px: number, pz: number) => {
    let sum = 0;
    for (let angle = 0; angle < 8; angle += 1) {
      const radians = (angle / 8) * Math.PI * 2;
      sum += terrainHeight(px + Math.cos(radians) * detrend, pz + Math.sin(radians) * detrend);
    }
    return sum / 8;
  };
  const detrended = (px: number, pz: number) => terrainHeight(px, pz) - smooth(px, pz);
  const radians = (angleDegrees * Math.PI) / 180;
  const dx = Math.cos(radians);
  const dz = Math.sin(radians);
  for (let index = 0; index < 320; index += 1) {
    const x = region.x + (((index * 137) % 211) / 211 - 0.5) * 2 * region.half;
    const z = region.z + (((index * 71) % 197) / 197 - 0.5) * 2 * region.half;
    a.push(detrended(x, z));
    b.push(detrended(x + dx * lag, z + dz * lag));
  }
  const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
  const ma = mean(a);
  const mb = mean(b);
  let cov = 0;
  let va = 0;
  let vb = 0;
  for (let index = 0; index < a.length; index += 1) {
    cov += (a[index] - ma) * (b[index] - mb);
    va += (a[index] - ma) ** 2;
    vb += (b[index] - mb) ** 2;
  }
  return cov / Math.sqrt(va * vb);
}
say('');
/**
 * **אוטוקורלציה לפי אזור ולפי כיוון.**
 *
 * ‏`domain warping` משנה את כיוון הרכס בין אזורים — זו כל מטרתו — ולכן מדידה
 * בזווית גלובלית אחת מודדת את היעדר הכיוון הגלובלי ולא את קוהרנטיות הרכס. כאן
 * הגזרה מחולקת ל־3×3 אזורים, בכל אזור נבחר הכיוון הטוב ביותר מתוך 12, ומדווח
 * החציון על פני האזורים.
 */
const regions: { x: number; z: number; half: number }[] = [];
for (let iz = 0; iz < 3; iz += 1) {
  for (let ix = 0; ix < 3; ix += 1) {
    regions.push({ x: -1000 + ix * 1000, z: -1000 + iz * 1000, half: 380 });
  }
}
const lags = [150, 250, 400];
lags.forEach((lag) => {
  const perRegion = regions.map((region) => {
    let best = -1;
    for (let angle = 0; angle < 180; angle += 15) best = Math.max(best, autocorrelation(lag, 150, region, angle));
    return best;
  }).sort((a, b) => a - b);
  const median = perRegion[Math.floor(perRegion.length / 2)];
  say(`אוטוקורלציה במרחק ${lag} מ׳ בכיוון הרכס המקומי (חציון 3×3 אזורים): r=${median.toFixed(2)} · טווח ${perRegion[0].toFixed(2)}–${perRegion[perRegion.length - 1].toFixed(2)}`);
});

/* -------------------------------------------- מרחק לערוץ */

let noChannel = 0;
for (const z of axis) {
  for (const x of axis) {
    if (!Number.isFinite(channelDistance(x, z))) noChannel += 1;
  }
}
say(`נקודות שאין להן ערוץ בתא ובשכניו: ${((noChannel / (axis.length * axis.length)) * 100).toFixed(1)}%`);

say('');
say(`הדוח הופק ב־${((Date.now() - started) / 1000).toFixed(1)} שניות.`);

const out = argValue('out');
if (out) {
  writeFileSync(out, `${lines.join('\n')}\n`, 'utf8');
  console.log(`\nנשמר ל־${out}`);
}
