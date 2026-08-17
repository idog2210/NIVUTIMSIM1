/**
 * כלי בחירת מיקומים — **לא בדיקת קבלה**.
 *
 * אחרי שינוי בשדה הגובה כל הקואורדינטות שבתוכן (עוגנים, נקודות התחלה ויעד,
 * נקודות אימות, מסדרון הכיול) מפסיקות להיות תקפות: עוגן שהוצב על פסגה עומד עכשיו
 * במדרון, ונקודת אימות שהייתה בקרקעית אגן יושבת על רכס. הכלי הזה בוחר אותן
 * מחדש **מדידה ולא לפי תחושה**, ומדפיס אותן מוכנות להעתקה לקובצי התוכן.
 *
 * הרצה: node scripts/run-ts.mjs scripts/checks/place-content.ts
 */
import { azimuthBetween, distanceBetween, WORLD_HALF_SIZE } from '../../src/engine/coordinates';
import { channelDistance, currentHeightField, forestMask, rockExposure, terrainHeight, terrainSlopeDegrees } from '../../src/engine/terrain';
import type { WorldPoint } from '../../src/types';
import { EYE_HEIGHT_METERS, hasUsableCut, lineOfSightClearance } from './landmarks';

const say = (text: string) => console.log(text);

/* ------------------------------------------------ מועמדי עוגן */

type Candidate = { x: number; z: number; height: number; prominence: number };

/** פסגות מקומיות עם בליטה — המקומות שמהם עוגן נראה למרחק */
function summitCandidates(step = 30, radius = 85): Candidate[] {
  const found: Candidate[] = [];
  const limit = WORLD_HALF_SIZE * 0.9;
  for (let z = -limit; z <= limit; z += step) {
    for (let x = -limit; x <= limit; x += step) {
      const here = terrainHeight(x, z);
      let highest = true;
      let lowestRing = Infinity;
      for (let angle = 0; angle < 12 && highest; angle += 1) {
        const radians = (angle / 12) * Math.PI * 2;
        for (const r of [radius / 2, radius]) {
          const other = terrainHeight(x + Math.cos(radians) * r, z + Math.sin(radians) * r);
          if (other > here) { highest = false; break; }
          lowestRing = Math.min(lowestRing, other);
        }
      }
      if (!highest) continue;
      if (terrainSlopeDegrees(x, z) > 20) continue;
      if (rockExposure(x, z) > 0.45) continue;
      found.push({ x, z, height: here, prominence: here - lowestRing });
    }
  }
  return found.sort((a, b) => b.height - a.height);
}

/** דגימת נקודות תצפית לחישוב כיסוי */
const COVERAGE_GRID = 34;
const observers: WorldPoint[] = [];
for (let iz = 0; iz < COVERAGE_GRID; iz += 1) {
  for (let ix = 0; ix < COVERAGE_GRID; ix += 1) {
    observers.push({
      x: -WORLD_HALF_SIZE + ((ix + 0.5) / COVERAGE_GRID) * WORLD_HALF_SIZE * 2,
      z: -WORLD_HALF_SIZE + ((iz + 0.5) / COVERAGE_GRID) * WORLD_HALF_SIZE * 2,
    });
  }
}

const APEX = 30;
const candidates = summitCandidates().slice(0, 150);
say(`מועמדי פסגה: ${candidates.length}`);

/** מטריצת נראות מראש — כל מועמד מול כל נקודת תצפית */
const visibility = candidates.map((candidate) => observers.map(
  (observer) => distanceBetween(observer, candidate) > 40
    && lineOfSightClearance(observer, candidate, APEX) < 0,
));

const chosen: number[] = [];
const azimuths: number[][] = observers.map(() => []);
const WANTED = 16;
while (chosen.length < WANTED) {
  let best = -1;
  let bestGain = -1;
  candidates.forEach((candidate, index) => {
    if (chosen.includes(index)) return;
    if (chosen.some((other) => distanceBetween(candidates[other], candidate) < 260)) return;
    let gain = 0;
    observers.forEach((observer, o) => {
      if (!visibility[index][o]) return;
      const list = [...azimuths[o], azimuthBetween(observer, candidate)];
      const before = hasUsableCut(azimuths[o].map((azimuth) => ({ azimuth })));
      const after = hasUsableCut(list.map((azimuth) => ({ azimuth })));
      gain += after && !before ? 4 : 1;
    });
    if (gain > bestGain) { bestGain = gain; best = index; }
  });
  if (best < 0) break;
  chosen.push(best);
  observers.forEach((observer, o) => {
    if (visibility[best][o]) azimuths[o].push(azimuthBetween(observer, candidates[best]));
  });
}

const withCut = azimuths.filter((list) => hasUsableCut(list.map((azimuth) => ({ azimuth })))).length;
const withNone = azimuths.filter((list) => list.length === 0).length;
say(`נבחרו ${chosen.length} עוגנים · חיתוך אפשרי ב־${((withCut / observers.length) * 100).toFixed(1)}% · אפס עוגנים ב־${((withNone / observers.length) * 100).toFixed(1)}%`);
say('');
say('=== מיקומי עוגנים ===');
chosen.forEach((index) => {
  const candidate = candidates[index];
  say(`  { x: ${Math.round(candidate.x)}, z: ${Math.round(candidate.z)} },  // h=${candidate.height.toFixed(0)} slope=${terrainSlopeDegrees(candidate.x, candidate.z).toFixed(1)}° prominence=${candidate.prominence.toFixed(0)}`);
});

/* ---------------------------------------------- מסדרון הכיול */

say('');
say('=== מסדרון כיול הצעדים (100 מ׳ מישורי) ===');
let bestCorridor: { from: WorldPoint; to: WorldPoint; drop: number } | null = null;
for (let z = -1200; z <= 1200; z += 60) {
  for (let x = -1200; x <= 1100; x += 60) {
    for (const angle of [0, 45, 90, 135]) {
      const radians = (angle * Math.PI) / 180;
      const from = { x, z };
      const to = { x: x + Math.cos(radians) * 100, z: z + Math.sin(radians) * 100 };
      let worst = 0;
      for (let step = 0; step <= 10; step += 1) {
        const t = step / 10;
        const point = { x: from.x + (to.x - from.x) * t, z: from.z + (to.z - from.z) * t };
        worst = Math.max(worst, Math.abs(terrainHeight(point.x, point.z) - terrainHeight(from.x, from.z)));
      }
      if (!bestCorridor || worst < bestCorridor.drop) bestCorridor = { from, to, drop: worst };
    }
  }
}
if (bestCorridor) {
  say(`  from: { x: ${bestCorridor.from.x}, z: ${bestCorridor.from.z} }, to: { x: ${Math.round(bestCorridor.to.x)}, z: ${Math.round(bestCorridor.to.z)} }  // הפרש גובה מרבי ${bestCorridor.drop.toFixed(2)} מ׳`);
}

/* ------------------------------------------ זוגות התחלה/יעד */

/** האם הקו בין שתי נקודות עביר לאורך כולו */
function worstSlopeAlong(a: WorldPoint, b: WorldPoint, samples = 120) {
  let worst = 0;
  for (let index = 0; index < samples; index += 1) {
    const t = index / samples;
    const point = { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
    worst = Math.max(worst, terrainSlopeDegrees(point.x, point.z));
  }
  return worst;
}

function describe(label: string, point: WorldPoint) {
  say(`  ${label.padEnd(16)} (${Math.round(point.x)},${Math.round(point.z)})  h=${terrainHeight(point.x, point.z).toFixed(1)}  slope=${terrainSlopeDegrees(point.x, point.z).toFixed(1)}°  יער=${forestMask(point.x, point.z).toFixed(2)}  סלע=${rockExposure(point.x, point.z).toFixed(2)}  ערוץ=${channelDistance(point.x, point.z).toFixed(0)}מ׳`);
}

say('');
say('=== זוגות התחלה/יעד ===');
const openPoints: WorldPoint[] = [];
for (let z = -1300; z <= 1300; z += 50) {
  for (let x = -1300; x <= 1300; x += 50) {
    if (terrainSlopeDegrees(x, z) > 12) continue;
    if (rockExposure(x, z) > 0.2) continue;
    openPoints.push({ x, z });
  }
}
say(`נקודות פתוחות ומתונות: ${openPoints.length}`);

function findPair(minDistance: number, maxDistance: number, maxSlope: number, openOnly: boolean) {
  let best: { a: WorldPoint; b: WorldPoint; worst: number } | null = null;
  for (let i = 0; i < openPoints.length; i += 3) {
    for (let j = i + 1; j < openPoints.length; j += 3) {
      const d = distanceBetween(openPoints[i], openPoints[j]);
      if (d < minDistance || d > maxDistance) continue;
      if (openOnly && (forestMask(openPoints[i].x, openPoints[i].z) > 0.3 || forestMask(openPoints[j].x, openPoints[j].z) > 0.3)) continue;
      const worst = worstSlopeAlong(openPoints[i], openPoints[j]);
      if (worst > maxSlope) continue;
      if (!best || worst < best.worst) best = { a: openPoints[i], b: openPoints[j], worst };
    }
  }
  return best;
}

const shortLeg = findPair(240, 300, 26, false);
if (shortLeg) {
  say(`רגל קצרה (01b/04): מרחק ${distanceBetween(shortLeg.a, shortLeg.b).toFixed(0)} מ׳ אזימוט ${azimuthBetween(shortLeg.a, shortLeg.b).toFixed(0)}° שיפוע מרבי ${shortLeg.worst.toFixed(1)}°`);
  describe('התחלה', shortLeg.a);
  describe('יעד', shortLeg.b);
}

const openLeg = findPair(430, 520, 24, true);
if (openLeg) {
  say(`רגל שטח פתוח (02): מרחק ${distanceBetween(openLeg.a, openLeg.b).toFixed(0)} מ׳ אזימוט ${azimuthBetween(openLeg.a, openLeg.b).toFixed(0)}° שיפוע מרבי ${openLeg.worst.toFixed(1)}°`);
  describe('התחלה', openLeg.a);
  describe('יעד', openLeg.b);
}

const longLeg = findPair(1250, 1450, 30, false);
if (longLeg) {
  say(`ציר ארוך (03): מרחק ${distanceBetween(longLeg.a, longLeg.b).toFixed(0)} מ׳ אזימוט ${azimuthBetween(longLeg.a, longLeg.b).toFixed(0)}° שיפוע מרבי ${longLeg.worst.toFixed(1)}°`);
  describe('התחלה', longLeg.a);
  describe('יעד', longLeg.b);
}

/* ------------------------------------------------ אפיקים ראשיים */

say('');
say('=== חמשת האפיקים הראשיים הארוכים ===');
[...currentHeightField().network.channels]
  .filter((channel) => channel.order === 0)
  .sort((a, b) => b.length - a.length)
  .slice(0, 5)
  .forEach((channel) => {
    const head = channel.nodes[0];
    const mouth = channel.nodes[channel.nodes.length - 1];
    say(`  אורך ${channel.length.toFixed(0)} מ׳ · ראש (${head.x.toFixed(0)},${head.z.toFixed(0)}) h=${terrainHeight(head.x, head.z).toFixed(0)} · שפך (${mouth.x.toFixed(0)},${mouth.z.toFixed(0)}) h=${terrainHeight(mouth.x, mouth.z).toFixed(0)}`);
  });

void EYE_HEIGHT_METERS;
