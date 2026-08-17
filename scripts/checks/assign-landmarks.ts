/**
 * שיוך העוגנים למקומות החדשים — כלי בחירה, לא בדיקת קבלה.
 *
 * אחרי שינוי בשדה הגובה, `place-content` בוחר **מקומות** טובים לעוגנים אך אינו
 * יודע איזה עוגן שייך לאיזה מקום. כאן נעשה השיוך: כל עוגן קיים משויך למקום
 * הפנוי הקרוב אליו ביותר, כך שזהות הפרט נשמרת — «עמוד החשמל שעל הפסגה» נשאר על
 * הפסגה הגבוהה, ו«מגדל המים שבמערב» נשאר במערב — ובלי זה כל שם בקורס היה מצביע
 * על מקום אקראי.
 *
 * הרצה: node scripts/run-ts.mjs scripts/checks/assign-landmarks.ts
 */
import { azimuthBetween, distanceBetween, WORLD_HALF_SIZE } from '../../src/engine/coordinates';
import { channelDistance, rockExposure, terrainHeight, terrainSlopeDegrees } from '../../src/engine/terrain';
import { landmarks } from '../../src/content/terrainFeatures';
import type { WorldPoint } from '../../src/types';
import { hasUsableCut, lineOfSightClearance } from './landmarks';

type Candidate = { x: number; z: number; height: number; prominence: number };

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
const visibility = candidates.map((candidate) => observers.map(
  (observer) => distanceBetween(observer, candidate) > 40 && lineOfSightClearance(observer, candidate, APEX) < 0,
));

/*
 * ‏`basin-cistern` מתואר כטבעת אבן **בקרקעית האגן**. מקום על פסגה היה סותר את
 * התיאור שהחניך קורא בתדריך, ולכן הוא נבחר בנפרד — הנקודה הנמוכה ביותר בגזרה
 * המערבית שיש בה קרקע מתונה וקרבה לקו ניקוז.
 */
const BASIN_ID = 'basin-cistern';
const anchors = landmarks.filter((landmark) => landmark.usableForResection && landmark.id !== BASIN_ID);
const chosen: number[] = [];
const azimuths: number[][] = observers.map(() => []);
/*
 * נבחרים **יותר** מקומות ממספר העוגנים. בלי עודף, שלושת העוגנים האחרונים היו
 * מקבלים בהכרח את המקומות שנשארו — ו«ארובת הכבשן המערבית» נחתה במזרח הגזרה.
 * העודף הוא מה שמאפשר לאילוץ הכיווני להיות **קשיח** ולא קנס.
 */
const PLACE_SURPLUS = 14;
while (chosen.length < anchors.length + PLACE_SURPLUS) {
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

console.log(`נבחרו ${chosen.length} מקומות מועמדים ל־${anchors.length} עוגנים`);

/*
 * השיוך: הזוג (עוגן, מקום) עם המרחק הקטן ביותר נקבע ראשון, וכך הלאה. שיוך חמדני
 * לפי מרחק שומר על הגאוגרפיה של השמות — «המערבי» נשאר במערב — ומונע החלפות
 * שרירותיות שהיו הופכות את התיאור המילולי של כל פרט לשקר.
 */
const places = chosen.map((index) => candidates[index]);
const takenPlace = new Set<number>();
const takenAnchor = new Set<string>();
const pairs: { id: string; place: Candidate }[] = [];
/**
 * קנס על סתירה בין השם לגאוגרפיה.
 *
 * ‏«ארובת הכבשן המערבית» שמשויכת למקום במזרח הופכת כל תיאור מילולי בקורס לשקר,
 * ולכן הפרה של הכיוון שבשם יקרה יותר מכל מרחק. מזהה בלי כיוון מוגבל בתזוזה
 * רכה — הוא רשאי לזוז, אך המקום הקרוב עדיף.
 */
const DIRECTION_MARGIN = 200;
function conflicts(id: string, place: Candidate) {
  if (id.startsWith('west') && place.x > -DIRECTION_MARGIN) return true;
  if (id.startsWith('east') && place.x < DIRECTION_MARGIN) return true;
  // צפון הוא ‎-z‎ — כך מוגדר `azimuthBetween`, וזה מקור האמת לכל אזימוט במשחק.
  if (id.startsWith('north') && place.z > -DIRECTION_MARGIN) return true;
  if (id.startsWith('south') && !id.startsWith('southwest') && place.z < DIRECTION_MARGIN) return true;
  if (id.startsWith('southwest') && (place.x > -DIRECTION_MARGIN || place.z < DIRECTION_MARGIN)) return true;
  return false;
}

const options = anchors.flatMap((anchor) => places.map((place, index) => {
  const distance = distanceBetween({ x: anchor.position.x, z: anchor.position.z }, place);
  return {
    id: anchor.id,
    index,
    place,
    distance,
    cost: distance + Math.max(0, distance - 600) * 2,
    blocked: conflicts(anchor.id, place),
  };
})).filter((option) => !option.blocked).sort((a, b) => a.cost - b.cost);
options.forEach((option) => {
  if (takenPlace.has(option.index) || takenAnchor.has(option.id)) return;
  takenPlace.add(option.index);
  takenAnchor.add(option.id);
  pairs.push({ id: option.id, place: option.place });
});

/* הכיסוי נמדד על **המקומות שאוישו בפועל** ולא על כל המועמדים שנבחרו */
const assignedAzimuths: number[][] = observers.map(() => []);
pairs.forEach((pair) => {
  const slot = places.indexOf(pair.place);
  observers.forEach((observer, o) => {
    if (visibility[chosen[slot]][o]) assignedAzimuths[o].push(azimuthBetween(observer, pair.place));
  });
});
const withCut = assignedAzimuths.filter((list) => hasUsableCut(list.map((azimuth) => ({ azimuth })))).length;
const withNone = assignedAzimuths.filter((list) => list.length === 0).length;
console.log(`אוישו ${pairs.length}/${anchors.length} · חיתוך אפשרי ב־${((withCut / observers.length) * 100).toFixed(1)}% · אפס עוגנים ב־${((withNone / observers.length) * 100).toFixed(1)}%`);

/* קרקעית האגן — נבחרת בנפרד לפי הגובה, לא לפי הבליטה */
let basin: Candidate | null = null;
for (let z = -1200; z <= 1200; z += 30) {
  for (let x = -WORLD_HALF_SIZE * 0.9; x <= -200; x += 30) {
    if (terrainSlopeDegrees(x, z) > 12) continue;
    const distance = channelDistance(x, z);
    if (!Number.isFinite(distance) || distance < 40 || distance > 160) continue;
    const height = terrainHeight(x, z);
    if (!basin || height < basin.height) basin = { x, z, height, prominence: 0 };
  }
}

console.log('\n=== שיוך ===');
if (basin) console.log(`${BASIN_ID.padEnd(20)} { x: ${basin.x}, z: ${basin.z} }   // h=${basin.height.toFixed(0)} קרקעית אגן`);
anchors.filter((anchor) => !takenAnchor.has(anchor.id)).forEach((anchor) => {
  console.log(`${anchor.id.padEnd(20)} { x: ${anchor.position.x}, z: ${anchor.position.z} }   // נשאר במקומו — אין מקום פנוי שתואם את השם`);
});
pairs.forEach((pair) => {
  const landmark = landmarks.find((item) => item.id === pair.id)!;
  const moved = distanceBetween({ x: landmark.position.x, z: landmark.position.z }, pair.place);
  console.log(`${pair.id.padEnd(20)} { x: ${Math.round(pair.place.x)}, z: ${Math.round(pair.place.z)} }   // h=${pair.place.height.toFixed(0)} bl=${pair.place.prominence.toFixed(0)} זז ${moved.toFixed(0)} מ׳`);
});
