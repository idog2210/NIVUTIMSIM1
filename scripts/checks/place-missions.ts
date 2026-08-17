/**
 * סקר נקודות המשימה — כלי בחירה, לא בדיקת קבלה.
 *
 * ‏**עוגן שזז גורר את המשימה כולה.** היעד של 01b הוא «גל האבנים הצפוני» ולא זוג
 * קואורדינטות; ברגע שהעוגן קיבל מקום חדש, נקודת ההתחלה, נקודת ההתקפה, הפרט העוצר
 * ונקודת האימות של אותה משימה מפסיקות להיות תקפות. כאן הן נגזרות **מחדש מהעוגנים
 * ומהאפיקים** — ולא נכתבות ביד — כדי שהמשימה תישאר הגיונית בשטח.
 *
 * הרצה: node scripts/run-ts.mjs scripts/checks/place-missions.ts
 */
import { azimuthBetween, distanceBetween, WORLD_HALF_SIZE } from '../../src/engine/coordinates';
import {
  channelDistance,
  channelPolylines,
  forestMask,
  terrainHeight,
  terrainSlopeDegrees,
} from '../../src/engine/terrain';
import { findLandmark, resectionLandmarks } from '../../src/content/terrainFeatures';
import type { WorldPoint } from '../../src/types';
import { EYE_HEIGHT_METERS, hasUsableCut, lineOfSightClearance } from './landmarks';

const at = (id: string) => {
  const landmark = findLandmark(id)!;
  return { x: landmark.position.x, z: landmark.position.z };
};

/** העוגנים שנראים מנקודה, עם האזימוט אליהם */
function visibleAnchors(point: WorldPoint) {
  return resectionLandmarks
    .map((landmark) => ({ landmark, azimuth: azimuthBetween(point, { x: landmark.position.x, z: landmark.position.z }) }))
    .filter(({ landmark }) => {
      const target = { x: landmark.position.x, z: landmark.position.z };
      const distance = distanceBetween(point, target);
      if (distance < 60 || distance > landmark.recognitionRangeMeters) return false;
      return lineOfSightClearance(point, target, landmark.apexHeight) < 0;
    });
}

const gentle = (x: number, z: number, limit = 14) =>
  Math.abs(x) < WORLD_HALF_SIZE - 150 && Math.abs(z) < WORLD_HALF_SIZE - 150 && terrainSlopeDegrees(x, z) <= limit;

type Scored = { point: WorldPoint; anchors: number; detail: string };

/** סורק את הגזרה ומחזיר את הנקודה הטובה ביותר תחת תנאי ומדד */
function scan(accept: (x: number, z: number) => boolean, score: (x: number, z: number) => number, step = 25): Scored | null {
  let best: Scored | null = null;
  let bestScore = -Infinity;
  for (let z = -WORLD_HALF_SIZE + 150; z <= WORLD_HALF_SIZE - 150; z += step) {
    for (let x = -WORLD_HALF_SIZE + 150; x <= WORLD_HALF_SIZE - 150; x += step) {
      if (!accept(x, z)) continue;
      const value = score(x, z);
      if (value <= bestScore) continue;
      const seen = visibleAnchors({ x, z });
      bestScore = value;
      best = {
        point: { x, z },
        anchors: seen.length,
        detail: seen.slice(0, 4).map((item) => `${item.landmark.id}@${item.azimuth.toFixed(0)}°`).join(' · '),
      };
    }
  }
  return best;
}

/** ניקוד חיתוך: מספר העוגנים, ובונוס גדול על חיתוך שמיש */
const resectionScore = (x: number, z: number) => {
  const seen = visibleAnchors({ x, z });
  return seen.length + (hasUsableCut(seen.map((item) => ({ azimuth: item.azimuth }))) ? 40 : 0);
};

const say = (text: string) => console.log(text);

say(`גובה עין ${EYE_HEIGHT_METERS} מ׳ · ${resectionLandmarks.length} עוגני חיתוך`);

/* ------------------------------------------------ 01a · עמדת ההתמצאות */

const stand = scan(
  (x, z) => gentle(x, z, 11) && forestMask(x, z) < 0.2,
  resectionScore,
);
say('\n=== 01a · עמדת ההתמצאות ===');
say(`  ORIENT_STAND = { x: ${stand!.point.x}, z: ${stand!.point.z} }  // ${stand!.anchors} עוגנים · ${stand!.detail}`);

/* ------------------------------------------------ 01b/04 · הרגל הקצרה */

const cairn = at('north-cairn');

/*
 * שלוש הדרישות של הרגל הזו קשורות זו בזו ולכן הן נפתרות **יחד**: אזימוט מוסט
 * ב־15° שפוגע בקו ניקוז, נקודת התקפה שממנה נותרו פחות מ־200 מ׳ ליעד, וערוץ נוסף
 * ‏120 מ׳ **מעבר** ליעד שישמש פרט עוצר. חיפוש כל אחת בנפרד נותן נקודות שאינן
 * מתיישבות זו עם זו — וזה בדיוק מה שקרה כשהנקודות נבחרו ידנית.
 */
const AIM_OFF_DEGREES = 15;
const MARCH = (from: WorldPoint, azimuth: number, travel: number) => ({
  x: from.x + Math.sin((azimuth * Math.PI) / 180) * travel,
  z: from.z - Math.cos((azimuth * Math.PI) / 180) * travel,
});
const onChannel = (point: WorldPoint) => {
  const distance = channelDistance(point.x, point.z);
  return Number.isFinite(distance) && distance < 9;
};

type LegPlan = { start: WorldPoint; attack: WorldPoint; catcher: WorldPoint; anchors: number; detail: string };
let legPlan: LegPlan | null = null;
let legScore = -Infinity;
for (let z = -WORLD_HALF_SIZE + 150; z <= WORLD_HALF_SIZE - 150; z += 25) {
  for (let x = -WORLD_HALF_SIZE + 150; x <= WORLD_HALF_SIZE - 150; x += 25) {
    const span = distanceBetween({ x, z }, cairn);
    if (span < 230 || span > 320) continue;
    if (!gentle(x, z, 13)) continue;
    const direct = azimuthBetween({ x, z }, cairn);
    // פרט עוצר: ערוץ שחוצה את המשך הציר ב־120±15 מ׳ מעבר ליעד
    let catcher: WorldPoint | null = null;
    for (let travel = 106; travel <= 134; travel += 2) {
      const point = MARCH(cairn, direct, travel);
      if (onChannel(point)) { catcher = { x: Math.round(point.x), z: Math.round(point.z) }; break; }
    }
    if (!catcher) continue;
    // נקודת התקפה: המפגש של האזימוט המוסט עם קו ניקוז, כזו שנותרו ממנה פחות מ־200 מ׳
    let attack: WorldPoint | null = null;
    for (let travel = 80; travel <= span + 120; travel += 4) {
      const point = MARCH({ x, z }, direct + AIM_OFF_DEGREES, travel);
      if (!onChannel(point)) continue;
      const remaining = distanceBetween(point, cairn);
      if (remaining < 70 || remaining > 195) continue;
      attack = { x: Math.round(point.x), z: Math.round(point.z) };
      break;
    }
    if (!attack) continue;
    const seen = visibleAnchors({ x, z });
    const score = seen.length + (hasUsableCut(seen.map((item) => ({ azimuth: item.azimuth }))) ? 40 : 0) - terrainSlopeDegrees(x, z);
    if (score <= legScore) continue;
    legScore = score;
    legPlan = {
      start: { x, z },
      attack,
      catcher,
      anchors: seen.length,
      detail: seen.slice(0, 3).map((item) => `${item.landmark.id}@${item.azimuth.toFixed(0)}°`).join(' · '),
    };
  }
}

say('\n=== 01b/04 · הרגל הקצרה ===');
if (!legPlan) {
  say('  לא נמצאה נקודת התחלה שמקיימת את שלוש הדרישות יחד');
} else {
  const direct = azimuthBetween(legPlan.start, cairn);
  say(`  SHORT_LEG_START = { x: ${legPlan.start.x}, z: ${legPlan.start.z} }  // ${legPlan.anchors} עוגנים · ${legPlan.detail}`);
  say(`  SHORT_LEG_GOAL  = { x: ${cairn.x}, z: ${cairn.z} }  // גל האבנים הצפוני`);
  say(`  מרחק ${distanceBetween(legPlan.start, cairn).toFixed(0)} מ׳ · אזימוט ישיר ${direct.toFixed(1)}° · מוסט ${(direct + AIM_OFF_DEGREES).toFixed(1)}°`);
  say(`  נקודת התקפה = { x: ${legPlan.attack.x}, z: ${legPlan.attack.z} } · ${channelDistance(legPlan.attack.x, legPlan.attack.z).toFixed(1)} מ׳ מציר הניקוז · נותרו ${distanceBetween(legPlan.attack, cairn).toFixed(0)} מ׳`);
  say(`  פרט עוצר = { x: ${legPlan.catcher.x}, z: ${legPlan.catcher.z} } · ${distanceBetween(cairn, legPlan.catcher).toFixed(0)} מ׳ מעבר ליעד`);
}

/* ------------------------------------------------ 02 · רגל בשטח פתוח */

const post = at('open-marker-post');
say('\n=== 02 · רגל בשטח פתוח ===');
const openGoal = scan(
  (x, z) => gentle(x, z, 12) && forestMask(x, z) < 0.05,
  (x, z) => resectionScore(x, z) - Math.abs(distanceBetween({ x, z }, at('summit-pylon')) - 900) / 100,
);
const openStart = scan(
  (x, z) => {
    const span = distanceBetween({ x, z }, openGoal!.point);
    return span >= 400 && span <= 520 && gentle(x, z, 12) && forestMask(x, z) < 0.15;
  },
  resectionScore,
);
say(`  OPEN_LEG_START = { x: ${openStart!.point.x}, z: ${openStart!.point.z} }  // ${openStart!.anchors} עוגנים`);
say(`  OPEN_LEG_GOAL  = { x: ${openGoal!.point.x}, z: ${openGoal!.point.z} }  // עמוד הסימון · ${openGoal!.anchors} עוגנים`);
say(`  מרחק ${distanceBetween(openStart!.point, openGoal!.point).toFixed(0)} מ׳ · יער ${forestMask(openGoal!.point.x, openGoal!.point.z).toFixed(2)} · העמוד כרגע ב־(${post.x},${post.z})`);

/* ------------------------------------------------ 03 · הציר הארוך */

const tower = at('stone-tower');
const longStart = scan(
  (x, z) => {
    const span = distanceBetween({ x, z }, tower);
    return span >= 1200 && span <= 1400 && gentle(x, z, 12);
  },
  resectionScore,
);
say('\n=== 03 · הציר הארוך ===');
say(`  LONG_AXIS_START = { x: ${longStart!.point.x}, z: ${longStart!.point.z} }  // ${longStart!.anchors} עוגנים · ${longStart!.detail}`);
say(`  LONG_AXIS_GOAL  = { x: ${tower.x}, z: ${tower.z} }  // מגדל האבן`);
say(`  מרחק ${distanceBetween(longStart!.point, tower).toFixed(0)} מ׳ · אזימוט ${azimuthBetween(longStart!.point, tower).toFixed(0)}°`);

/* ------------------------------------------------ 06 · שחזור מיקום */

const cistern = at('basin-cistern');
const lost = scan(
  (x, z) => {
    const span = distanceBetween({ x, z }, cistern);
    return span >= 150 && span <= 230 && gentle(x, z, 14);
  },
  resectionScore,
);
say('\n=== 06 · שחזור מיקום ===');
say(`  start         = { x: ${lost!.point.x}, z: ${lost!.point.z} }  // ${lost!.anchors} עוגנים · ${lost!.detail}`);
say(`  declaredStart = { x: ${cistern.x}, z: ${cistern.z} }  // בור המים · שגיאה ${distanceBetween(lost!.point, cistern).toFixed(0)} מ׳`);

