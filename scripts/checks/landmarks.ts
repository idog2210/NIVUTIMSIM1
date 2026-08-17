/**
 * מבחן כיסוי קו־הראייה של אוצר העוגנים · L4
 *
 * ray-march מגובה עין 1.72 מ׳ אל קודקוד כל עוגן, על רשת 50×50 = 2500 דגימות.
 * הקריטריון: מכל נקודה בעולם נראים לפחות שני עוגנים שהפרש האזימוטים ביניהם
 * בתחום 30°–150° — כלומר חיתוך אזימוטים אפשרי בפועל ולא רק תיאורטית.
 *
 * הרצה: node scripts/run-ts.mjs scripts/checks/landmarks.ts
 */
import { azimuthBetween, WORLD_HALF_SIZE } from '../../src/engine/coordinates';
import { terrainHeight } from '../../src/engine/terrain';
import { landmarks, resectionLandmarks } from '../../src/content/terrainFeatures';
import { academyMissions } from '../../src/content/missions';
import type { WorldPoint } from '../../src/types';

/** גובה עין החניך, במטרים */
export const EYE_HEIGHT_METERS = 1.72;

/** צלעות רשת הדגימה — 50×50 = 2500 נקודות, כפי שהמשימה מגדירה */
export const LOS_GRID = 50;

/** תחום הפרש האזימוטים שבו חיתוך שתי מדידות נותן פתרון יציב */
export const MIN_CUT_ANGLE = 30;
export const MAX_CUT_ANGLE = 150;

/** מרווח הדגימה לאורך קו הראייה, במטרים */
const RAY_STEP_METERS = 4;

/**
 * האם קודקוד העצם נראה מנקודת התצפית.
 *
 * מחזיר את החריגה המרבית של הקרקע מעל קו הראייה: ערך שלילי = נראה.
 */
export function lineOfSightClearance(from: WorldPoint, to: WorldPoint, apexHeight: number) {
  const eye = terrainHeight(from.x, from.z) + EYE_HEIGHT_METERS;
  const top = terrainHeight(to.x, to.z) + apexHeight;
  const span = Math.hypot(to.x - from.x, to.z - from.z);
  if (span < 1) return -Infinity;
  const steps = Math.max(8, Math.ceil(span / RAY_STEP_METERS));
  let worst = -Infinity;
  for (let i = 1; i < steps; i += 1) {
    const t = i / steps;
    const x = from.x + (to.x - from.x) * t;
    const z = from.z + (to.z - from.z) * t;
    worst = Math.max(worst, terrainHeight(x, z) - (eye + (top - eye) * t));
  }
  return worst;
}

export function visibleLandmarkAzimuths(from: WorldPoint) {
  return resectionLandmarks
    .filter((landmark) => lineOfSightClearance(from, landmark.position, landmark.apexHeight) < 0)
    .map((landmark) => ({ id: landmark.id, azimuth: azimuthBetween(from, landmark.position) }));
}

/** האם קיים זוג עוגנים נראים שהפרש האזימוטים ביניהם בתחום החיתוך */
export function hasUsableCut(azimuths: { azimuth: number }[]) {
  for (let a = 0; a < azimuths.length; a += 1) {
    for (let b = a + 1; b < azimuths.length; b += 1) {
      const raw = Math.abs(azimuths[a].azimuth - azimuths[b].azimuth) % 360;
      const separation = raw > 180 ? 360 - raw : raw;
      if (separation >= MIN_CUT_ANGLE && separation <= MAX_CUT_ANGLE) return true;
    }
  }
  return false;
}

export type CoverageReport = {
  samples: number;
  zeroLandmarks: number;
  oneLandmark: number;
  withUsableCut: number;
  worstPoints: { point: WorldPoint; visible: number }[];
};

export function measureCoverage(grid = LOS_GRID): CoverageReport {
  let zeroLandmarks = 0;
  let oneLandmark = 0;
  let withUsableCut = 0;
  const worstPoints: { point: WorldPoint; visible: number }[] = [];
  let samples = 0;

  for (let iz = 0; iz < grid; iz += 1) {
    for (let ix = 0; ix < grid; ix += 1) {
      const point = {
        x: -WORLD_HALF_SIZE + ((ix + 0.5) / grid) * WORLD_HALF_SIZE * 2,
        z: -WORLD_HALF_SIZE + ((iz + 0.5) / grid) * WORLD_HALF_SIZE * 2,
      };
      samples += 1;
      const visible = visibleLandmarkAzimuths(point);
      if (visible.length === 0) zeroLandmarks += 1;
      if (visible.length === 1) oneLandmark += 1;
      if (hasUsableCut(visible)) withUsableCut += 1;
      else worstPoints.push({ point, visible: visible.length });
    }
  }

  return { samples, zeroLandmarks, oneLandmark, withUsableCut, worstPoints };
}

/**
 * מצב הפתיחה, לצורך השוואה: חמשת העוגנים שהיו מקודדים קשיח בתוך המנוע לפני L4.
 * שמור כאן כדי שהדלתא תהיה מדידה ולא הצהרה.
 */
export const LEGACY_ANCHORS = [
  { id: 'stone-tower', position: { x: 92, z: -88 }, apexHeight: 27 },
  { id: 'signal-mast', position: { x: -190, z: -315 }, apexHeight: 44 },
  { id: 'north-cairn', position: { x: -246, z: 259 }, apexHeight: 7.2 },
  { id: 'survey-pillar', position: { x: -78.6, z: -143.8 }, apexHeight: 1.4 },
  { id: 'open-marker-post', position: { x: 360, z: -380 }, apexHeight: 3.4 },
];

export function measureLegacyCoverage(grid = LOS_GRID) {
  let zero = 0;
  let cut = 0;
  let samples = 0;
  for (let iz = 0; iz < grid; iz += 1) {
    for (let ix = 0; ix < grid; ix += 1) {
      const point = {
        x: -WORLD_HALF_SIZE + ((ix + 0.5) / grid) * WORLD_HALF_SIZE * 2,
        z: -WORLD_HALF_SIZE + ((iz + 0.5) / grid) * WORLD_HALF_SIZE * 2,
      };
      samples += 1;
      const visible = LEGACY_ANCHORS
        .filter((anchor) => lineOfSightClearance(point, anchor.position, anchor.apexHeight) < 0)
        .map((anchor) => ({ azimuth: azimuthBetween(point, anchor.position) }));
      if (visible.length === 0) zero += 1;
      if (hasUsableCut(visible)) cut += 1;
    }
  }
  return { samples, zero, cut };
}

/* --------------------------------------------------------------- דו״ח --- */

if (process.env.MITZPAN_LANDMARK_REPORT === '1') {
  const report = measureCoverage();
  const legacy = measureLegacyCoverage();
  const percent = (value: number) => `${((value / report.samples) * 100).toFixed(1)}%`;
  console.log(`עוגנים: ${landmarks.length} סה״כ, ${resectionLandmarks.length} לחיתוך`);
  console.log(`דגימות: ${report.samples}`);
  console.log(`אפס עוגנים נראים: ${report.zeroLandmarks} (${percent(report.zeroLandmarks)}) — לפני: ${((legacy.zero / legacy.samples) * 100).toFixed(1)}%`);
  console.log(`עוגן אחד בלבד: ${report.oneLandmark} (${percent(report.oneLandmark)})`);
  console.log(`חיתוך אפשרי (30°–150°): ${report.withUsableCut} (${percent(report.withUsableCut)}) — לפני: ${((legacy.cut / legacy.samples) * 100).toFixed(1)}%`);

  academyMissions.filter((mission) => mission.available).forEach((mission) => {
    const visible = visibleLandmarkAzimuths(mission.start);
    console.log(`  ${mission.code} start (${mission.start.x},${mission.start.z}): ${visible.length} עוגנים · חיתוך=${hasUsableCut(visible)} · ${visible.map((item) => `${item.id}@${item.azimuth.toFixed(0)}°`).join(', ')}`);
  });

  report.worstPoints.slice(0, 10).forEach((entry) => {
    console.log(`  ללא חיתוך: (${entry.point.x.toFixed(0)},${entry.point.z.toFixed(0)}) — ${entry.visible} עוגנים נראים`);
  });
}
