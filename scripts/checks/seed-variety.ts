/**
 * ‏`L15` — עולם חדש בכל seed, באותו קושי.
 *
 * שתי דרישות שמושכות לכיוונים הפוכים נמדדות כאן יחד: הגזרה חייבת להיות **שונה**
 * (מתאם גובה נמוך), אבל גם **שווה בקושי** — פילוג שיפועים, ניקוז וקריאוּת דומים,
 * אחרת «ניווט חדש באותו קושי» הוא הבטחה ריקה.
 */
import { WORLD_HALF_SIZE } from '../../src/engine/coordinates';
import { createHeightField, MEDITERRANEAN_HILLS, setTerrainProfile } from '../../src/engine/terrain';
import { sampleMissionEndpoints, MAX_ENDPOINT_SLOPE_DEGREES } from '../../src/engine/terrainPlacement';

let failures = 0;
const heading = (title: string) => console.log(`\n=== ${title} ===`);
const check = (label: string, passed: boolean, measurement: string) => {
  if (!passed) failures += 1;
  console.log(`${passed ? '✓' : '✗'} ${label} — ${measurement}`);
};
const report = () => {
  console.log(failures === 0 ? '\nכל הבדיקות עברו.' : `\n${failures} בדיקות נכשלו.`);
  if (failures > 0) process.exitCode = 1;
};

const SURVEY = MEDITERRANEAN_HILLS.seed;
const SEEDS = [404, 90210, 777001, 20260814, 20260815, 1, 2, 3, 555, 12345, 98765, 31337];

const sampleField = (seed: number) => createHeightField({ ...MEDITERRANEAN_HILLS, seed });

const grid = (field: ReturnType<typeof createHeightField>) => {
  const values: number[] = [];
  for (let z = -1400; z <= 1400; z += 40) for (let x = -1400; x <= 1400; x += 40) values.push(field.baseAt(x, z));
  return values;
};

const correlate = (a: number[], b: number[]) => {
  const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
  const ma = mean(a);
  const mb = mean(b);
  let covariance = 0;
  let varianceA = 0;
  let varianceB = 0;
  for (let index = 0; index < a.length; index += 1) {
    covariance += (a[index] - ma) * (b[index] - mb);
    varianceA += (a[index] - ma) ** 2;
    varianceB += (b[index] - mb) ** 2;
  }
  return covariance / Math.sqrt(varianceA * varianceB);
};

/** פילוג השיפועים והניקוז — מדדי הקושי של L9/L11, על רשת גסה יותר לשם המהירות */
const difficulty = (field: ReturnType<typeof createHeightField>) => {
  const slopes: number[] = [];
  for (let z = -WORLD_HALF_SIZE; z <= WORLD_HALF_SIZE; z += 30) {
    for (let x = -WORLD_HALF_SIZE; x <= WORLD_HALF_SIZE; x += 30) {
      const dx = (field.heightAt(x + 2.2, z) - field.heightAt(x - 2.2, z)) / 4.4;
      const dz = (field.heightAt(x, z + 2.2) - field.heightAt(x, z - 2.2)) / 4.4;
      slopes.push((Math.atan(Math.hypot(dx, dz)) * 180) / Math.PI);
    }
  }
  slopes.sort((a, b) => a - b);
  let climbing = 0;
  let segments = 0;
  field.network.channels.forEach((channel) => {
    let previous = field.heightAt(channel.nodes[0].x, channel.nodes[0].z);
    for (let index = 1; index < channel.nodes.length; index += 1) {
      const node = channel.nodes[index];
      const value = field.heightAt(node.x, node.z);
      segments += 1;
      if (value >= previous) climbing += 1;
      previous = value;
    }
  });
  return {
    median: slopes[Math.floor(slopes.length / 2)],
    above30: (slopes.filter((value) => value > 30).length / slopes.length) * 100,
    monotone: segments === 0 ? 0 : ((segments - climbing) / segments) * 100,
    km: field.network.totalLength / 1000,
  };
};

heading('L15 · עולם חדש בכל seed');

const base = grid(sampleField(SURVEY));
const repeat = grid(sampleField(SURVEY));
check('אותו seed מייצר עולם זהה ביט־לביט',
  base.every((value, index) => value === repeat[index]),
  `${base.length} דגימות, הפרש מרבי ${Math.max(...base.map((value, index) => Math.abs(value - repeat[index]))).toExponential(1)} מ׳`);

const correlations = SEEDS.map((seed) => ({ seed, r: correlate(base, grid(sampleField(seed))) }));
const sorted = correlations.map((row) => Math.abs(row.r)).sort((a, b) => a - b);
const median = sorted[Math.floor(sorted.length / 2)];
check(`מתאם הגובה מול גזרת הסקר נמוך מ־0.2 (חציון על ${SEEDS.length} seed)`,
  median < 0.2,
  `חציון |r| = ${median.toFixed(3)} · טווח ${sorted[0].toFixed(3)}–${sorted[sorted.length - 1].toFixed(3)}`);

/*
 * החציון ולא המקסימום, ובכוונה: אורך המתאם של התבליט הוא ~250 מ׳ על גזרה של
 * 3 ק״מ, ולכן מספר דרגות החופש הבלתי תלויות הוא עשרות בודדות ולא 5,041. שדות
 * **בלתי תלויים לחלוטין** באורך מתאם כזה נותנים |r| של עד ~0.35 מדגימה לדגימה;
 * דרישת מקסימום הייתה נכשלת על רעש דגימה ולא על דמיון אמיתי.
 */

const measured = [SURVEY, ...SEEDS.slice(0, 3)].map((seed) => ({ seed, ...difficulty(sampleField(seed)) }));
measured.forEach((row) => {
  console.log(`   seed ${String(row.seed).padStart(9)} · חציון שיפוע ${row.median.toFixed(1)}° · מעל 30° ${row.above30.toFixed(2)}% · מונוטוני ${row.monotone.toFixed(1)}% · ${row.km.toFixed(1)} ק״מ ערוצים`);
});
const spread = (values: number[]) => Math.max(...values) - Math.min(...values);
check('פילוג השיפועים נשמר בין ה־seed (פער חציון ≤3°)',
  spread(measured.map((row) => row.median)) <= 3,
  `חציונים ${measured.map((row) => row.median.toFixed(1)).join(' / ')}°`);
check('הניקוז יורד בכל ה־seed (≥99.5% מקטעים יורדים)',
  measured.every((row) => row.monotone >= 99.5),
  `${measured.map((row) => row.monotone.toFixed(1)).join(' / ')}%`);

SEEDS.slice(0, 4).forEach((seed) => {
  setTerrainProfile({ ...MEDITERRANEAN_HILLS, seed });
  const pair = sampleMissionEndpoints(1300, seed);
  check(`נדגם זוג התחלה־יעד ל־seed ${seed}`,
    pair !== null,
    pair ? `(${pair.start.x},${pair.start.z}) → (${pair.goal.x},${pair.goal.z}) · ${Math.round(Math.hypot(pair.goal.x - pair.start.x, pair.goal.z - pair.start.z))} מ׳` : 'לא נמצא זוג');
});
setTerrainProfile(MEDITERRANEAN_HILLS);
console.log(`   סף השיפוע להצבת נקודה: ${MAX_ENDPOINT_SLOPE_DEGREES}°`);

report();
