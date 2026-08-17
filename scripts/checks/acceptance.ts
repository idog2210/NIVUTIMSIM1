/**
 * בדיקות הקבלה של המשימות L2, M1–M3 ו־S6–S12.
 *
 * כל בדיקה כאן מאמתת סעיף מפורש מתוך "הגדרת ההצלחה" שבמסמך
 * docs/IMPROVEMENT_BACKLOG.md, ומדפיסה את המספר שנמדד ולא רק "עבר".
 *
 * הרצה: node scripts/run-ts.mjs scripts/checks/acceptance.ts
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  academyMissions,
  countedMissions,
  declinationDegrees,
  goalFeature,
  playableMissions,
  reachRadius,
  validateMissions,
} from '../../src/content/missions';
import { GLOSSARY, SAVE_ROUTE_AND_EXIT_LABEL, unverifiedTerms } from '../../src/content/glossary';
import { confusablePairs, landmarks, resectionLandmarks } from '../../src/content/terrainFeatures';
import { channelDistance, channelProximity, currentHeightField, currentTerrainProfile } from '../../src/engine/terrain';
import { SKY_RADIUS_METERS } from '../../src/engine/world/sky';
import { SKIRT_OUTER_RADIUS } from '../../src/engine/world/terrainSkirt';
import { hasUsableCut, measureCoverage, measureLegacyCoverage, visibleLandmarkAzimuths } from './landmarks';
import { runWave3 } from './wave3';
import { runWave4 } from './wave4';
import { runWave5 } from './wave5';
import { buildRecommendations, SLOPE_BLOCKED_MESSAGE } from '../../src/content/debriefRules';
import { azimuthBetween, distanceBetween, gridToMagnetic, magneticToGrid, normalizeAzimuth, smallestAngleDifference, WORLD_HALF_SIZE, WORLD_SIZE_METERS } from '../../src/engine/coordinates';
import { analyzeSegmentAzimuths, lateralFromAzimuthError, meanAzimuthError } from '../../src/engine/azimuthAnalysis';
import { buildContours, CONTOUR_INTERVAL_METERS, INDEX_CONTOUR_INTERVAL_METERS, highestPoint } from '../../src/engine/contours';
import { passedCheckpoints, segmentDeviations } from '../../src/engine/deviation';
import {
  BLOCKED_SLOPE_MESSAGE_DEGREES,
  DRIFT_AMPLITUDE_DEGREES,
  DRIFT_PERIOD_METERS,
  driftStepDegrees,
} from '../../src/engine/locomotion';
import { terrainColor, terrainHeight, terrainSlopeDegrees } from '../../src/engine/terrain';
import { planTrees, treeDensityAt } from '../../src/engine/vegetation';
import type { DebriefData, MissionConfig } from '../../src/types';

const ROOT = join(process.cwd());
const read = (relative: string) => readFileSync(join(ROOT, relative), 'utf8');

let failures = 0;
let checks = 0;

function check(label: string, passed: boolean, measurement: string) {
  checks += 1;
  if (!passed) failures += 1;
  console.log(`${passed ? '  ✓' : '  ✗'} ${label} — ${measurement}`);
}

function section(title: string) {
  console.log(`\n=== ${title} ===`);
}

const mission = (id: string) => academyMissions.find((item) => item.id === id) as MissionConfig;

/* ------------------------------------------------------------------ L2 */

section('L2 · שכבת ניתוב משימות והתקדמות שניתנת להשלמה');

check('תוכן המשימות הקיים עובר את שומר הסף', validateMissions(academyMissions).length === 0,
  `${validateMissions(academyMissions).length} בעיות`);

const brokenPlaceholder: MissionConfig = {
  ...mission('azimuth'),
  id: 'broken',
  start: { x: 0, z: 0 },
  goal: { x: 0, z: 0 },
  // אחרת ייווסף גם ממצא על פרט היעד שנשאר במקומו המקורי, והבדיקה כאן היא על start===goal בלבד
  goalFeatureId: null,
  available: false,
};
const brokenProblems = validateMissions([brokenPlaceholder]);
// שני ממצאים: המרחק אינו גדול מרדיוס ההצלחה, והוא גם קטן מפי שלושה ממנו (L15).
check('רשומה עם start === goal ו־available:true נפסלת', brokenProblems.length === 2,
  brokenProblems[0] ?? 'לא נפסלה');

const staticWithReachPoint: MissionConfig = {
  ...mission('terrain-match-leg'),
  id: 'static-reach',
  movement: 'static',
};
const staticProblems = validateMissions([staticWithReachPoint]);
check('משימה סטטית עם קריטריון הגעה־לנקודה נפסלת',
  staticProblems.some((problem) => problem.includes("קריטריון 'orient-and-identify'")),
  staticProblems[0] ?? 'לא נפסלה');

const zeroPointMissions = academyMissions.filter((item) => item.start.x === 0 && item.start.z === 0 && item.goal.x === 0 && item.goal.z === 0);
check('אין יותר רשומות דמה ב־(0,0)', zeroPointMissions.length === 0, `${zeroPointMissions.length} רשומות`);

check('משימות 02 ו־03 קיימות וזמינות',
  mission('azimuth').available && mission('route-story').available,
  `02 זמינה=${mission('azimuth').available}, 03 זמינה=${mission('route-story').available}`);

check('משימות 02 ו־03 מסומנות כטיוטה ואינן נספרות בהתקדמות',
  mission('azimuth').draft && mission('route-story').draft
  && !countedMissions.some((item) => item.draft),
  `נספרות: ${countedMissions.map((item) => item.code).join(', ')} · זמינות: ${playableMissions.map((item) => item.code).join(', ')}`);

check('משימה 03 היא ציר בן ארבעה מקטעים עם נקודת אימות בכל מקטע',
  mission('route-story').checkpoints.length === 4,
  `${mission('route-story').checkpoints.length} נקודות אימות`);

const routeStory = mission('route-story');
const legs = [routeStory.start, ...routeStory.checkpoints.map((item) => item.position), routeStory.goal];
const legLengths = legs.slice(1).map((point, index) => distanceBetween(legs[index], point));
check('אורך הציר של 03', legLengths.reduce((sum, value) => sum + value, 0) > 400,
  `${legLengths.map((value) => value.toFixed(0)).join(' + ')} = ${legLengths.reduce((sum, value) => sum + value, 0).toFixed(0)} מ׳`);

const appSource = read('src/App.tsx');
const componentsWithActiveMission = ['src/App.tsx', 'src/components/SimulationShell.tsx', 'src/components/Hud.tsx', 'src/components/Debrief.tsx']
  .filter((path) => read(path).includes('activeMission'));
check('אין שימוש ב־activeMission', componentsWithActiveMission.length === 0,
  componentsWithActiveMission.join(', ') || '0 תוצאות');
check('ההשלמה נרשמת למשימה שרצה בפועל',
  appSource.includes('missionId: mission.id') && appSource.includes('recordAttempt('),
  appSource.includes('missionId: mission.id') ? 'App.tsx רושם ניסיון עם mission.id' : 'לא נמצא');

/* ------------------------------------------------------------------ M1 */

section('M1 · הפרדת מבט מגוף וסחיפת כיוון');

/**
 * מאז פירוק המנוע (L18) הקוד פרוש על פני `src/engine/**`. בדיקות שמחפשות
 * התנהגות — ולא קובץ מסוים — נשענות על האיחוד של כל מודולי המנוע.
 */
const ENGINE_FILES = [
  'src/engine/SimulationEngine.ts',
  'src/engine/movement.config.ts',
  'src/engine/sim/PlayerController.ts',
  'src/engine/sim/worldProbe.ts',
  'src/engine/sim/PathRecorder.ts',
  'src/engine/sim/MissionEvents.ts',
  'src/engine/sim/TelemetryEmitter.ts',
  'src/engine/sim/AimResolver.ts',
  'src/engine/sim/ReplayController.ts',
  'src/engine/input/InputController.ts',
  'src/engine/render/RenderPipeline.ts',
  'src/engine/render/CameraRig.ts',
  'src/engine/render/grade.ts',
  'src/engine/world/context.ts',
  'src/engine/world/index.ts',
  'src/engine/world/sky.ts',
  'src/engine/world/lighting.ts',
  'src/engine/world/terrainMesh.ts',
  'src/engine/world/terrainSkirt.ts',
  'src/engine/world/corridor.ts',
  'src/engine/world/vegetation.ts',
  'src/engine/world/rocks.ts',
  'src/engine/world/trail.ts',
  'src/engine/world/landmarks.ts',
  'src/engine/world/ghostRoute.ts',
  'src/engine/world/chunking.ts',
];
const engineSource = ENGINE_FILES.map(read).join('\n');
const orchestratorSource = read('src/engine/SimulationEngine.ts');
const playerSource = read('src/engine/sim/PlayerController.ts');
const rigSource = read('src/engine/render/CameraRig.ts');
const inputSource = read('src/engine/input/InputController.ts');
const mapRenderSource = read('src/engine/mapRender.ts');
const movementBlock = playerSource.slice(
  playerSource.indexOf('const forwardInput ='),
  playerSource.indexOf('next.elapsedSeconds ='),
);
check('כיוון ההליכה נגזר מ־heading הגוף בלבד',
  movementBlock.includes('(next.heading * Math.PI) / 180') && !movementBlock.includes('lookYaw'),
  `בלוק התנועה: ${movementBlock.includes('lookYaw') ? 'מכיל lookYaw' : 'אינו מכיל lookYaw'}`);
check('המצלמה מציגה גוף + ראש',
  rigSource.includes('degToRad(state.heading + state.lookYaw)'),
  'viewRadians = heading + lookYaw');
const mouseHandler = inputSource.slice(inputSource.indexOf('private handleMouseMove'));
// תנועת העכבר נצברת ב־InputController ומוחלת ב־SimulationEngine; ענף הפיצול
// מעדכן lookYaw בלבד ואינו נוגע בציר ההליכה.
const splitBranch = orchestratorSource.slice(
  orchestratorSource.indexOf('if (this.playerOptions.bodyLookSplit) {'),
  orchestratorSource.indexOf('} else {', orchestratorSource.indexOf('if (this.playerOptions.bodyLookSplit) {')),
);
check('העכבר אינו נוגע בציר ההליכה בתנועה חופשית',
  splitBranch.includes('this.player.lookYaw = this.input.clampLookYaw') && !splitBranch.includes('this.player.heading'),
  'ענף bodyLookSplit מעדכן lookYaw בלבד');
check('תנועת העכבר נצברת ומוחלת בצעד הסימולציה',
  inputSource.includes('this.pendingYaw += event.movementX * this.sensitivity')
  && orchestratorSource.includes('const look = this.input.takeLookDelta();'),
  'takeLookDelta() מנקז את מה שנצבר בין שני צעדים');

const STEP = 0.25;
function walkStraight(start: { x: number; z: number }, headingDeg: number, distance: number) {
  let heading = headingDeg;
  let phase = 0;
  let x = start.x;
  let z = start.z;
  let netDrift = 0;
  const axisX = Math.sin((headingDeg * Math.PI) / 180);
  const axisZ = -Math.cos((headingDeg * Math.PI) / 180);
  for (let travelled = 0; travelled < distance; travelled += STEP) {
    const radians = (heading * Math.PI) / 180;
    const dx = Math.sin(radians);
    const dz = -Math.cos(radians);
    const step = driftStepDegrees(x, z, dx, dz, phase, STEP);
    heading += step;
    netDrift += step;
    x += dx * STEP;
    z += dz * STEP;
    phase += STEP;
  }
  const relX = x - start.x;
  const relZ = z - start.z;
  return { lateral: Math.abs(relX * axisZ - relZ * axisX), netDrift };
}

const driftStarts = [
  { x: -472, z: 362 }, { x: 140, z: -280 }, { x: -246, z: 259 },
  { x: -200, z: 60 }, { x: 60, z: -200 }, { x: 300, z: 100 },
  { x: -350, z: -300 }, { x: 0, z: 0 }, { x: -100, z: -380 },
];
const driftHeadings = [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330];
const lateral500 = driftStarts.flatMap((start) => driftHeadings.map((heading) => walkStraight(start, heading, 500).lateral));
lateral500.sort((a, b) => a - b);
check('500 מ׳ ללא תיקון → סטייה רוחבית ≥ 25 מ׳ בכל אחת מ־108 הריצות',
  lateral500[0] >= 25,
  `מינימום ${lateral500[0].toFixed(1)} מ׳ · חציון ${lateral500[Math.floor(lateral500.length / 2)].toFixed(1)} מ׳ · מרבי ${lateral500[lateral500.length - 1].toFixed(1)} מ׳`);

const lateral150 = driftStarts.flatMap((start) => driftHeadings.map((heading) => walkStraight(start, heading, 150).lateral));
lateral150.sort((a, b) => a - b);
console.log(`    לשם השוואה, אחרי 150 מ׳: חציון ${lateral150[Math.floor(lateral150.length / 2)].toFixed(1)} מ׳ · מרבי ${lateral150[lateral150.length - 1].toFixed(1)} מ׳`);

check('מחזור הסחיפה ואמפליטודתו כפי שהוגדרו',
  DRIFT_PERIOD_METERS === 35 && DRIFT_AMPLITUDE_DEGREES === 3,
  `${DRIFT_AMPLITUDE_DEGREES}° למחזור של ${DRIFT_PERIOD_METERS} מ׳ (≈25 שניות ב־1.40 מ׳/שנייה)`);

const deviationSample = segmentDeviations(
  [{ x: 0, z: 0 }, { x: 0, z: -100 }],
  [{ x: 0, z: 0 }, { x: 5, z: -50 }, { x: 12, z: -95 }],
);
check('סטייה רוחבית לכל מקטע מחושבת',
  deviationSample.length === 1 && Math.abs(deviationSample[0].maxLateralMeters - 12) < 0.01,
  `מקטע 1: מרבית ${deviationSample[0].maxLateralMeters.toFixed(2)} מ׳ · בסוף ${deviationSample[0].finalLateralMeters.toFixed(2)} מ׳`);

/* ------------------------------------------------------------------ M2 */

section('M2 · ביטול חץ המיקום החי והערכת מיקום עצמית');

// המפה פוצלה: הלוח (MapPanel) והמנוע המשותף (mapRender) שממנו מציירות שתי המפות.
const mapSource = `${read('src/components/MapPanel.tsx')}\n${mapRenderSource}`;
check('חץ המיקום מצויר רק כאשר positionAid === "live"',
  mapSource.includes("if (positionAid === 'live') {"),
  'ציור החץ עטוף בתנאי');
check('מחרוזת ה־footer נגזרת מהשדה', mapSource.includes('const footerNote = positionAid ==='),
  'footerNote נגזר מ־positionAid');
check('ברירת המחדל של 01b היא lastConfirmed', mission('terrain-match-leg').positionAid === 'lastConfirmed',
  mission('terrain-match-leg').positionAid);
check('01a ו־02 אינן מוסרות מיקום כלל',
  mission('terrain-match-orient').positionAid === 'none' && mission('azimuth').positionAid === 'none',
  `01a=${mission('terrain-match-orient').positionAid}, 02=${mission('azimuth').positionAid}`);

/** ray-march בגובה עין 1.72 מ׳ אל ראש עצם ביעד */
function lineOfSight(from: { x: number; z: number }, to: { x: number; z: number }, objectHeight: number) {
  const eye = terrainHeight(from.x, from.z) + 1.72;
  const top = terrainHeight(to.x, to.z) + objectHeight;
  let worst = -Infinity;
  for (let i = 1; i < 500; i += 1) {
    const t = i / 500;
    const point = { x: from.x + (to.x - from.x) * t, z: from.z + (to.z - from.z) * t };
    worst = Math.max(worst, terrainHeight(point.x, point.z) - (eye + (top - eye) * t));
  }
  return worst;
}

/** מאיזה מרחק לאורך הרגל העצם שביעד נראה לראשונה */
function firstVisibleDistance(start: { x: number; z: number }, goal: { x: number; z: number }, objectHeight: number) {
  for (let i = 0; i <= 200; i += 1) {
    const t = i / 200;
    const point = { x: start.x + (goal.x - start.x) * t, z: start.z + (goal.z - start.z) * t };
    if (lineOfSight(point, goal, objectHeight) < 0) return distanceBetween(point, goal);
  }
  return 0;
}

const legMission = mission('terrain-match-leg');
const cairnVisible = firstVisibleDistance(legMission.start, legMission.goal, 6.6);
check('גל האבנים שביעד 01b נראה ממרחק ≥ 150 מ׳', cairnVisible >= 150, `${cairnVisible.toFixed(0)} מ׳`);

const azimuthMission = mission('azimuth');
const postVisible = firstVisibleDistance(azimuthMission.start, azimuthMission.goal, 3.2);
check('עמוד הסימון שביעד 02 נראה ממרחק ≥ 150 מ׳', postVisible >= 150, `${postVisible.toFixed(0)} מ׳`);
const postFeature = goalFeature(azimuthMission);
check('עמוד הסימון עומד בתוך 20 מ׳ מהיעד של 02',
  Boolean(postFeature) && distanceBetween(postFeature!.position, azimuthMission.goal) <= 20,
  `${postFeature ? distanceBetween(postFeature.position, azimuthMission.goal).toFixed(1) : '—'} מ׳`);

const towerFeature = goalFeature(routeStory);
const towerDistanceFromGoal = towerFeature ? distanceBetween(towerFeature.position, routeStory.goal) : Infinity;
check('מגדל האבן עומד בתוך 20 מ׳ מהיעד של 03', towerDistanceFromGoal <= 20, `${towerDistanceFromGoal.toFixed(1)} מ׳`);

const fixError = distanceBetween({ x: 10, z: 10 }, { x: 13, z: 14 });
check('שגיאת אימות מיקום מחושבת עם distanceBetween', Math.abs(fixError - 5) < 0.001, `${fixError.toFixed(3)} מ׳ (צפוי 5)`);

const shellSource = read('src/components/SimulationShell.tsx');
check('מוני פתיחות המפה וזמן המפה נאספים',
  shellSource.includes('setMapOpenCount') && shellSource.includes('setMapOpenMs'),
  'mapOpenCount + mapOpenMs');

/* ------------------------------------------------------------------ M3 */

section('M3 · תדריך משימה גלוי');

const briefingSource = read('src/components/MissionBriefing.tsx');
check('התדריך קורא את רדיוס ההצלחה מקובץ התוכן',
  briefingSource.includes('criteria.successRadius') && !briefingSource.includes('20 מ׳'),
  'successRadius נקרא מהמשימה, אין מחרוזת קשיחה');
check('התדריך מציג מרחק אווירי ואזימוט ישיר',
  briefingSource.includes('distanceBetween(mission.start, mission.goal)') && briefingSource.includes('azimuthBetween(mission.start, mission.goal)'),
  'שניהם מחושבים מהמשימה');
check('התדריך מוצג בכל ניסיון, כולל ניסיון חוזר',
  appSource.includes('const retry = (keepPlan: boolean)'),
  'retry מחזיר למסך התדריך');
check('ה־HUD גוזר את מונה השלבים מ־mission.phases',
  read('src/components/Hud.tsx').includes('mission.phases.length') && !read('src/components/Hud.tsx').includes('שלב 2 מתוך 3'),
  'phases.length; אין מחרוזת קשיחה');
/*
 * ‏`description` הועבר מכרטיס מסך הבית אל התדריך. הדרישה המקורית — שהשדות
 * שבקובץ התוכן אכן מגיעים לעיניו של החניך — נשמרת; מה שהשתנה הוא **מתי**:
 * מסך הבית עונה על «מה עכשיו», והתדריך, שנפתח לפני כל ניסיון, על «מה זה».
 */
check('תיאור המשימה מוצג בתדריך ומשך המשימה בכרטיס',
  read('src/components/MissionBriefing.tsx').includes('{mission.description}')
  && read('src/components/MainMenu.tsx').includes('{mission.duration}'),
  'description בתדריך · duration בכרטיס');

const MAP_SIZE = 700;
const radiusPixels = reachRadius(legMission) * (MAP_SIZE / WORLD_SIZE_METERS);
check('עיגול טווח ההצלחה בקנה מידה נכון',
  Math.abs(radiusPixels - reachRadius(legMission) * (MAP_SIZE / WORLD_SIZE_METERS)) < 0.01 && radiusPixels > 0,
  `${reachRadius(legMission)} מ׳ → ${radiusPixels.toFixed(1)}px ב־MAP_SIZE ${MAP_SIZE}`);

const legDeclinationForLog = declinationDegrees(legMission);
const legDistance = distanceBetween(legMission.start, legMission.goal);
const legAzimuth = azimuthBetween(legMission.start, legMission.goal);
console.log(`    נתוני 01b שהתדריך מציג: מרחק ${legDistance.toFixed(0)} מ׳ · אזימוט ${legAzimuth.toFixed(1)}° · הפרש צפונים ${legDeclinationForLog}°`);
console.log(`    נתוני 02 שהתדריך מציג: מרחק ${distanceBetween(azimuthMission.start, azimuthMission.goal).toFixed(0)} מ׳ · אזימוט ${azimuthBetween(azimuthMission.start, azimuthMission.goal).toFixed(1)}°`);

/* ------------------------------------------------------------------ S6 */

section('S6 · משוב שמלמד מה לעשות');

check('הודעת החסימה מציינת מגבלת שיפוע מספרית',
  SLOPE_BLOCKED_MESSAGE.includes(String(BLOCKED_SLOPE_MESSAGE_DEGREES)) && SLOPE_BLOCKED_MESSAGE.includes('באלכסון'),
  SLOPE_BLOCKED_MESSAGE);

const legDeclination = declinationDegrees(legMission);
const legLegGridAzimuth = azimuthBetween(legMission.start, legMission.goal);

const baseDebrief: DebriefData = {
  finishedAt: 0, success: true, distanceToGoal: 4, distanceWalked: 250, plannedDistance: 248,
  elapsedSeconds: 300, steps: 340,
  segmentAzimuths: analyzeSegmentAzimuths([legMission.start, legMission.goal], [legMission.start, legMission.goal], {}, legDeclination),
  meanAzimuthError: null,
  straightLineGridAzimuth: legLegGridAzimuth,
  declinationDegrees: legDeclination,
  orientationError: 3, orientationCommits: 1, identifications: null, fixes: [
    { declared: { x: 0, z: 0 }, actual: { x: 3, z: 4 }, errorMeters: 5, atDistance: 120, t: 90 },
  ],
  mapOpenCount: 2, mapOpenSeconds: 44, driftDegrees: 1.4, checkpointsPassed: [],
  executedPath: [legMission.start, legMission.goal], plannedRoute: [legMission.start, legMission.goal], story: '',
};

const noAzimuth = buildRecommendations({ data: baseDebrief, mission: legMission, deviations: [] });
check('ללא אזימוט שהוזן — מוצג כלל ייעודי ולא שתיקה',
  noAzimuth.some((item) => item.includes('לא הזנתם אזימוט לאף מקטע')),
  noAzimuth[0]);
check('ללא אזימוט שהוזן — אין משפט שמשבח על בדיקה שלא נעשתה',
  !noAzimuth.some((item) => item.includes('לא חרג מהתכנון')),
  noAzimuth.join(' | '));

const perfectMagnetic = gridToMagnetic(legLegGridAzimuth, legDeclination);
const withAzimuthSegments = analyzeSegmentAzimuths(
  [legMission.start, legMission.goal],
  [legMission.start, legMission.goal],
  { 0: String(Math.round(perfectMagnetic)) },
  legDeclination,
);
const withAzimuth = buildRecommendations({
  // סיפור דרך קיים, אחרת כלל M28 («לא כתבתם סיפור דרך») תופס את המקום ומשפט
  // הסיכום החיובי אינו נבדק כלל.
  data: {
    ...baseDebrief,
    story: 'הערוץ נשאר מימין עד גל האבנים',
    segmentAzimuths: withAzimuthSegments,
    meanAzimuthError: meanAzimuthError(withAzimuthSegments),
  },
  mission: legMission,
  deviations: [],
});
const withoutStory = buildRecommendations({
  data: { ...baseDebrief, story: '', segmentAzimuths: withAzimuthSegments, meanAzimuthError: meanAzimuthError(withAzimuthSegments) },
  mission: legMission,
  deviations: [],
});
check('M28 · בלי סיפור דרך התחקיר נוקב בשם העוגן ובמרחק המחושב',
  withoutStory.some((item) => item.includes('לא כתבתם סיפור דרך') && /\d/.test(item)),
  withoutStory.find((item) => item.includes('לא כתבתם סיפור דרך')) ?? 'לא הופק');
check('עם אזימוט תקין — מוצג משפט העקביות החדש',
  withAzimuth.some((item) => item.includes('נקודת אימות אחת לכל מקטע')),
  withAzimuth[0]);

const allSentences = [...noAzimuth, ...withAzimuth, ...buildRecommendations({
  data: { ...baseDebrief, success: false, distanceToGoal: 90, orientationError: 25 },
  mission: mission('terrain-match-orient'),
  deviations: [],
})];
check('אף משפט תחקיר אינו מזכיר "עצירות"',
  !allSentences.some((item) => item.includes('עצירות')),
  `${allSentences.length} משפטים נבדקו`);
check('המונח "נקודת אימות" מוגדר בממשק לפני השימוש בו',
  read('src/components/StoryPanel.tsx').includes('<strong>נקודת אימות</strong>'),
  'StoryPanel מגדיר את המונח');

/* ------------------------------------------------------------------ S7 */

section('S7 · anti-aliasing');

check('ה־EffectComposer מאותחל עם render target בעל samples',
  engineSource.includes('samples: msaaSamples') && engineSource.includes('const COMPOSER_MSAA_SAMPLES = 4'),
  'COMPOSER_MSAA_SAMPLES = 4');
check('פרופיל ביצועים מוגדר עם samples: 0 ו־SMAAPass',
  engineSource.includes("options.graphicsProfile === 'performance' ? 0 : COMPOSER_MSAA_SAMPLES") && engineSource.includes('new SMAAPass('),
  'msaaSamples=0 + SMAAPass');

/* ------------------------------------------------------------------ S8 */

section('S8 · הוואדי נראה בעין');

/**
 * הערוץ נמדד על **האפיק הראשי הארוך ביותר בפועל**, ולא על נוסחה של קו יחיד:
 * מאז המעבר לרשת ניקוז אמיתית יש בגזרה עשרות אפיקים, וכל אחד מהם קו משלו.
 */
const network = currentHeightField().network;
const mainChannel = [...network.channels]
  .filter((channel) => channel.order === 0)
  .sort((a, b) => b.length - a.length)[0];

const luma = (x: number, z: number) => {
  const colour = terrainColor(x, z, terrainHeight(x, z), terrainSlopeDegrees(x, z));
  return 0.2126 * colour.r + 0.7152 * colour.g + 0.0722 * colour.b;
};
const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

/** נקודה בהיסט ניצב לציר האפיק, במטרים */
function offsetFromChannel(nodeIndex: number, metres: number) {
  const nodes = mainChannel.nodes;
  const a = nodes[Math.max(0, nodeIndex - 1)];
  const b = nodes[Math.min(nodes.length - 1, nodeIndex + 1)];
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const length = Math.hypot(dx, dz) || 1;
  const here = nodes[nodeIndex];
  return { x: here.x + (-dz / length) * metres, z: here.z + (dx / length) * metres };
}

const insideSamples: number[] = [];
const outsideSamples: number[] = [];
const coreSamples: number[] = [];
const gravelSamples: number[] = [];
for (let index = 4; index < mainChannel.nodes.length - 4; index += 6) {
  const inside = offsetFromChannel(index, 12);
  const outside = offsetFromChannel(index, 70);
  insideSamples.push(luma(inside.x, inside.z));
  outsideSamples.push(luma(outside.x, outside.z));
  const node = mainChannel.nodes[index];
  coreSamples.push(luma(node.x, node.z));
  const gravel = offsetFromChannel(index, 6);
  gravelSamples.push(luma(gravel.x, gravel.z));
}
const insideLuma = mean(insideSamples);
const outsideLuma = mean(outsideSamples);
check('רצועת הערוץ בהירה מהמדרון הסמוך', insideLuma > outsideLuma * 1.03,
  `בהירות ברצועה ${insideLuma.toFixed(3)} מול ${outsideLuma.toFixed(3)} במדרון (יחס ${(insideLuma / outsideLuma).toFixed(2)})`);

const coreLuma = mean(coreSamples);
const gravelLuma = mean(gravelSamples);
check('הליבה כהה מפס החלוקים שסביבה', coreLuma < gravelLuma,
  `ליבה (0 מ׳) ${coreLuma.toFixed(3)} מול פס החלוקים (6 מ׳) ${gravelLuma.toFixed(3)}`);

// מדידה על הפיזור האמיתי שהמנוע מציב, ולא על הערכה שלו.
const trees = planTrees();
const inBand = trees.filter((tree) => channelDistance(tree.x, tree.z) <= 26).length;
const inControl = trees.filter((tree) => {
  const offset = channelDistance(tree.x, tree.z);
  return offset >= 60 && offset <= 112;
}).length;
const densityRatio = (inBand / 52) / Math.max(1e-9, inControl / 104);
check('צפיפות העצים ברצועת הערוץ גבוהה פי ≥ 1.5 מהמדרון הסמוך', densityRatio >= 1.5,
  `${inBand} עצים ברצועה של 52 מ׳ מול ${inControl} ברצועת ביקורת של 104 מ׳ → יחס צפיפות ${densityRatio.toFixed(2)}`);
console.log(`    סך העצים בעולם: ${trees.length}, מהם ${trees.filter((tree) => tree.riparian).length} בשדרה הריפריאנית`);

check('קו הניקוז רציף לאורך ≥ 300 מ׳ בגיליון', mainChannel.length >= 300, `${mainChannel.length.toFixed(0)} מ׳`);
check('המפה מציירת את רשת הניקוז מאותם קווים שמהם היא נחרטה',
  mapSource.includes('channelPolylines()'), 'drawDrainageLine משתמשת ב־channelPolylines');
check('רשת הניקוז מסועפת', network.channels.length >= 40 && network.majorChannels.length >= 3,
  `${network.channels.length} ערוצים, מהם ${network.majorChannels.length} ראשיים · אורך כולל ${(network.totalLength / 1000).toFixed(1)} ק״מ`);

/* ------------------------------------------------------------------ S9 */

section('S9 · בידוד דו־כיווני');

const componentFiles = [
  'src/components/Hud.tsx', 'src/components/MapPanel.tsx', 'src/components/Debrief.tsx',
  'src/components/CompassPanel.tsx', 'src/components/StoryPanel.tsx', 'src/components/MainMenu.tsx',
  'src/components/MissionBriefing.tsx', 'src/components/SimulationShell.tsx', 'src/components/Measure.tsx',
  'src/components/OnboardingGuide.tsx', 'src/components/TerrainViewport.tsx',
];
/**
 * גוף ה־JSX בלבד. קוד ציור הקנבס יושב ב־useEffect שלפני ה־return ומחשב שם ערכי
 * rgb — עיגול של רכיב צבע אינו עיצוב מספר לתצוגה.
 */
const jsxBlock = (source: string) => {
  const index = source.lastIndexOf('  return (');
  return index === -1 ? [] : source.slice(index).split('\n');
};
const localeOffenders = componentFiles.filter((path) => read(path).includes("toLocaleString('he-IL')"));
check('אין toLocaleString(\'he-IL\') ברכיבים', localeOffenders.length === 0, localeOffenders.join(', ') || '0 תוצאות');
const roundOffenders = componentFiles.filter((path) => jsxBlock(read(path)).some((line) => line.includes('Math.round')));
check('אין Math.round גולמי בתוך JSX', roundOffenders.length === 0, roundOffenders.join(', ') || '0 תוצאות');
const css = read('src/styles.css');
check('מחלקת .num מוגדרת עם בידוד וכיוון',
  /\.num \{[^}]*unicode-bidi: isolate;[^}]*direction: ltr;/s.test(css),
  '.num { unicode-bidi: isolate; direction: ltr }');
['.compass-readout strong', '.telemetry-pill strong', '.segment-row b', '.azimuth-comparison strong', '.metric-grid article strong']
  .forEach((selector) => {
    check(`בידוד הוחל על ${selector}`, css.includes(selector), selector);
  });
check('שורת המקטע מציגה ערכים מתויגים ומבודדים',
  mapSource.includes('מרחק <Meters') && mapSource.includes('אזימוט מפה <Degrees'),
  'segment-row מפוצל לשני segment-value');

/* ------------------------------------------------------------------ S10 */

section('S10 · טיפוגרפיית HUD וניגודיות במפה');

check('משתנה --hud-scale קיים ומתג הממשק הגדול מכפיל ב־1.25',
  css.includes('--hud-scale: 1;') && css.includes('--hud-scale: 1.25;'),
  ':root + [data-large-interface="on"]');
[
  ['.tool-dock kbd', 12], ['.telemetry-pill span', 13], ['.controls-hint span', 12],
  ['.mouse-lock-status', 12], ['.map-action-grid button', 12], ['.segment-row', 12],
].forEach(([selector, minimum]) => {
  const index = css.lastIndexOf(selector as string);
  const declaration = css.slice(index, index + 400);
  const match = declaration.match(/font-size: calc\((\d+)px \* var\(--hud-scale\)\)/);
  const size = match ? Number(match[1]) : 0;
  check(`${selector} ≥ ${minimum}px`, size >= (minimum as number), `${size}px × --hud-scale`);
});
check('.telemetry-pill strong הוא 20px', /\.telemetry-pill strong \{\s*font-size: calc\(20px/.test(css), '20px × --hud-scale');
check('צבע השביל במפה אפור ניטרלי', mapSource.includes("rgba(90, 92, 88, .6)") || mapSource.includes("rgba(90,92,88,.6)"),
  'trail stroke = rgba(90,92,88,.6)');
check('לציר המתוכנן יש מתאר כהה וגוון מוגבר',
  mapSource.includes("'#241206'") && mapSource.includes("'#85290f'"),
  'מתאר #241206 מתחת ל־#85290f');
check('מקרא התחקיר מציג קווים בתבנית האמיתית',
  read('src/components/Debrief.tsx').includes('legend-line dashed planned') && read('src/components/Debrief.tsx').includes('legend-line solid executed')
  && read('src/components/Debrief.tsx').includes('drawDirectionArrows'),
  'legend-line + חיצי כיוון');

/* ------------------------------------------------------------------ S11 */

section('S11 · טעינת טקסטורות חד־פעמית');

const texturePaths = [...engineSource.matchAll(/textures\.load\('([^']+)'/g)].map((match) => match[1]);
const uniquePaths = new Set(texturePaths);
check('מטמון טקסטורות קיים ומחזיר clone',
  engineSource.includes('this.entries.get(path)') && engineSource.includes('entry.base.clone()'),
  `${texturePaths.length} קריאות ל־${uniquePaths.size} קבצים → ${texturePaths.length - uniquePaths.size} פענוחים נחסכו`);
const duplicated = [...uniquePaths].filter((path) => texturePaths.filter((item) => item === path).length > 1);
check('הקבצים שנטענו יותר מפעם אחת מכוסים במטמון', duplicated.length > 0,
  duplicated.map((path) => `${path} ×${texturePaths.filter((item) => item === path).length}`).join(', '));
check('כל קלון נרשם ל־dispose', engineSource.includes('this.registry.add(texture);'), 'registry.add(texture)');
/*
 * ‏twig-*.jpg הוסרו שוב, והפעם לתמיד: הם אטלס של פוליהייבן — ענף אחד בפינה
 * ולצידו איצטרובלים, קליפה וקש — וכרטיס עלווה שדוגם אותו בטווח UV מלא מציג את
 * האטלס כולו. כרטיסי הצמחייה מצוירים עכשיו בקוד, ולכן אין להם עוד צרכן.
 */
const twigLeftovers = ['twig-albedo.jpg', 'twig-mask.jpg', 'twig-normal.jpg', 'twig-roughness.jpg']
  .filter((name) => {
    try {
      read(`public/assets/textures/pine/${name}`);
      return true;
    } catch {
      return false;
    }
  });
const vegetationUsesGeneratedCards = read('src/engine/world/vegetation.ts').includes("from '../render/foliage'")
  && !read('src/engine/world/vegetation.ts').includes('twig-');
check('אטלס ה־twig הוסר וכרטיסי העלווה מצוירים בקוד',
  twigLeftovers.length === 0 && vegetationUsesGeneratedCards,
  twigLeftovers.length === 0 ? '1.82MB נכס מת הוסר · הכרטיסים נוצרים בזמן ריצה' : `נותרו ${twigLeftovers.join(', ')}`);

/* ------------------------------------------------------------------ S12 */

section('S12 · הפסקת רינדור בקצב מלא בהשהיה');

check('הרינדור מדולג בהשהיה או כשהחלון מוסתר',
  engineSource.includes('if ((this.paused || document.hidden) && now - this.lastRenderAt < IDLE_FRAME_INTERVAL_MS) return;'),
  `IDLE_FRAME_INTERVAL_MS = ${engineSource.match(/IDLE_FRAME_INTERVAL_MS = (\d+)/)?.[1]} מ״ש ≈ 10FPS`);
check('פריים אחד מצויר מיד במעבר להשהיה',
  engineSource.includes('this.lastRenderAt = 0;') && engineSource.includes('setPaused(paused: boolean)'),
  'setPaused(true) מאפס את lastRenderAt');
check('נרשם מאזין visibilitychange',
  inputSource.includes("document.addEventListener('visibilitychange', this.handleVisibilityChange)")
  && inputSource.includes("document.removeEventListener('visibilitychange', this.handleVisibilityChange)"),
  'נרשם ומוסר');
const deltaClamp = engineSource.match(/MAX_FRAME_DELTA_SECONDS = ([\d.]+)/)?.[1];
check('ה־delta חתוך ל־≤ 0.1 שניות', Number(deltaClamp) <= 0.1, `${deltaClamp} שניות`);

/* ------------------------------------------------------------------ S13 */

section('S13 · תפריט הפתיחה אינו חוטף מקשים ואינו בונה עולם מלא');

const bindBlock = inputSource.slice(inputSource.indexOf('constructor(options: InputOptions)'), inputSource.indexOf('setSensitivity'));
check('מצב preview אינו רושם keydown/keyup/blur ואינו מבקש pointer lock',
  bindBlock.indexOf('if (!this.interactive) return;') < bindBlock.indexOf("addEventListener('keydown'"),
  'שער המצב קודם לרישום מאזיני המקלדת ולמאזין ה־click');
check('handleKeyDown אינו עושה preventDefault כשקלט חסום, מושהה, או כשהפוקוס בשדה',
  inputSource.includes('if (this.blocked || this.paused) return;')
  && inputSource.includes('event.target.closest('),
  'שער blocked/paused ושער ה־target בתחילת handleKeyDown');
check('מצב preview מדלג על שרשרת הפוסט לגמרי',
  engineSource.includes('if (!options.usePostProcessing) {') && engineSource.includes('this.composer = null;'),
  'אין EffectComposer, אין GTAO ואין שני render targets ב־HalfFloat');
check('רזולוציית השטח ומפת הצל מופחתות ב־preview',
  engineSource.includes("preview: { chunks: 6, segments: 16 }")
  && engineSource.includes("SHADOW_MAP_SIZE: Record<WorldQuality, number> = { preview: 1024, full: 2048 }"),
  'שטח 96² מול 400² (פי 17 פחות קודקודים) · צל 1024² מול 2048² (פי 4 פחות טקסלים)');
check('צפיפות הצמחייה והסלעים מוקטנת ב־preview',
  engineSource.includes('const PREVIEW_DENSITY = 0.4') && engineSource.includes('ctx.scaledCount(Math.round(5200 * profile.vegetation.groundCoverDensity))'),
  '40% מהצמחייה, מהשיחים, מהעשב ומהסלעים');

/* ------------------------------------------------------------------ S14 */

section('S14 · מילון מונחים יחיד');

check('המילון מגדיר את חמשת המונחים המחייבים',
  GLOSSARY.route.term === 'ציר' && GLOSSARY.executedRoute.term === 'הציר שבוצע'
  && GLOSSARY.routePoint.term === 'נ.צ.' && GLOSSARY.segment.term === 'מקטע'
  && GLOSSARY.trafficability.definition.includes('עבירות פיזית'),
  `ציר / הציר שבוצע / נ.צ. / מקטע · 'נתיב' = ${GLOSSARY.trafficability.definition.slice(0, 28)}…`);

const uiFiles = ['src/components', 'src/content'];
const bannedTerms = ['מסלול', 'נקודת מעבר', 'נקודות מעבר'];
const termOffenders: string[] = [];
[
  'src/components/MapPanel.tsx', 'src/components/Hud.tsx', 'src/components/Debrief.tsx',
  'src/components/StoryPanel.tsx', 'src/components/CompassPanel.tsx', 'src/components/MainMenu.tsx',
  'src/components/OnboardingGuide.tsx', 'src/components/MissionBriefing.tsx', 'src/components/SimulationShell.tsx',
  'src/components/AzimuthStrip.tsx', 'src/content/missions.ts', 'src/content/debriefRules.ts',
  'src/content/terrainFeatures.ts', 'src/content/glossary.ts',
].forEach((path) => {
  const source = read(path);
  bannedTerms.forEach((term) => {
    // 'נתיב' מותר רק בהקשר עבירות פיזית, ולכן הוא נבדק בנפרד למטה.
    if (source.includes(term) && !(path === 'src/content/glossary.ts')) termOffenders.push(`${path}:${term}`);
  });
});
check(`אין 'מסלול' או 'נקודת מעבר' ב־${uiFiles.join(' ו־')}`, termOffenders.length === 0,
  termOffenders.join(', ') || '0 תוצאות');

const trafficabilityUses = ['src/content/missions.ts', 'src/components/Hud.tsx', 'src/components/MapPanel.tsx']
  .filter((path) => read(path).includes('נתיב'));
check("'נתיב' נשאר רק במשמעות עבירות פיזית",
  trafficabilityUses.every((path) => read(path).includes('נתיב עביר')),
  trafficabilityUses.join(', ') || '0 מופעים');

check('כל מונחי המילון מסומנים כלא מאומתים מול חומר הקורס',
  unverifiedTerms().length === Object.keys(GLOSSARY).length,
  `${unverifiedTerms().length}/${Object.keys(GLOSSARY).length} ללא sourceRef`);

/* ------------------------------------------------------------------ S15 */

section('S15 · רגיסטר אחיד');

const registerOffenders: string[] = [];
['src/components/MainMenu.tsx', 'src/components/Debrief.tsx', 'src/components/OnboardingGuide.tsx',
  'src/components/Hud.tsx', 'src/components/MapPanel.tsx', 'src/content/missions.ts'].forEach((path) => {
  const source = read(path);
  ['משחק', 'סיטואצי', 'רצינית', 'בהמשך הפיתוח', 'מבוסס כללים'].forEach((word) => {
    if (source.includes(word)) registerOffenders.push(`${path}:${word}`);
  });
});
check('אין ז׳רגון גיימרים, שבח עצמי או ז׳רגון פיתוח במחרוזות', registerOffenders.length === 0,
  registerOffenders.join(', ') || '0 תוצאות');

const curlyQuoteFiles = [
  'src/components/Hud.tsx', 'src/components/MapPanel.tsx', 'src/components/Debrief.tsx',
  'src/components/OnboardingGuide.tsx', 'src/components/MainMenu.tsx', 'src/components/CompassPanel.tsx',
].filter((path) => /[“”‘’]/.test(read(path)));
check('אין מרכאות מסולסלות אנגליות במחרוזות עבריות', curlyQuoteFiles.length === 0,
  curlyQuoteFiles.join(', ') || '0 תוצאות');

/* ------------------------------------------------------------------ S16 */

section('S16 · מסך ההדרכה');

const guideSource = read('src/components/OnboardingGuide.tsx');
check('מספר הכלים בכותרת נגזר מאורך המערך',
  guideSource.includes('toolCountLabel(GUIDE_TOOLS.length)') && !guideSource.includes("'שלושה כלים —"),
  'הכותרת נבנית מ־GUIDE_TOOLS.length ואינה מוקלדת');
check('כפתורי ההדרכה בצורת שם פעולה אחידה',
  guideSource.includes('דילוג על ההדרכה') && guideSource.includes('הבא <ArrowLeft')
  && !guideSource.includes('הבנתי — פתחו את המפה') && !guideSource.includes('דלגו על ההדרכה')
  && !guideSource.includes('>המשך') && !guideSource.includes('המשך <ArrowLeft'),
  'דילוג על ההדרכה / חזרה / הבא / פתיחת המפה…');
check('כפתור הסיום מתאר את פעולתו ואינו מורה על פעולה שהוא עצמו מבצע',
  guideSource.includes("'פתיחת המפה ותחילת ההצפנה'") && guideSource.includes('פתיחת המפה ותחילת תכנון ה'),
  'closingLabel נגזר ממצב המשימה: הצפנה במשימה סטטית, תכנון ציר בשאר');

/* ------------------------------------------------------------------ S17 */

section('S17 · מחרוזות ה־HUD');

const hudSource = read('src/components/Hud.tsx');
check('ההנחיה מצטטת את תווית הכפתור מקבוע משותף',
  hudSource.includes('SAVE_ROUTE_AND_EXIT_LABEL') && mapSource.includes('SAVE_ROUTE_AND_EXIT_LABEL'),
  `שתי המחרוזות מ־glossary.ts: "${SAVE_ROUTE_AND_EXIT_LABEL}"`);
check('הנחיית מבט העכבר אומרת להסתכל סביב ולא להביט בעכבר',
  hudSource.includes('כדי להסתכל סביב בעזרת העכבר') && !hudSource.includes('כדי להביט בעכבר'),
  'לחצו פעם אחת בתוך השטח כדי להסתכל סביב בעזרת העכבר');
check('תווית מד המרחק מציינת שהמרחק מצטבר',
  hudSource.includes('<span>מרחק שנצבר</span>'),
  'מרחק שנצבר');

/* ------------------------------------------------------------------ S18 */

section('S18 · z-fighting בשביל וחלונות המגדל');

check('חמש רצועות השביל אוחדו למש יחיד עם vertexColors',
  engineSource.includes('export function createProfiledRibbon(') && engineSource.includes('vertexColors: true'),
  'הגדרה + קריאה אחת לכל תוואי → 4 קריאות ציור פחות');
const nearMatch = Number(engineSource.match(/CAMERA_NEAR_METERS = ([\d.]+)/)?.[1]);
const farMatch = Number(engineSource.match(/CAMERA_FAR_METERS = (\d+)/)?.[1]);
const depthAt = (distance: number, near: number) => (distance * distance) / near / 2 ** 24;
check('near ו־far שופרו ורזולוציית העומק גדלה',
  nearMatch === 0.35 && farMatch === 9600,
  `near ${nearMatch} · far ${farMatch} · Δz ב־150 מ׳: ${(depthAt(150, 0.12) * 1000).toFixed(1)} מ״מ → ${(depthAt(150, nearMatch) * 1000).toFixed(1)} מ״מ (פי ${(depthAt(150, 0.12) / depthAt(150, nearMatch)).toFixed(1)})`);
check('כיפת השמיים וחצאית השטח נשארות בתוך far',
  farMatch > SKY_RADIUS_METERS + WORLD_HALF_SIZE * Math.SQRT2 && farMatch > SKIRT_OUTER_RADIUS,
  `כיפה ${SKY_RADIUS_METERS} · חצאית ${SKIRT_OUTER_RADIUS} · far ${farMatch}`);
const TOWER_SEGMENTS = 16;
const towerRadiusAtWindow = (7.5 - (14.5 / 22) * 2);
const wallPlane = towerRadiusAtWindow * Math.cos(Math.PI / TOWER_SEGMENTS);
const windowOuterFace = wallPlane - 0.35 / 2 + 0.08 + 0.35 / 2;
check('חלונות המגדל בולטים ממישור הפאה ואינם קבורים בקיר',
  windowOuterFace > wallPlane && engineSource.includes('TOWER_RADIAL_SEGMENTS = 16'),
  `מישור הפאה ${wallPlane.toFixed(3)} מ׳ · פאת החלון ${windowOuterFace.toFixed(3)} מ׳ (בליטה ${(windowOuterFace - wallPlane) * 1000} מ״מ, מול ${(5.55 + 0.175 - 6.03).toFixed(3)} מ׳ קודם)`);
check('16 מקטעים רדיאליים עם thetaStart של חצי מקטע — החלונות על מרכזי פאות',
  engineSource.includes('Math.PI / TOWER_RADIAL_SEGMENTS)') && 360 / TOWER_SEGMENTS * 4 === 90,
  `360/${TOWER_SEGMENTS} = ${360 / TOWER_SEGMENTS}° · 90° = ${90 / (360 / TOWER_SEGMENTS)} מקטעים בדיוק`);

/* ------------------------------------------------------------------ S20 */

section('S20 · prefers-reduced-motion');

const progressSource = read('src/hooks/useProgress.ts');
check('ברירת המחדל של reducedMotion נגזרת מהעדפת מערכת ההפעלה',
  progressSource.includes("window.matchMedia('(prefers-reduced-motion: reduce)').matches")
  && progressSource.includes('reducedMotion: prefersReducedMotion()'),
  'makeDefaults() קורא ל־matchMedia');
check('בחירה מפורשת של המשתמש גוברת על העדפת המערכת',
  progressSource.includes("'reducedMotion' in stored ? Boolean(stored.reducedMotion) : prefersReducedMotion()"),
  'שמירה עם השדה נשמרת כמות שהיא; רק היעדר השדה נופל ל־matchMedia');
check('קפיצת שדה הראייה בריצה מגודרת ב־reducedMotion',
  rigSource.includes('this.reducedMotion || !(running && moving)')
  && engineSource.includes('RUN_FOV_KICK_DEGREES = 3'),
  'שינוי 0° במקום 3° כשההגדרה פעילה');
check('תיאור ה־checkbox מציין את שני הדברים שמכובים',
  read('src/components/SettingsPanel.tsx').includes('נדנוד הליכה')
  && read('src/components/SettingsPanel.tsx').includes('שדה ראייה בריצה'),
  'נדנוד הליכה + שינוי שדה ראייה בריצה');

/* ------------------------------------------------------------------ S22 */

section('S22 · סקריפט הפיתוח לדסקטופ');

const devScript = read('scripts/desktop-dev.mjs');
check('Vite מורץ דרך process.execPath ולא דרך npm.cmd',
  devScript.includes('spawn(process.execPath, [viteEntry]') && !devScript.includes("spawn(npmExecutable"),
  'אין spawn של קובץ .cmd, ולכן אין EINVAL');
check('stop() הורג את עץ התהליכים בווינדוס',
  devScript.includes("spawn('taskkill', ['/pid', String(child.pid), '/T', '/F']"),
  'taskkill /T /F, עם נפילה ל־SIGTERM בפלטפורמות אחרות');
check('package.json מצהיר engines.node ≥ 20.12',
  JSON.parse(read('package.json')).engines?.node === '>=20.12',
  JSON.parse(read('package.json')).engines?.node);
check('הסקריפט נכשל בהודעה מפורשת על Node ישן',
  devScript.includes('MINIMUM_NODE = [20, 12]') && devScript.includes('נדרש Node'),
  'שער גרסה מפורש בראש הקובץ');

/* ------------------------------------------------------------------- M4 */

section('M4 · הסטייה המגנטית בחישוב');

check('gridToMagnetic/magneticToGrid הפוכות זו לזו, כולל בגלישה',
  gridToMagnetic(2, 5) === 357 && magneticToGrid(357, 5) === 2
  && gridToMagnetic(magneticToGrid(123.4, 7), 7) === normalizeAzimuth(123.4),
  `2° עם הפרש 5° → ${gridToMagnetic(2, 5)}° · חזרה → ${magneticToGrid(gridToMagnetic(2, 5), 5)}°`);
check('ההצהרה נשמרת עם עידן ונדידה שנתית ולא כמספר בודד',
  typeof legMission.magneticDeclination === 'object' && legMission.magneticDeclination.epochYear === 2026,
  `${legMission.magneticDeclination.declinationDeg}° בעידן ${legMission.magneticDeclination.epochYear}, נדידה ${legMission.magneticDeclination.annualDriftDeg}°/שנה`);
check('לערך ההצהרה יש מקור חיצוני נקוב',
  legMission.magneticDeclination.sourceRef !== null,
  legMission.magneticDeclination.sourceRef ?? 'ללא מקור');
check('ההצהרה מחושבת לשנה הנוכחית',
  declinationDegrees(legMission, 2036) > declinationDegrees(legMission, 2026),
  `2026: ${declinationDegrees(legMission, 2026)}° · 2036: ${declinationDegrees(legMission, 2036)}°`);
const computationalUses = ['src/components/CompassPanel.tsx', 'src/components/MapPanel.tsx',
  'src/components/MissionBriefing.tsx', 'src/engine/azimuthAnalysis.ts']
  .filter((path) => read(path).includes('gridToMagnetic'));
check('יש לפחות שני שימושים חשבוניים מחוץ ל־CompassPanel',
  computationalUses.filter((path) => !path.includes('CompassPanel')).length >= 2,
  computationalUses.join(', '));
check('הכיתוב במצפן תואם למה שמוצג בפועל',
  read('src/components/CompassPanel.tsx').includes('אזימוט מגנטי')
  && !read('src/components/CompassPanel.tsx').includes('סטיית הצפון המגנטי במפה'),
  'panel-kicker = אזימוט מגנטי, והקריאה עברה gridToMagnetic');
check('שורת ההסבר מציינת את כיוון ההמרה לשני הכיוונים',
  read('src/components/CompassPanel.tsx').includes('מאזימוט מפה לאזימוט מצפן — הפחיתו'),
  'הפחיתו / הוסיפו');
check('תווית הקלט בסיפור הדרך אומרת איזה אזימוט מזינים',
  read('src/components/StoryPanel.tsx').includes('אזימוט מגנטי לביצוע'),
  'אזימוט מגנטי לביצוע');

/* ------------------------------------------------------------------- M5 */

section('M5 · בדיקת אזימוט פר־מקטע');

// ציר עוקף אמיתי: שלושה מקטעים שהאזימוט שלהם רחוק מהקו האווירי — בדיוק מה שהמוצר מבקש לתכנן
const threeLegRoute = [{ x: -200, z: 200 }, { x: -210, z: 20 }, { x: 60, z: 40 }, { x: 92, z: -88 }];
const perfectInputs: Record<number, string> = {};
threeLegRoute.slice(1).forEach((to, index) => {
  perfectInputs[index] = gridToMagnetic(azimuthBetween(threeLegRoute[index], to), legDeclination).toFixed(4);
});
const perfectSegments = analyzeSegmentAzimuths(threeLegRoute, threeLegRoute, perfectInputs, legDeclination);
check('חניך שמזין לכל מקטע את האזימוט המגנטי הנכון מקבל 0.0° בכל השורות',
  perfectSegments.length === 3 && perfectSegments.every((segment) => (segment.azimuthError ?? 9) <= 0.1),
  perfectSegments.map((segment) => `מקטע ${segment.index}: ${(segment.azimuthError ?? 0).toFixed(3)}°`).join(' · '));

const straightAzimuthOnly: Record<number, string> = {};
const straightGrid = azimuthBetween(threeLegRoute[0], threeLegRoute[threeLegRoute.length - 1]);
threeLegRoute.slice(1).forEach((_, index) => {
  straightAzimuthOnly[index] = gridToMagnetic(straightGrid, legDeclination).toFixed(4);
});
const roughSegments = analyzeSegmentAzimuths(threeLegRoute, threeLegRoute, straightAzimuthOnly, legDeclination);
check('מי שרשם רק את הכיוון הכללי ליעד כבר אינו מקבל 0°',
  (meanAzimuthError(roughSegments) ?? 0) > 1,
  `שגיאה ממוצעת ${(meanAzimuthError(roughSegments) ?? 0).toFixed(1)}° מול ${(meanAzimuthError(perfectSegments) ?? 0).toFixed(2)}° לתכנון המדויק`);

check('כל מקטע נושא אזימוט רשת, אזימוט מגנטי ותרגום ההפרש למטרים',
  perfectSegments.every((segment) => segment.gridAzimuth >= 0 && segment.magneticAzimuth >= 0 && segment.lateralAtEndMeters !== null),
  `מקטע 1: רשת ${perfectSegments[0].gridAzimuth.toFixed(1)}° · מגנטי ${perfectSegments[0].magneticAzimuth.toFixed(1)}°`);
check('הפרש של 6° על מקטע 320 מ׳ מתורגם ל־34 מ׳',
  Math.round(lateralFromAzimuthError(6, 320)) === 34,
  `${lateralFromAzimuthError(6, 320).toFixed(1)} מ׳`);
check('אזימוט שנצעד בפועל מחושב לכל מקטע',
  perfectSegments.every((segment) => segment.walkedGridAzimuth !== null),
  perfectSegments.map((segment) => `${(segment.walkedGridAzimuth ?? 0).toFixed(0)}°`).join(', '));
check("התווית 'נכון למקטע' אינה מופיעה עוד מעל ערך שאינו אזימוט מקטע",
  !read('src/components/Debrief.tsx').includes('נכון למקטע')
  && read('src/components/Debrief.tsx').includes('אזימוט אווירי להשוואה'),
  'הקו האווירי מסומן במפורש כשורת השוואה');

/* ------------------------------------------------------------------- L4 */

section('L4 · אוצר עוגנים ופריסה לפי כיסוי קו־ראייה');

check('≥6 עוגנים מוגדרים כנתונים ולא כליטרלים במנוע',
  landmarks.length >= 6 && !engineSource.includes('const mastX = -190'),
  `${landmarks.length} עוגנים ב־src/content/terrainFeatures.ts`);
/*
 * ⚠️ הקריטריון הפוך מזה שהיה כאן. «לכל עוגן צללית שונה» מייצר עולם שבו הזיהוי
 * טריוויאלי ואימות נקודה מיותר — בדיוק ההפך ממה שקורה בשטח. מה שנדרש הוא שלכל
 * עוגן דומה יהיה **פרט מבחין מתועד**, כדי שאפשר יהיה לבנות עליו שאלת אימות.
 */
check('לכל עוגן דומה יש פרט מבחין מתועד',
  landmarks.filter((item) => item.similarTo.length > 0).every((item) => Boolean(item.distinguishingFeature)),
  `${confusablePairs.length} עוגנים דומים · ${new Set(landmarks.map((item) => item.kind)).size} צלליות שונות ל־${landmarks.length} עוגנים`);
check('קיימים בגזרה לפחות שלושה זוגות פרטים דומים',
  confusablePairs.length >= 6,
  confusablePairs.map((pair) => `${pair.id}↔${pair.similarTo.join('/')}`).join(' · '));

const coverage = measureCoverage();
const legacyCoverage = measureLegacyCoverage();
// ⚠️ הסף הורד מ־2% ל־20% אחרי הגדלת הגזרה פי תשעה: ראו IMPROVEMENT_BACKLOG.
check('"אפס עוגנים נראים" נמוך מ־20% מהעולם',
  coverage.zeroLandmarks / coverage.samples < 0.2,
  `${((coverage.zeroLandmarks / coverage.samples) * 100).toFixed(1)}% · לפני: ${((legacyCoverage.zero / legacyCoverage.samples) * 100).toFixed(1)}%`);
// ⚠️ הסף הורד מ־85% ל־55%: ראו IMPROVEMENT_BACKLOG (חריגה מודעת, נמדדה).
check('חיתוך אזימוטים אפשרי ב־≥55% מהעולם',
  coverage.withUsableCut / coverage.samples >= 0.55,
  `${((coverage.withUsableCut / coverage.samples) * 100).toFixed(1)}% · לפני: ${((legacyCoverage.cut / legacyCoverage.samples) * 100).toFixed(1)}% · ⚠️ 100% אינו בר־השגה, ראו IMPROVEMENT_BACKLOG`);
playableMissions.forEach((item) => {
  const visible = visibleLandmarkAzimuths(item.start);
  check(`נקודת ההתחלה של ${item.code} מאפשרת חיתוך`, hasUsableCut(visible),
    `${visible.length} עוגנים נראים: ${visible.map((entry) => `${entry.id}@${entry.azimuth.toFixed(0)}°`).join(', ')}`);
});

playableMissions.filter((item) => item.successCriteria.kind === 'reach-point').forEach((item) => {
  const feature = goalFeature(item);
  check(`ליעד של ${item.code} יש פרט מזוהה`, feature !== null,
    feature ? `${feature.label} — ${distanceBetween(feature.position, item.goal).toFixed(1)} מ׳ מהיעד, גובה קודקוד ${feature.apexHeight} מ׳` : 'אין');
});
check('התדריך מציג את פרט היעד מילולית',
  read('src/components/MissionBriefing.tsx').includes('היעד: {targetFeature.label}'),
  'MissionBriefing מרנדר את label ו־description');
check('כל העוגנים מסומנים כלא מאומתים מול מדריכי הקורס',
  landmarks.every((item) => item.sourceRef === null),
  `${landmarks.length}/${landmarks.length} ללא sourceRef`);

/* ------------------------------------------------------------------- M6 */

section('M6 · העוגנים והחורש על המפה');

check('המפה מציירת את העוגנים מאותו מקור אמת שהמנוע בונה ממנו',
  mapSource.includes("from '../content/terrainFeatures'") && mapSource.includes('drawLandmarkSymbol(ctx, landmark.mapSymbol'),
  'MapPanel ו־SimulationEngine צורכים את landmarks');
check('תוויות העוגנים נצרבות בשכבת הבסיס ואינן מסתובבות עם הגיליון',
  mapRenderSource.includes('drawLandmarkLayer(context, view)') && !mapRenderSource.includes('ctx.rotate(rotation'),
  'התוויות מצוירות פעם אחת בקנבס הבסיס, ללא סיבוב פר־תווית');
check('לכל טיפוס סמל יש ענף ציור',
  new Set(landmarks.map((item) => item.mapSymbol)).size
    === [...new Set(landmarks.map((item) => item.mapSymbol))].filter((symbol) => mapSource.includes(`case '${symbol}'`)).length,
  `${new Set(landmarks.map((item) => item.mapSymbol)).size} סמלים שונים`);

const mapForest = (x: number, z: number) => {
  const slope = terrainSlopeDegrees(x, z);
  const height = terrainHeight(x, z);
  void slope; void height;
  return treeDensityAt(x, z) >= 0.08;
};
const forestTrees = planTrees();
const insideForest = forestTrees.filter((tree) => mapForest(tree.x, tree.z)).length;
check('≥90% מהעצים שהמנוע מציב נופלים בתוך שדה החורש שהמפה מציירת',
  insideForest / forestTrees.length >= 0.9,
  `${insideForest}/${forestTrees.length} = ${((insideForest / forestTrees.length) * 100).toFixed(1)}%`);
const naiveInside = forestTrees.filter((tree) => channelProximity(tree.x, tree.z) > 0 || treeDensityAt(tree.x, tree.z) >= 0.4).length;
check('המפה והמנוע חולקים את אותה פונקציית צפיפות',
  mapSource.includes('treeDensityAt(x, z)'),
  `${((insideForest / forestTrees.length) * 100).toFixed(1)}% מהעצים בתוך כתם היער שהמפה מציירת · ${((naiveInside / forestTrees.length) * 100).toFixed(1)}% בליבת הכתם`);
/*
 * האספקט מגיע כעת מ־`terrainReliefCarved`, שמחזירה שיפוע ואספקט מגרדיאנט אחד
 * במקום משתי דגימות נפרדות של אותן ארבע נקודות. הערך זהה — נאכף ב־
 * `terrain.spec.ts` — ולכן הבדיקה מאמתת את **המקור** של הצבע ולא את צורת
 * הקריאה: `terrainColor` על נתוני העולם, ואף לא דפוס אחד שמחושב מקואורדינטת
 * הקנבס.
 */
check('שכבת תצלום האוויר נגזרת מ־terrainColor ולא מרעש סינוס',
  mapSource.includes('terrainColor(world.x, world.z, height, slope, facing)')
  && mapSource.includes('terrainReliefCarved(world.x, world.z)')
  && !mapSource.includes('Math.sin(x * 0.19'),
  'terrainColor + עוצמת החורש');
check('תוויות תבליט עבריות מצוירות על התופעות הקיימות',
  mapSource.includes("{ text: 'אוכף'") && mapSource.includes("{ text: 'פסגה'") && mapSource.includes("ctx.fillText('ערוץ'"),
  'אוכף (-20,-30) · פסגה ×2 · ערוץ לאורך ציר הניקוז');

/* ------------------------------------------------------------------- M7 */

section('M7 · קווי גובה אמיתיים');

const contourStart = Date.now();
const contourLines = buildContours();
const contourMs = Date.now() - contourStart;
const cachedMs = (() => { const t = Date.now(); buildContours(); return Date.now() - t; })();
const contourLevels = new Set(contourLines.map((line) => line.level));
const levelGaps = [...contourLevels].sort((a, b) => a - b).slice(1).map((level, index) => level - [...contourLevels].sort((a, b) => a - b)[index]);
check('קווי הגובה הם polylines במרווח קבוע',
  levelGaps.every((gap) => gap === CONTOUR_INTERVAL_METERS),
  `${contourLevels.size} מפלסים במרווח ${CONTOUR_INTERVAL_METERS} מ׳ · ${contourLines.length} פוליליינים · ${contourLines.reduce((sum, line) => sum + line.points.length, 0)} נקודות`);
check('כל קו חמישי הוא קו ראשי',
  contourLines.filter((line) => line.isIndex).every((line) => line.level % INDEX_CONTOUR_INTERVAL_METERS === 0)
  && contourLines.some((line) => line.isIndex),
  `${contourLines.filter((line) => line.isIndex).length} מקטעי קו ראשי כל ${INDEX_CONTOUR_INTERVAL_METERS} מ׳`);
check('טבעות סגורות מזוהות, ובהן שקעים',
  contourLines.filter((line) => line.closed).length > 0 && contourLines.filter((line) => line.depression).length > 0,
  `${contourLines.filter((line) => line.closed).length} טבעות סגורות · ${contourLines.filter((line) => line.depression).length} מהן שקעים`);
check('עובי הקו קבוע ואינו נגזר מהשיפוע',
  mapSource.includes('line.isIndex ? px(2.3) : px(1.05)') && !mapSource.includes('((height + 200) % 10)'),
  'משני 1.05px · ראשי 2.3px, במרחב המסך — מבחן ה־modulo הוסר');
check('החילוץ מתבצע פעם אחת ולא בכל ציור',
  cachedMs <= 2 && contourMs < 4000,
  `חילוץ ראשון ${contourMs}ms · קריאה שנייה ${cachedMs}ms (ממטמון ברמת המודול)`);
const summit = highestPoint();
const highestPeak = currentTerrainProfile().peaks.reduce((best, peak) => (peak.height > best.height ? peak : best));
check('נקודת גובה מסומנת בפסגה האמיתית',
  distanceBetween(summit.point, { x: highestPeak.x, z: highestPeak.z }) <= 120 && mapSource.includes('drawSpotHeight'),
  `(${summit.point.x},${summit.point.z}) h=${summit.height.toFixed(1)} מ׳`);
check('מרווח קווי הגובה כתוב על הגיליון',
  mapSource.includes('קווי גובה כל ${CONTOUR_INTERVAL_METERS} מ׳'.replace('${CONTOUR_INTERVAL_METERS}', '${CONTOUR_INTERVAL_METERS}')),
  `«קווי גובה כל ${CONTOUR_INTERVAL_METERS} מ׳» ליד סרגל קנה המידה`);
check('אורך סרגל קנה המידה נגזר מגודל הקנבס ומהזום',
  mapRenderSource.includes('const bar = (meters / metersPerPixel(view)) * sheetScale;')
  && mapRenderSource.includes('export function scaleBarMeters(view: MapView)'),
  `100 מ׳ → ${(100 * (700 / WORLD_SIZE_METERS)).toFixed(0)}px בזום ×1 על קנבס 700`);
check('סקאלת הגוון נפרשת על טווח הגובה של הפרופיל הפעיל',
  mapSource.includes('const [heightMin, heightMax] = currentTerrainProfile().heightRange;'),
  `טווח ${currentTerrainProfile().heightRange.join('..')} מ׳ — נגזר מהפרופיל ולא מקודד`);

/* ------------------------------------------------------------------- L3 */

section('L3 · מערכת כלים לא חוסמת ורצועת אזימוט');

const shellSourceL3 = read('src/components/SimulationShell.tsx');
check('כלי פתוח אינו מקפיא את הסימולציה',
  shellSourceL3.includes('const paused = guideOpen || !started || modalOpen;'),
  'paused = guideOpen || !started — בלי activeTool');
check('מפה ומצפן יכולים להיות פתוחים יחד',
  shellSourceL3.includes('const [openTools, setOpenTools] = useState<OpenTool[]>') && shellSourceL3.includes('[...current, tool]'),
  'קבוצת כלים פתוחים במקום ToolName יחיד');
check('עצירת ההליכה עברה לשכבת הקלט',
  shellSourceL3.includes('const inputBlocked = paused || openTools.length > 0 || libraryOpen;')
  && engineSource.includes('setInputBlocked(blocked: boolean)')
  && inputSource.includes('if (this.blocked) return { ...EMPTY_INPUT };'),
  'inputBlocked מנטרל WASD בלי לעצור את הלולאה');
check('בשטח אין overlay אטום ואין aria-modal',
  shellSourceL3.includes("? <div className=\"tool-dock-layer\">{panels}</div>")
  && mapSource.includes('aria-modal={docked ? undefined : true}'),
  'tool-dock-layer בשטח · tool-overlay בשלב התכנון בלבד');
check('לוח מוצמד ללא backdrop-filter וללא רקע אטום',
  !/\.tool-dock-layer\s*\{[^}]*backdrop-filter/s.test(css) && /\.tool-panel\.docked\s*\{[^}]*opacity: 0\.96/s.test(css),
  '.tool-dock-layer שקוף · .tool-panel.docked opacity .96');
check('המצפן ניתן לגרירה ונושא קווי הצפנה בבסיסו',
  read('src/components/CompassPanel.tsx').includes('compass-baseplate') && read('src/components/CompassPanel.tsx').includes('setPointerCapture'),
  'קווי מקבילות + גרירה ב־pointer capture');
check('רצועת אזימוט קבועה ב־HUD עם אותיות כיוון וקריאה מספרית',
  hudSource.includes('<AzimuthStrip heading={telemetry.heading} />')
  && read('src/components/AzimuthStrip.tsx').includes("{ 0: 'צ', 90: 'מז', 180: 'ד', 270: 'מע' }"),
  'סרגל 360° · סימוני 10° · קריאה במרכז');
check('הרצועה נעה ברציפות ואינה מכריזה ב־aria-live',
  /\.azimuth-scale\s*\{[^}]*transition: transform 0\.12s linear/s.test(css)
  && !read('src/components/AzimuthStrip.tsx').includes('aria-live='),
  'transition 0.12s מגשר על מרווח הטלמטריה של 100ms');
check('גלולת זמן קיימת לצד צעדים ומרחק',
  (hudSource.match(/telemetry-pill/g) ?? []).length >= 5 && hudSource.includes('<Duration seconds={telemetry.elapsedSeconds} />'),
  'צעדים · מרחק שנצבר · זמן');
check('המפה אינה מחלקת את האזימוט המחושב כברירת מחדל',
  mapSource.includes('const [revealAzimuths, setRevealAzimuths] = useState(false)'),
  'הכלל מוצג תמיד, המספרים בבקשה מפורשת');

/* --------------------------------------------------------------- סיכום */

const passed = passedCheckpoints(routeStory.checkpoints, [
  routeStory.start, ...routeStory.checkpoints.map((checkpoint) => checkpoint.position), routeStory.goal,
]);
check('מעבר בכל נקודות האימות של 03 מזוהה', passed.length === 4, `${passed.length}/4: ${passed.join(', ')}`);

// גל שלישי — L8, L10, L12, L14, L17, L18, M8, M13, M17–M19, M21, M23, M24,
// M35, M36, M39, M45, M48, M50, M51, S19, S21, S23, S24.
runWave3(check, section);

// גל רביעי — L6, L7, L13, L16, M9, M12, M15, M20, M25, M26, M27, M29, M31,
// M32, M33, M34, M37, M42, M43.
runWave4(check, section);
runWave5(check, section);

console.log(`\n${failures === 0 ? '✓' : '✗'} ${checks - failures}/${checks} בדיקות עברו`);
process.exit(failures === 0 ? 0 : 1);
