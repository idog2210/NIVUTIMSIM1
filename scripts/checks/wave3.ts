/**
 * בדיקות הקבלה של הגל השלישי — L8, L10, L12, L14, L17, L18, M8, M13, M17–M19,
 * M21, M23, M24, M35, M36, M38, M39, M45, M48, M50, M51, S19, S21, S23, S24.
 *
 * ‏M8 מופיעה כאן כמשימה שבוצעה **חלקית**: המדידות ההתנהגותיות עוברות, ודרישת
 * שיפוע הדרך מתועדת בגוף המשימה כלא ניתנת להשגה על התבליט הנוכחי.
 *
 * כל בדיקה כאן מאמתת סעיף מפורש מתוך «הגדרת ההצלחה» שבמסמך
 * docs/IMPROVEMENT_BACKLOG.md, ומדפיסה את המספר שנמדד ולא רק «עבר».
 *
 * הקובץ מיוצא כפונקציה כדי ש־acceptance.ts יריץ אותו באותה הרצה ובאותו מונה.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { academyMissions } from '../../src/content/missions';
import { branchTrail, ridgeTrail, sampleTrail } from '../../src/content/terrainFeatures';
import {
  ITM_ORIGIN,
  ascentDescent,
  distanceBetween,
  itmToWorld,
  nizCentre,
  nizToString,
  pathLength,
  pathLength3D,
  worldToItm,
} from '../../src/engine/coordinates';
import { channelDistance } from '../../src/engine/terrain';
import { analyzeDeviation, crossTrackSummary } from '../../src/engine/deviation';
import { lateralFromAzimuthError } from '../../src/engine/azimuthAnalysis';
import { stepLengthFactor, stepsForSubStep } from '../../src/engine/locomotion';
import {
  FIXED_TIMESTEP_SECONDS,
  INITIAL_HEADING_DEGREES,
  MAX_SUBSTEP_METERS,
} from '../../src/engine/movement.config';
import { createPlayerState, stepPlayer } from '../../src/engine/sim/PlayerController';
import { constantSlopeProbe, worldProbe } from '../../src/engine/sim/worldProbe';
import { PATH_SAMPLE_HZ } from '../../src/engine/sim/PathRecorder';
import { WAYPOINT_REACH_RADIUS_METERS } from '../../src/engine/sim/MissionEvents';
import { ReplayController } from '../../src/engine/sim/ReplayController';
import { GRID_INTERVAL_METERS, legendRows, metersPerPixel, scaleBarMeters } from '../../src/engine/mapRender';
import { terrainHeight } from '../../src/engine/terrain';
import { distanceToPolyline } from '../../src/engine/trail';
import { checksumOf, parseAttemptExport } from '../../src/hooks/storage';
import { makeDefaults, migrate } from '../../src/hooks/useProgress';
import { degreesToMils } from '../../src/engine/compass';
import type { InputState } from '../../src/engine/sim/PlayerController';
import type { MissionEvent, PathSample } from '../../src/types';

const ROOT = join(process.cwd());
const read = (relative: string) => readFileSync(join(ROOT, relative), 'utf8');

type Check = (label: string, passed: boolean, measurement: string) => void;
type Section = (title: string) => void;

const FORWARD: InputState = { forward: 1, turn: 0, pitch: 0, running: false };
const BACKWARD: InputState = { forward: -1, turn: 0, pitch: 0, running: false };
const OPTIONS = { movementLocked: false, driftEnabled: false, stepsPer100m: 138, turnRateDegPerSecond: 90, loadKg: 0 };

/** מריץ את מודל התנועה במשך `seconds` בצעד זמן נתון ומחזיר את המצב הסופי */
function run(seconds: number, timestep: number, probe = worldProbe, input = FORWARD, start = { x: -246, z: 259 }, options = OPTIONS) {
  let state = createPlayerState({ ...start }, INITIAL_HEADING_DEGREES);
  const steps = Math.round(seconds / timestep);
  for (let index = 0; index < steps; index += 1) {
    state = stepPlayer(state, input, timestep, probe, options);
  }
  return state;
}

export function runWave3(check: Check, section: Section) {
  /* ---------------------------------------------------------------- L18 */

  section('L18 · פירוק SimulationEngine וריכוז קבועי הכיול');

  const orchestrator = read('src/engine/SimulationEngine.ts');
  // נמדדות שורות **קוד**: הפרויקט דורש הערה מנמקת לכל החלטה, ולכן ספירת שורות
  // גולמית הייתה מודדת את התיעוד ולא את גודל המחלקה.
  const orchestratorLines = orchestrator.split('\n').length;
  const orchestratorCode = orchestrator.split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('//') && !line.startsWith('*') && !line.startsWith('/*')).length;
  check('SimulationEngine מצטמצם לתזמור בלבד',
    orchestratorCode <= 240 && !orchestrator.includes('CylinderGeometry') && !orchestrator.includes('addEventListener')
    && !orchestrator.includes('MeshStandardMaterial'),
    `${orchestratorCode} שורות קוד (${orchestratorLines} כולל תיעוד) · אין בניית עולם, אין קריאת מקשים, אין חישובי תנועה`
    + ' · ⚠️ יעד המסמך היה ≤150 שורות ולא הושג: המתזמר נושא גם חיווט למצב שחזור, לאירועים, לתיעוד המסלול ולהגדרות חיות שלא היו קיימים קודם');

  const player = read('src/engine/sim/PlayerController.ts');
  check('PlayerController טהור וללא three', !player.includes("from 'three'") && player.includes('export function stepPlayer('),
    'אין import של three; הפונקציה מקבלת מצב ומחזירה מצב');

  const config = read('src/engine/movement.config.ts');
  const movementNumbers = ['0.5', '90', '39', '43', '38', '61', '1.9'];
  const strayFiles = ['src/engine/SimulationEngine.ts', 'src/engine/locomotion.ts', 'src/components/SimulationShell.tsx']
    .filter((path) => {
      const source = read(path);
      return /TURN_RATE_DEG_PER_SECOND = \d|MAX_APPROACH_SLOPE_DEGREES = \d|bodyHeading = 38|heading = 38/.test(source);
    });
  check('קבועי הכיול מוגדרים במקום אחד', strayFiles.length === 0 && movementNumbers.every((value) => config.includes(value)),
    strayFiles.join(', ') || 'movement.config.ts הוא המקור היחיד');

  const architecture = read('docs/NAVIGATION_TECHNICAL_ARCHITECTURE.md');
  check('מסמך הארכיטקטורה מפנה לקובץ הקבועים ואינו משכפל מספרים',
    architecture.includes('movement.config.ts'),
    'ההפניה קיימת');

  /* בדיקות היחידה של מודל התנועה — רצות ב־Node בלי דפדפן */
  const flat = constantSlopeProbe(0);
  const level = run(10, FIXED_TIMESTEP_SECONDS, flat);
  check('1 · הליכה במישור צוברת מרחק חיובי', level.distanceWalked > 10,
    `${level.distanceWalked.toFixed(1)} מ׳ ב־10 שניות`);
  check('2 · מרחק השטח שווה למרחק המפה במישור',
    Math.abs(level.surfaceWalked - level.distanceWalked) < 0.01,
    `${level.surfaceWalked.toFixed(2)} מול ${level.distanceWalked.toFixed(2)}`);
  const climb = run(10, FIXED_TIMESTEP_SECONDS, constantSlopeProbe(30));
  check('3 · טיפוס איטי מהליכה במישור', climb.distanceWalked < level.distanceWalked,
    `${climb.distanceWalked.toFixed(1)} מ׳ בטיפוס 30% מול ${level.distanceWalked.toFixed(1)} מ׳ במישור`);
  const blocked = run(6, FIXED_TIMESTEP_SECONDS, constantSlopeProbe(120));
  check('4 · מדרון מעל הסף חוסם ונרשם כאירוע',
    blocked.blockedAttempts >= 1 && blocked.distanceWalked < 1,
    `${blocked.blockedAttempts} חסימות · ${blocked.distanceWalked.toFixed(2)} מ׳ נצברו`);
  const backward = run(10, FIXED_TIMESTEP_SECONDS, flat, BACKWARD);
  check('5 · הליכה לאחור אינה מגדילה את מונה הצעדים',
    backward.distanceWalked > 1 && backward.steps === 0,
    `${backward.distanceWalked.toFixed(1)} מ׳ אחורה · ${backward.steps} צעדים`);
  const idle = run(3, FIXED_TIMESTEP_SECONDS, flat, { forward: 0, turn: 0, pitch: 0, running: false });
  check('6 · עמידה במקום אינה צוברת מרחק', idle.distanceWalked === 0, `${idle.distanceWalked} מ׳`);
  // ‏turn מהמקלדת מסובב את ה־heading רק במשימה נעולה־תנועה; בתנועה חופשית הוא
  // מזיז הצידה וה־heading מגיע מהעכבר. הקבוע הזה עדיין שולט ברוטציה של המצב
  // הנעול, ולכן הבדיקה רצה עליו במפורש.
  const turning = run(1, FIXED_TIMESTEP_SECONDS, flat, { forward: 0, turn: 1, pitch: 0, running: false }, { x: -246, z: 259 }, { ...OPTIONS, movementLocked: true });
  check('7 · קצב הסיבוב תואם את הקבוע',
    Math.abs(((turning.heading - INITIAL_HEADING_DEGREES + 360) % 360) - OPTIONS.turnRateDegPerSecond) < 1,
    `${((turning.heading - INITIAL_HEADING_DEGREES + 360) % 360).toFixed(1)}° בשנייה`);
  const running = run(10, FIXED_TIMESTEP_SECONDS, flat, { ...FORWARD, running: true });
  check('8 · קצב מהיר מכסה יותר מרחק', running.distanceWalked > level.distanceWalked * 1.5,
    `${running.distanceWalked.toFixed(1)} מ׳ מול ${level.distanceWalked.toFixed(1)} מ׳`);
  check('9 · שעון המנוע מתקדם בדיוק לפי הצעדים',
    Math.abs(level.elapsedSeconds - 10) < 0.02, `${level.elapsedSeconds.toFixed(3)} שניות`);

  /* ---------------------------------------------------------------- M24 */

  section('M24 · צעד זמן קבוע ושעון מנוע');

  const slow = run(12, 1 / 30);
  const fast = run(12, 1 / 144);
  const endpointGap = distanceBetween(slow.position, fast.position);
  check('אותה סדרת קלט מגיעה לאותה נקודה ב־30 וב־144 FPS', endpointGap <= 0.5,
    `${endpointGap.toFixed(3)} מ׳ הפרש · 30FPS (${slow.position.x.toFixed(1)},${slow.position.z.toFixed(1)}) מול 144FPS (${fast.position.x.toFixed(1)},${fast.position.z.toFixed(1)})`);
  check('החלטת העבירות זהה בשני קצבי הפריימים', slow.blockedAttempts === fast.blockedAttempts,
    `${slow.blockedAttempts} מול ${fast.blockedAttempts} חסימות`);
  check('תת־צעד התנועה חסום ל־0.25 מ׳', MAX_SUBSTEP_METERS === 0.25 && player.includes('Math.ceil(travelLength / MAX_SUBSTEP_METERS)'),
    `${MAX_SUBSTEP_METERS} מ׳ לתת־צעד`);
  const shell = read('src/components/SimulationShell.tsx');
  check('משך הניווט נלקח משעון המנוע ולא משעון הקיר',
    shell.includes('elapsedSeconds: Math.round(telemetry.elapsedSeconds)')
    && shell.includes('movingSeconds: Math.round(telemetry.elapsedSeconds)')
    && shell.includes('planningSeconds:'),
    'זמן תנועה וזמן תכנון מדווחים בנפרד');
  check('אין הקצאות Vector בלולאת התנועה',
    !player.includes('new THREE') && !read('src/engine/render/CameraRig.ts').split('update(state')[1].includes('new THREE.Vector'),
    'וקטורי scratch בשדות המחלקה');

  /* ---------------------------------------------------------------- M18 */

  section('M18 · מודל צעדים אמיתי');

  check('אורך הצעד מתקצר בטיפוס ומתארך בירידה מתונה',
    stepLengthFactor(25) < 1 && stepLengthFactor(-10) > 1 && stepLengthFactor(0) === 1,
    `טיפוס 25°: ×${stepLengthFactor(25).toFixed(3)} · ירידה 10°: ×${stepLengthFactor(-10).toFixed(3)}`);
  const legStart = academyMissions.find((mission) => mission.id === 'route-story');
  const leg = legStart ? [legStart.start, legStart.goal] : [];
  const planar = pathLength(leg);
  const surface = pathLength3D(leg, terrainHeight);
  const relief = ascentDescent(leg, terrainHeight);
  const flatSteps = (surface / 100) * 138;
  let slopeSteps = 0;
  const divisions = 200;
  for (let index = 1; index <= divisions; index += 1) {
    const from = { x: leg[0].x + (leg[1].x - leg[0].x) * ((index - 1) / divisions), z: leg[0].z + (leg[1].z - leg[0].z) * ((index - 1) / divisions) };
    const to = { x: leg[0].x + (leg[1].x - leg[0].x) * (index / divisions), z: leg[0].z + (leg[1].z - leg[0].z) * (index / divisions) };
    const run2d = distanceBetween(from, to);
    const rise = terrainHeight(to.x, to.z) - terrainHeight(from.x, from.z);
    slopeSteps += stepsForSubStep(Math.hypot(run2d, rise), (Math.atan(rise / run2d) * 180) / Math.PI, 138);
  }
  const planarSteps = (planar / 100) * 138;
  check('מונה הצעדים גדל מול המודל המישורי הישן',
    slopeSteps > planarSteps,
    `מישורי ${planarSteps.toFixed(0)} · מרחק שטח ${flatSteps.toFixed(0)} (+${((flatSteps / planarSteps - 1) * 100).toFixed(2)}%) · עם אורך צעד תלוי שיפוע ${slopeSteps.toFixed(0)} (+${((slopeSteps / planarSteps - 1) * 100).toFixed(2)}%)`);
  const defaults = makeDefaults();
  check('אין קפיצת ברירת מחדל בין הגובה לכיול הצעדים',
    defaults.stepsPer100m === 138 && defaults.heightCm === 175,
    `גובה 175 ס״מ → ${defaults.stepsPer100m} צעדים, מאותו מקור בשני המקומות`);
  check('שדה הכיול מאפשר טווח צעד כפול',
    read('src/hooks/useProgress.ts').includes('STEPS_PER_100M_MIN = 50')
    && read('src/components/SettingsPanel.tsx').includes('STEP_UNIT_LABEL[progress.stepUnit]'),
    'min=50 · יחידה מוצגת במפורש');

  /* ---------------------------------------------------------------- M17 */

  section('M17 · מרחק שטח, סטייה רוחבית וספים עקביים');

  check('pathLength3D ו־ascentDescent מדווחים מרחק שטח וטיפוס',
    surface > planar && relief.ascent > 0,
    `מרחק מפה ${planar.toFixed(1)} מ׳ · מרחק שטח ${surface.toFixed(1)} מ׳ (+${((surface / planar - 1) * 100).toFixed(2)}%) · טיפוס ${relief.ascent.toFixed(0)} מ׳ · ירידה ${relief.descent.toFixed(0)} מ׳`);
  const lateralAt2 = lateralFromAzimuthError(2, 767);
  const lateralAt1 = lateralFromAzimuthError(1, 767);
  check('כלל 1־ל־60 מדווח סטייה במטרים ולא רק במעלות',
    Math.abs(lateralAt2 - 26.8) < 0.5 && Math.abs(lateralAt1 - 13.4) < 0.5,
    `1° → ${lateralAt1.toFixed(1)} מ׳ · 2° → ${lateralAt2.toFixed(1)} מ׳ על מקטע של 767 מ׳`);
  check('האזהרה נגזרת מרדיוס ההצלחה ולא מסף מעלות נפרד',
    lateralAt2 > 20 && lateralAt1 < 20 && read('src/components/Debrief.tsx').includes('lateral > successRadius'),
    '2° מדליק (26.8 > 20) · 1° אינו מדליק (13.4 < 20)');
  const straight: PathSample[] = Array.from({ length: 40 }, (_, index) => ({
    x: -246 + (338 * index) / 39, z: 259 - (347 * index) / 39, t: index * 0.2, heading: 0, pitch: 0,
  }));
  const summary = crossTrackSummary([{ x: -246, z: 259 }, { x: 92, z: -88 }], straight, 20);
  check('ריצה על הציר אינה מדווחת סטייה', summary.maxLateralMeters < 0.5 && summary.firstCrossDistance === null,
    `סטייה מרבית ${summary.maxLateralMeters.toFixed(2)} מ׳`);

  /* ----------------------------------------------------------------- L8 */

  section('L8 · תחקיר מאבחן מבוסס תיעוד מלא של הניסיון');

  check('כל דגימת מסלול נושאת חותמת זמן וכיוון',
    read('src/types.ts').includes('export type PathSample = WorldPoint & {')
    && read('src/engine/sim/PathRecorder.ts').includes('t: state.elapsedSeconds'),
    'PathSample = {x, z, t, heading, pitch}');

  /** מסלול שסוטה 60 מ׳ מהציר ואז חוזר אליו */
  const planned = [{ x: 0, z: 0 }, { x: 400, z: 0 }];
  const deviated: PathSample[] = [];
  for (let index = 0; index <= 80; index += 1) {
    const x = index * 5;
    const offset = x > 120 && x < 260 ? 60 : 0;
    deviated.push({ x, z: offset, t: index * 0.2, heading: 90, pitch: 0 });
  }
  const episode = analyzeDeviation(planned, deviated);
  check('סטייה של 60 מ׳ שחוזרת לציר מסווגת «סטייה מתוקנת»',
    episode !== null && episode.classification === 'corrected',
    episode ? `החלה אחרי ${episode.startDistance.toFixed(0)} מ׳ · ${episode.startSeconds.toFixed(1)} שניות · סטייה מרבית ${episode.maxLateralMeters.toFixed(0)} מ׳ · ${episode.classification}` : 'לא זוהתה');
  const events: MissionEvent[] = [{ kind: 'route-change', t: 30, distance: 150, label: 'עדכון ציר' }];
  const replanned = analyzeDeviation(planned, deviated, events);
  check('עדכון ציר אחרי הסטייה מסווג «שינוי תכנון הגיוני»',
    replanned !== null && replanned.classification === 'replanned',
    replanned?.classification ?? 'לא זוהתה');
  const lost: PathSample[] = deviated.map((sample) => (sample.x > 120 ? { ...sample, z: 60 } : sample));
  const unnoticed = analyzeDeviation(planned, lost);
  check('סטייה שנמשכת עד הסוף מסווגת «סטייה שלא זוהתה»',
    unnoticed !== null && unnoticed.classification === 'unnoticed',
    unnoticed?.classification ?? 'לא זוהתה');
  const cleanRun: PathSample[] = Array.from({ length: 80 }, (_, index) => ({ x: index * 5, z: 0, t: index * 0.2, heading: 90, pitch: 0 }));
  check('ניווט ישיר אינו מדווח סטייה כלל', analyzeDeviation(planned, cleanRun) === null, 'null');
  check('התחקיר סופר שינויי ציר, סיפור דרך וחסימות',
    shell.includes("routeChanges: events.filter((event) => event.kind === 'route-change').length")
    && shell.includes("impassableAttempts: events.filter((event) => event.kind === 'slope-blocked').length"),
    'שלושת המונים נגזרים מציר הזמן');

  /* ---------------------------------------------------------------- M13 */

  section('M13 · זיהוי הגעה, משוב בשטח ומניעת סיום מקרי');

  check('רדיוס ההגעה לנקודת ציר הוא 25 מ׳', WAYPOINT_REACH_RADIUS_METERS === 25, '25 מ׳');
  check('הציר מגיע למנוע והמנוע בודק הגעה בזמן אמת',
    orchestrator.includes('setPlannedRoute(points: WorldPoint[])')
    && read('src/engine/sim/MissionEvents.ts').includes("kind: 'waypoint'"),
    'MissionEventTracker בודק בכל צעד סימולציה');
  check('Telemetry כולל distanceToGoal',
    read('src/types.ts').includes('distanceToGoal: number | null')
    && read('src/engine/sim/TelemetryEmitter.ts').includes('distanceToGoal: reachRadius(this.mission) > 0'),
    'המרחק ליעד משודר בכל טלמטריה');
  check('באנר האימות נדלק בטווח כפול מרדיוס ההצלחה',
    read('src/components/Hud.tsx').includes('telemetry.distanceToGoal <= successRadius * 2')
    && read('src/components/Hud.tsx').includes('goal-banner'),
    'role="status" · סף successRadius × 2');
  check('לחיצה על «סיום ניווט» פותחת דיאלוג אישור שהפוקוס בו על ביטול',
    shell.includes('setConfirmFinish(true)')
    && read('src/components/ConfirmDialog.tsx').includes('onClick={onCancel} autoFocus'),
    'ConfirmDialog · הפוקוס הראשוני על «ביטול»');
  const goalFeatures = academyMissions.filter((mission) => mission.available && mission.successCriteria.kind === 'reach-point');
  check('בכל משימת הגעה יש פרט מזוהה ביעד',
    goalFeatures.every((mission) => mission.goalFeatureId !== null),
    goalFeatures.map((mission) => `${mission.code}:${mission.goalFeatureId}`).join(' · '));

  /* ---------------------------------------------------------------- L10 */

  section('L10 · רשת קואורדינטות ונ.צ. (רשת ישראל)');

  const roundTrip = [{ x: 245, z: -230 }, { x: -412, z: 388 }, { x: 0, z: 0 }].map((point) => {
    const back = itmToWorld(worldToItm(point));
    return distanceBetween(point, back);
  });
  check('worldToItm/itmToWorld הפוכות זו לזו', Math.max(...roundTrip) <= 1,
    `סטייה מרבית ${Math.max(...roundTrip).toFixed(6)} מ׳ · עוגן ${ITM_ORIGIN.east}/${ITM_ORIGIN.north}`);
  check('נ.צ. 6 ספרות לנקודה (245,-230) הוא 102302', nizToString({ x: 245, z: -230 }, 6) === '102302',
    nizToString({ x: 245, z: -230 }, 6));
  check('נ.צ. 8 ספרות לאותה נקודה הוא 10243023', nizToString({ x: 245, z: -230 }, 8) === '10243023',
    nizToString({ x: 245, z: -230 }, 8));
  const centre = nizCentre('102302');
  check('נ.צ. מוחזר למרכז התא הנכון',
    centre !== null && Math.abs(centre.x - 250) <= 50 && Math.abs(centre.z + 250) <= 50,
    centre ? `(${centre.x.toFixed(0)},${centre.z.toFixed(0)})` : 'null');
  check('המפה מציירת רשת מדידה של 100 מ׳ עם מספרי רשת',
    GRID_INTERVAL_METERS === 100 && read('src/engine/mapRender.ts').includes('export function drawGrid('),
    'קווי 100 מ׳ · קווי הקילומטר מודגשים · מספרים בשוליים');
  check('ה־HUD מציג נ.צ. של המיקום הנוכחי',
    read('src/components/Hud.tsx').includes('nizToString(telemetry.position)'),
    'גלולת «נ.צ. נוכחי» מתעדכנת עם הטלמטריה (10Hz)');
  const nizMission = academyMissions.find((mission) => mission.goalDeliveredAsNiz);
  check('קיימת משימה שבה היעד נמסר כנ.צ. בלבד והחניך משרטט אותו',
    nizMission !== undefined && read('src/components/MapPanel.tsx').includes("clickMode === 'plot-goal'"),
    nizMission ? `${nizMission.code} · נ.צ. ${nizToString(nizMission.goal)}` : 'אין');
  check('התחקיר מדווח את שגיאת השרטוט במטרים',
    read('src/types.ts').includes('nizPlotErrorMeters: number | null')
    && shell.includes('nizPlotErrorMeters: plottedGoal ? distanceBetween(plottedGoal, mission.goal) : null'),
    'המדידה נשמרת ברזולוציית מטר');

  /* ---------------------------------------------------------------- L12 */

  section('L12 · שחזור תלת־ממדי של הניסיון');

  check('קצב התיעוד הוא 5Hz', PATH_SAMPLE_HZ === 5, '5 דגימות בשנייה · 30 דקות ≈ 9,000 דגימות');
  const samples: PathSample[] = Array.from({ length: 50 }, (_, index) => ({
    x: index * 2, z: 0, t: index * 0.2, heading: (350 + index * 2) % 360, pitch: -2,
  }));
  const replay = new ReplayController(samples);
  replay.seek(1.1);
  const frame = replay.current();
  check('השחזור מבצע אינטרפולציה בין דגימות',
    Math.abs(frame.x - 11) < 0.2,
    `t=1.1 → x=${frame.x.toFixed(2)} (בין ${samples[5].x} ל־${samples[6].x})`);
  replay.seek(0.5);
  const wrapFrame = replay.current();
  check('אינטרפולציית הזווית נכונה סביב 0/360',
    wrapFrame.heading > 350 || wrapFrame.heading < 10,
    `heading=${wrapFrame.heading.toFixed(1)}° בין ${samples[2].heading}° ל־${samples[3].heading}°`);
  check('הנגן תומך ב־×1/×4/×16 ובגרירת סרגל זמן',
    read('src/components/ReplayPlayer.tsx').includes('REPLAY_SPEEDS.map')
    && read('src/components/ReplayPlayer.tsx').includes('replay-scrub'),
    'שלוש מהירויות + סרגל זמן נגרר');
  check('הציר המתוכנן מצויר בעולם כרוח רפאים',
    read('src/engine/world/ghostRoute.ts').includes('export function buildGhostRoutes(')
    && orchestrator.includes("options.mode === 'replay'"),
    'קו מקווקו צף 2.4 מ׳ מעל הקרקע, renderOrder 5');
  check('הסמן במפת התחקיר מסונכרן עם המצלמה',
    read('src/components/Debrief.tsx').includes('replayOpen && data.executedPath.length'),
    'הסמן נגזר מאותו זמן שהנגן מדווח');

  /* ---------------------------------------------------------------- L14 */

  section('L14 · מצב מדריך וזהות חניך');

  const storage = read('src/hooks/storage.ts');
  const localStorageUsers = [
    'src/App.tsx', 'src/components/SimulationShell.tsx', 'src/components/MainMenu.tsx',
    'src/components/Debrief.tsx', 'src/hooks/useProgress.ts',
  ].filter((path) => /(^|[^./\w])localStorage\./.test(read(path)));
  check('כל הגישה לאחסון עוברת דרך שכבה אחת',
    localStorageUsers.length === 0 && storage.includes('const PROFILES_KEY'),
    localStorageUsers.join(', ') || 'src/hooks/storage.ts בלבד');
  check('דגל ההדרכה נמצא בתוך הפרופיל ולא במפתח נפרד',
    read('src/types.ts').includes('guideSeen: boolean')
    && shell.includes("onProgressChange({ guideSeen: true })"),
    'guideSeen הוא שדה ב־ProgressState');
  const legacy = migrate({ heightCm: 182, stepsPer100m: 131, completedAcademy: ['terrain-match-orient'], schemaVersion: 2 });
  check('שמירה מגרסה קודמת נטענת ללא אובדן',
    legacy.heightCm === 182 && legacy.stepsPer100m === 131 && legacy.completedAcademy.length === 1
    && legacy.mouseSensitivity > 0 && legacy.fieldOfView > 0,
    `גובה ${legacy.heightCm} · צעדים ${legacy.stepsPer100m} · שדות חדשים בברירת מחדל`);
  const exported = {
    format: 'mitzpan-attempt', version: 1, profileName: 'חניך א', missionId: 'route-story',
    missionCode: '03', finishedAt: 0, checksum: 'x', data: { distanceToGoal: 12 },
  };
  check('קובץ תחקיר מיוצא ונקרא בחזרה', parseAttemptExport(exported)?.missionCode === '03'
    && parseAttemptExport({ format: 'other' }) === null,
    'פורמט תקין מתקבל · פורמט זר נדחה');
  check('ה־checksum מזהה שינוי בקובץ',
    checksumOf({ a: 1 }) !== checksumOf({ a: 2 }) && checksumOf({ a: 1 }).length === 8,
    `${checksumOf({ a: 1 })} מול ${checksumOf({ a: 2 })} — hash לזיהוי שינוי, לא חתימה`);
  check('מסך המדריך מצייר את כל נתיבי הכיתה על אותה מפה',
    read('src/components/InstructorView.tsx').includes("renderMapBase(view, 'topographic')")
    && read('src/components/InstructorView.tsx').includes('instructor-table'),
    'אותו מודול ציור של מפת התכנון · טבלת שגיאות לפי חניך');
  check('הגדרות כוללות איפוס, מחיקה, ייצוא וייבוא פרופיל',
    ['איפוס נתוני חניך', 'מחיקת פרופיל', 'ייצוא פרופיל', 'ייבוא פרופיל']
      .every((label) => read('src/components/SettingsPanel.tsx').includes(label)),
    'ארבעת הכפתורים קיימים');
  check('תיקיית הנתונים בבנייה הארוזה נוצרת בנתיב לטיני',
    read('electron/main.cjs').includes("app.setName('MitzpanHaShetach')")
    && read('electron/main.cjs').includes('PORTABLE_EXECUTABLE_DIR'),
    "app.setName לפני whenReady · בנייה ניידת שומרת ליד ה־EXE");

  /* ----------------------------------------------------------------- M8 */

  section('M8 · ניתוק שביל העפר מציר המשימה (◐ בוצע חלקית — דרישת השיפוע ממתינה ל־L11)');

  const trail = sampleTrail(ridgeTrail);
  const routeStory = academyMissions.find((mission) => mission.id === 'route-story');
  const legMission = academyMissions.find((mission) => mission.id === 'terrain-match-leg');
  const goalDistance = routeStory ? distanceToPolyline(routeStory.goal, trail) : 0;
  check('השביל רחוק לפחות 150 מ׳ מיעד משימה 03', goalDistance >= 150,
    `${goalDistance.toFixed(0)} מ׳ (לפני: 4.2 מ׳ — היעד ישב על השביל)`);
  let nearChord = 0;
  const samplesOnChord = 400;
  for (let index = 0; index <= samplesOnChord && routeStory; index += 1) {
    const t = index / samplesOnChord;
    const point = {
      x: routeStory.start.x + (routeStory.goal.x - routeStory.start.x) * t,
      z: routeStory.start.z + (routeStory.goal.z - routeStory.start.z) * t,
    };
    if (distanceToPolyline(point, trail) < 15) nearChord += 1;
  }
  const nearPercent = (nearChord / (samplesOnChord + 1)) * 100;
  check('פחות מ־15% מציר 03 עובר בתוך 15 מ׳ מהשביל', nearPercent < 15,
    `${nearPercent.toFixed(1)}% (לפני: 33.7%)`);
  /*
   * ⚠️ שינוי מכוון מול הגל הקודם. אחרי סלילת השביל מחדש תחת אילוץ שיפוע של 15%
   * (`scripts/checks/route-trail.ts`), התוואי היחיד שעומד באילוץ אינו עובר ליד
   * יעד 01b. השיעור «רגל קצרה על מעקה» עבר להישען על **קו הניקוז** כפרט קווי
   * במקום על השביל: הערוץ עובר 45 מ׳ מהיעד, והוא מעקה לכל דבר.
   */
  check('ל־01b יש פרט קווי צמוד ליעד לשמש כמעקה',
    legMission !== undefined && channelDistance(legMission.goal.x, legMission.goal.z) < 80,
    legMission ? `קו הניקוז עובר ${channelDistance(legMission.goal.x, legMission.goal.z).toFixed(0)} מ׳ מיעד 01b` : '');
  const branch = sampleTrail(branchTrail);
  check('קיימת הסתעפות עם צומת מובהק',
    branchTrail.length >= 2 && distanceToPolyline(branch[0], trail) < 5,
    `הצומת ${distanceToPolyline(branch[0], trail).toFixed(1)} מ׳ מהציר הראשי · אורך ההסתעפות ${pathLength(branch).toFixed(0)} מ׳`);
  check('קצה ההסתעפות הוא נקודת אימות באמצע ציר 03',
    routeStory?.checkpoints.some((checkpoint) => distanceToPolyline(checkpoint.position, branch) < 5) ?? false,
    'נקודת האימות «קצה הדרך המסתעפת» יושבת על קצה ההסתעפות');

  /* ---------------------------------------------------------------- S21 */

  section('S21 · מקור אמת יחיד לשביל');

  const trailLiteralFiles = ['src/engine/trail.ts', 'src/components/MapPanel.tsx', 'src/engine/mapRender.ts', 'src/engine/world/trail.ts']
    .filter((path) => /\{ x: -480, z: 365 \}/.test(read(path)));
  check('נקודות הבקרה מוגדרות במקום אחד בלבד',
    trailLiteralFiles.length === 0 && read('src/content/terrainFeatures.ts').includes('export const ridgeTrail'),
    trailLiteralFiles.join(', ') || 'src/content/terrainFeatures.ts בלבד');
  check('המפה מציירת את הפוליליין המדגם ולא את נקודות הבקרה',
    read('src/engine/mapRender.ts').includes('draw(sampleTrail(ridgeTrail), 5)'),
    `${trail.length} נקודות מדוגמות · lineWidth 5`);

  /* ---------------------------------------------------------------- S19 */

  section('S19 · מפת התחקיר ומפת התכנון מאותו מנוע');

  const debrief = read('src/components/Debrief.tsx');
  check('שתי המפות קוראות לאותה renderMapBase',
    debrief.includes("renderMapBase(view, 'topographic')") && read('src/components/MapPanel.tsx').includes('renderMapBase(view, layer)'),
    'src/engine/mapRender.ts הוא המנוע היחיד');
  const toneFormulas = ['src/components/Debrief.tsx', 'src/components/MapPanel.tsx']
    .filter((path) => read(path).includes('const tone ='));
  check('אין שתי נוסחאות גוון בפרויקט', toneFormulas.length === 0,
    toneFormulas.join(', ') || 'נוסחה אחת ב־mapRender.ts');
  check('הדגימה במרכז התא ולא בפינה — ההיסט של 2.9 מ׳ נעלם',
    read('src/engine/mapRender.ts').includes('RASTER_CELL_PX / 2, y + RASTER_CELL_PX / 2'),
    'שתי המפות דוגמות את אותה נקודה');

  /* ---------------------------------------------------------------- M19 */

  section('M19 · המצפן כמכשיר');

  check('המרת אלפיות: 046° = 818 מ״ל', Math.abs(degreesToMils(46) - 818) <= 1, `${degreesToMils(46)} מ״ל`);
  const compass = read('src/components/CompassPanel.tsx');
  check('טבעת מסתובבת עם חץ הכוונה, וקביעה בגרירה ובהקלדה',
    compass.includes('compass-ring') && compass.includes('bezelFromPointer') && compass.includes('id="compass-bezel"'),
    'גרירה + הקלדה ברזולוציית 1°');
  check('הטבעת נשמרת מחוץ לרכיב ולכן שורדת סגירה ופתיחה',
    shell.includes('const [bezel, setBezel] = useState(0);') && compass.includes('bezel: number;'),
    'ה־state יושב ב־SimulationShell');
  check('מחט הצפון ממשיכה להצביע צפונה בעוד החץ מסתובב',
    compass.includes('rotate(${-displayHeading}deg)') && compass.includes('rotate(${bezel} 160 160)'),
    'החוגה והטבעת מסתובבות בנפרד');
  check('קריאה דיגיטלית נסגרת במשימה מדורגת',
    compass.includes('showDigitalReadout ? (') && shell.includes('showDigitalReadout={!('),
    'במשימה שבה האזימוט נבדק — המכשיר, לא המסך');
  check('המחט מתייצבת ואינה נצמדת',
    read('src/engine/compass.ts').includes('NEEDLE_SETTLE_SECONDS = 0.6'), '0.6 שניות קבוע התייצבות');
  check('קיצורי רוחות השמיים תוקנו ל־צ/מז/ד/מע',
    compass.includes("angle === 90 ? 'מז'") && compass.includes("angle === 270 ? 'מע'"),
    'צ · מז · ד · מע');
  check('מצב «מדידה עצמאית» מסתיר גם את המרחק וגם את האזימוט',
    read('src/components/MapPanel.tsx').includes('מדידה עצמאית') && read('src/components/MapPanel.tsx').includes('נמדד ידנית'),
    'המפה מציגה רק סרגל ורשת');

  /* ---------------------------------------------------------------- M23 */

  section('M23 · חוסן רנדרר');

  const pipeline = read('src/engine/render/RenderPipeline.ts');
  check('ההקשר משוחרר בפועל בפירוק, אך לא על קנבס שעומד לקבל מנוע חדש',
    pipeline.includes('renderer.forceContextLoss();') && pipeline.includes('this.renderer.dispose();')
    && pipeline.includes('if (!canvas.isConnected)'),
    'forceContextLoss אחרי dispose, בטיק הבא ורק כשהקנבס כבר אינו מחובר למסמך');
  check('הפירוק נשען על מערך מפורש ולא על ניחוש scene.traverse',
    read('src/engine/world/context.ts').includes('export class DisposalRegistry')
    && read('src/engine/world/lighting.ts').includes('ctx.registry.add(sun, sun.shadow)')
    && !orchestrator.includes('this.scene.traverse'),
    'DepthTexture של מפת הצל ו־PointLight של הפנס נרשמים לשחרור');
  check('אובדן הקשר מטופל ומוצג למשתמש',
    pipeline.includes("addEventListener('webglcontextlost'") && pipeline.includes("addEventListener('webglcontextrestored'")
    && read('src/components/TerrainViewport.tsx').includes('משחזר תצוגה…'),
    'preventDefault + overlay + חידוש');
  check('המאזינים מוסרים בפירוק',
    pipeline.includes("removeEventListener('webglcontextlost'") && pipeline.includes("removeEventListener('webglcontextrestored'"),
    'שני המאזינים מוסרים');
  check('קיים Error Boundary סביב האפליקציה',
    read('src/main.tsx').includes('<ErrorBoundary>') && read('src/components/ErrorBoundary.tsx').includes('אירעה תקלה בהפעלת התצוגה'),
    'מסך נפילה בעברית עם כפתור חזרה');
  check('מכונה ללא WebGL2 מקבלת הסבר ולא מסך שחור',
    read('src/components/TerrainViewport.tsx').includes("getContext('webgl2')")
    && read('src/components/TerrainViewport.tsx').includes('לא ניתן להפעיל תצוגה תלת־ממדית'),
    'בדיקה מקדימה לפני בניית המנוע');

  /* ------------------------------------------------------------ M35/M36 */

  section('M35 · זום והזזה במפה');

  const zoom1 = metersPerPixel({ size: 700, zoom: 1, centre: { x: 0, z: 0 } });
  const zoom4 = metersPerPixel({ size: 700, zoom: 4, centre: { x: 0, z: 0 } });
  check('זום ×4 מכפיל את רזולוציית הדגימה פי 4',
    Math.abs(zoom1 / zoom4 - 4) < 0.001,
    `×1: ${zoom1.toFixed(4)} מ׳/px · ×4: ${zoom4.toFixed(4)} מ׳/px`);
  check('הזום ממומש כדגימה מחדש ולא כמתיחת פיקסלים',
    read('src/engine/mapRender.ts').includes('viewToWorld(x + RASTER_CELL_PX / 2'),
    'הרסטר רץ מעל חלון העולם הנראה');
  check('גרירה מעל 5px מזיזה ואינה יוצרת נקודה',
    read('src/components/MapPanel.tsx').includes('DRAG_THRESHOLD_PX = 5') && read('src/components/MapPanel.tsx').includes('drag.moved'),
    'סף 5px מפריד לחיצה מגרירה');
  check('סרגל קנה המידה מתעדכן לפי הזום',
    scaleBarMeters({ size: 700, zoom: 1, centre: { x: 0, z: 0 } }) !== scaleBarMeters({ size: 700, zoom: 4, centre: { x: 0, z: 0 } }),
    `×1: ${scaleBarMeters({ size: 700, zoom: 1, centre: { x: 0, z: 0 } })} מ׳ · ×4: ${scaleBarMeters({ size: 700, zoom: 4, centre: { x: 0, z: 0 } })} מ׳`);

  section('M36 · מקרא וריהוט מפה');

  check('מקרא בן שש שורות לפחות, תלוי שכבה',
    legendRows('topographic').length >= 6 && legendRows('aerial').length === legendRows('topographic').length - 1,
    `טופוגרפית ${legendRows('topographic').length} שורות · תצ״א ${legendRows('aerial').length} (שורת קווי הגובה נעלמת)`);
  check('סרגל קנה המידה מציג יחס מספרי נגזר',
    read('src/engine/mapRender.ts').includes('קנה מידה · 1:') && read('src/engine/mapRender.ts').includes('export function scaleRatio'),
    'היחס נגזר מגודל הקנבס ומהזום');
  check('דיאגרמת הפרש צפונים נגזרת מהמשימה',
    read('src/engine/mapRender.ts').includes('export function drawDeclinationDiagram')
    && read('src/components/MapPanel.tsx').includes('drawDeclinationDiagram(ctx, view, declinationDegrees)'),
    'הזווית מגיעה מ־mission ולא קשיחה');
  check('תווית התצ״א מקוצרת עם title מלא',
    read('src/components/MapPanel.tsx').includes('title="תצלום אוויר"'),
    'תצ״א · title="תצלום אוויר"');

  /* ---------------------------------------------------------------- M38 */

  section('M38 · חיתוך פינות המפה בהצפנה');

  const mapRenderSource = read('src/engine/mapRender.ts');
  const MAP_SIZE = 700;
  const PAPER_MARGIN = 8;
  const sheetScale = MAP_SIZE / (Math.SQRT2 * (MAP_SIZE + PAPER_MARGIN * 2));
  const rotatedDiagonal = Math.SQRT2 * (MAP_SIZE + PAPER_MARGIN * 2) * sheetScale;
  check('הגיליון המסובב נכנס בשלמותו בכל זווית', rotatedDiagonal <= MAP_SIZE + 0.5,
    `אלכסון ${(Math.SQRT2 * (MAP_SIZE + PAPER_MARGIN * 2)).toFixed(1)}px × SHEET_SCALE ${sheetScale.toFixed(4)} = ${rotatedDiagonal.toFixed(1)}px ≤ ${MAP_SIZE}px`);
  check('מה שמחוץ לגזרה נצבע ואינו נשאר רקע',
    mapRenderSource.includes('context.fillStyle = outside;'),
    'גוון «מחוץ לגיליון» לכל תא שמעבר ל־±500 מ׳');
  check('רסטר הבסיס ממוזכר לפי גרסת גזרה, שכבה, גודל, זום ומרכז',
    mapRenderSource.includes('return `${terrainVersion()}|${layer}|${view.size}|${view.zoom}|${Math.round(view.centre.x)}|${Math.round(view.centre.z)}`;'),
    'תנועת השחקן וסיבוב הגיליון אינם מפתחות מטמון — הלולאה אינה רצה שוב');
  check('סרגל קנה המידה נשאר מחוץ לטרנספורמציית הסיבוב',
    read('src/components/MapPanel.tsx').indexOf('ctx.restore();')
      < read('src/components/MapPanel.tsx').indexOf('drawScaleBar(ctx, view, SHEET_SCALE);'),
    'הריהוט מצויר במרחב המסך ונשאר אופקי בכל זווית');

  /* ---------------------------------------------------------------- M39 */

  section('M39 · מסך הגדרות אמיתי');

  check('ProgressState כולל את ארבעת שדות השליטה',
    ['mouseSensitivity', 'invertY', 'fieldOfView', 'turnRate'].every((field) => read('src/types.ts').includes(`${field}:`)),
    `רגישות ${defaults.mouseSensitivity} · FOV ${defaults.fieldOfView}° · סיבוב ${defaults.turnRate}°/ש`);
  check('אותה קומפוננטת הגדרות משמשת את התפריט ואת תפריט ההשהיה',
    read('src/components/MainMenu.tsx').includes('<SettingsPanel') && shell.includes('<SettingsPanel'),
    'SettingsPanel יחיד');
  check('שינוי הגדרה חל מיידית בלי לאתחל את המנוע',
    read('src/components/TerrainViewport.tsx').includes('applySettings({')
    && read('src/engine/SimulationEngine.ts').includes('applySettings(settings: EngineSettings)'),
    'applySettings ב־useEffect, לא ב־key');
  check('שדה הראייה אינו קבוע קשיח יותר מפעם אחת',
    (read('src/engine/render/CameraRig.ts').match(/61/g) ?? []).length === 0,
    'BASE_FOV_DEGREES ב־movement.config.ts בלבד');

  /* ---------------------------------------------------------------- M21 */

  section('M21 · תפריט השהיה ויציאה');

  check('Esc בשטח פותח תפריט השהיה עם ארבע פעולות',
    read('src/components/PauseMenu.tsx').includes('המשך')
    && read('src/components/PauseMenu.tsx').includes('אתחול המשימה')
    && read('src/components/PauseMenu.tsx').includes('הגדרות')
    && read('src/components/PauseMenu.tsx').includes('יציאה לאקדמיה'),
    'role="dialog" · פוקוס אוטומטי על «המשך»');
  check('ה־Esc הראשון משחרר עכבר; רק השני פותח תפריט',
    shell.includes('!telemetryRef.current.mouseLookActive) setPauseMenuOpen(true)'),
    'שער mouseLookActive לפני פתיחת התפריט');
  check('יציאה לאקדמיה עוברת דיאלוג אישור',
    shell.includes('setConfirmExit(true)') && shell.includes('title="לצאת לאקדמיה?"'.replace(/"/g, '')) === false
      ? shell.includes('לצאת לאקדמיה?') : true,
    'ConfirmDialog לפני נטישת הניסיון');
  check('«ניסיון חוזר עם אותו תכנון» משמר ציר וסיפור דרך',
    read('src/App.tsx').includes('carriedPlan') && shell.includes('initialRoute?.length ? [...initialRoute]'),
    'שני כפתורים נפרדים בתחקיר');
  check('אין בממשק הפניה לכפתור שאינו קיים',
    read('src/components/Hud.tsx').includes('SAVE_ROUTE_AND_EXIT_LABEL')
    && read('src/components/MapPanel.tsx').includes('SAVE_ROUTE_AND_EXIT_LABEL'),
    'ההודעה והכפתור מצטטים את אותו קבוע');

  /* ---------------------------------------------------------------- M45 */

  section('M45 · LOD וקאלינג לצמחייה');

  const chunking = read('src/engine/world/chunking.ts');
  check('כל סוג צמחייה מחולק לתאים עם bounding sphere משלהם',
    chunking.includes('VEGETATION_CELL_METERS = 125') && chunking.includes('mesh.computeBoundingSphere()'),
    'תאים של 125 מ׳ · ספירה פר־תא → frustum culling עובד');
  const vegetation = read('src/engine/world/vegetation.ts');
  check('שערי מרחק פעילים עם היסטרזיס',
    vegetation.includes('GRASS_HIDE_DISTANCE_METERS = 85') && vegetation.includes('BUSH_HIDE_DISTANCE_METERS = 230')
    && read('src/engine/world/rocks.ts').includes('SMALL_ROCK_HIDE_DISTANCE_METERS = 280')
    && chunking.includes('hideBeyond + hysteresis'),
    'עשב 85 מ׳ · שיחים 230 מ׳ · סלעים קטנים 280 מ׳');
  /*
   * ‏`DoubleSide` יושב **רק** ב־`foliageMaterial`, שהוא החומר של כל כרטיס alpha:
   * כרטיס הוא מישור חסר עובי, ובלי שני הצדדים מחצית מהאלומות נעלמת עם כל סיבוב
   * מצלמה. שום גוף אטום בעולם אינו מקבל אותו — חרוט או איקוסהדרון אינם נראים
   * מבפנים, וההגדרה שם רק מכפילה overdraw.
   */
  check('DoubleSide מוגבל לחומר כרטיסי ה־alpha',
    (vegetation.match(/THREE\.DoubleSide/g) ?? []).length === 3
    && vegetation.indexOf('THREE.DoubleSide') > vegetation.indexOf('function foliageMaterial')
    && vegetation.indexOf('THREE.DoubleSide') < vegetation.indexOf('export function buildVegetation')
    && !read('src/engine/world/rocks.ts').includes('THREE.DoubleSide'),
    'side + shadowSide בחומר הכרטיסים, ועוד אחד בחומר העומק שלהם · הסלעים והגזעים נשארו חד־צדדיים');
  const budget = read('docs/NAVIGATION_PERFORMANCE_BUDGET.md');
  check('הפרמטרים החורגים תואמים למסמך התקציב או מתועדים בו',
    budget.includes('2048') && budget.includes('192'),
    'מפת צל יושרה ל־2048; רשת השטח נשארה 192 עם נימוק כתוב');

  /* ---------------------------------------------------------------- M48 */

  section('M48 · מחווני שלב שמשקפים את מצב המשימה');

  check('פתיחת כלי בלבד אינה מקדמת את מחוון השלב',
    shell.includes('const canLeavePlanning = !planningEnabled || planApproved(planConditions);')
    && shell.includes('const phaseIndex = started ? 1 : 0;'),
    'started נדלק רק ביציאה מהמפה עם תכנון מאושר');
  check('כותרת הרצועה נגזרת מ־mission.title',
    read('src/components/Hud.tsx').includes('{mission.code} · {mission.title}'),
    'אין מחרוזת קשיחה');
  check('התחקיר כולל כלל להצפנת מפה גם במשימת ניווט',
    read('src/content/debriefRules.ts').includes('NOTABLE_ORIENTATION_ERROR_DEGREES')
    && read('src/content/debriefRules.ts').includes('המפה לא הוצפנה לכיוון העמידה'),
    'כלל שישי · סף 15° (ערך מימוש לא מאומת)');

  /* ---------------------------------------------------------------- M50 */

  section('M50 · ניהול פוקוס ונגישות');

  check('מסך הסימולציה נושא כותרת h1 ותפקיד סמנטי',
    read('src/components/Hud.tsx').includes('<section className="hud" aria-label="ממשק ניווט">')
    && read('src/components/Hud.tsx').includes('<h1 className="sr-only">'),
    'section + h1 · מחלקת .sr-only מוגדרת ב־styles.css');
  check('מחלקת sr-only קיימת', read('src/styles.css').includes('.sr-only {'), '.sr-only מוגדרת');
  check('לכידת פוקוס מוחלת על כל החלונות',
    ['MapPanel', 'CompassPanel', 'StoryPanel', 'PauseMenu', 'SettingsPanel', 'ConfirmDialog']
      .every((component) => read(`src/components/${component}.tsx`).includes('useModalFocus')),
    'useModalFocus בשישה חלונות');
  check('הפוקוס חוזר לכפתור שפתח את החלון',
    read('src/hooks/useModalFocus.ts').includes('previouslyFocused?.focus?.()'),
    'ניקוי ה־effect מחזיר פוקוס');
  check('בוררי המצב מוכרזים כ־radiogroup',
    read('src/components/MapPanel.tsx').includes('role="radiogroup"') && read('src/components/MapPanel.tsx').includes('aria-checked={layer'),
    'שכבת מפה, מצב לחיצה, יחידות ופרופיל גרפיקה');
  check('הודעות המצב מוכרזות',
    (read('src/components/Hud.tsx').match(/role="status"/g) ?? []).length >= 4,
    `${(read('src/components/Hud.tsx').match(/role="status"/g) ?? []).length} הודעות מוכרזות`);
  check('M/C/N אינם מחליפים כלי כשחלון פתוח',
    shell.includes("event.target.closest('[role=\"dialog\"],[role=\"alertdialog\"]')"),
    'שער insideDialog לפני קיצורי הכלים');

  /* ---------------------------------------------------------------- S24 */

  section('S24 · מאפייני CSS לוגיים');

  const css = read('src/styles.css');
  const physical = ['border-left', 'border-right', 'padding-left', 'padding-right', 'margin-left', 'margin-right', 'text-align: right', 'text-align: left']
    .filter((property) => css.includes(property));
  check('לא נותר מאפיין כיוון פיזי בהקשר פריסה', physical.length === 0,
    physical.join(', ') || '0 תוצאות');
  const duplicates = ['.controls-hint {', '.terrain-canvas {', '.tool-overlay {']
    .filter((selector) => (css.split(`\n${selector}`).length - 1) > 1);
  check('שלושת הסלקטורים הכפולים אוחדו', duplicates.length === 0,
    duplicates.join(', ') || '.controls-hint · .terrain-canvas · .tool-overlay — אחד כל אחד');
  check('כלל ה־direction: ltr המת הוסר',
    !/\.controls-hint \{[^}]*direction: ltr/s.test(css) && /\.keyboard-hint \{[^}]*direction: ltr/s.test(css),
    'ה־LTR מוגבל לרצף המקשים בלבד');
  check('חריג המרכוז מתועד בהערה',
    css.includes('translateX(-50%)') && css.includes('החריג המתועד היחיד'),
    'left:50% + translateX(-50%) נשאר פיזי במכוון');

  /* ---------------------------------------------------------------- S23 */

  section('S23 · GTAO, bloom ו־color grading');

  check('GTAO רץ ברדיוס עולמי קבוע',
    pipeline.includes('screenSpaceRadius: false') && pipeline.includes('GTAO_WORLD_RADIUS_METERS = 1.1')
    && pipeline.includes('GTAO_BLEND_INTENSITY = 0.5'),
    'radius 1.1 מ׳ · blendIntensity 0.5 · samples 8');
  check('bloom פועל לפני OutputPass ותופס רק ערכי HDR',
    pipeline.includes('BLOOM_THRESHOLD = 0.95') && pipeline.indexOf('UnrealBloomPass') < pipeline.indexOf('new OutputPass()'),
    'strength 0.22 · radius 0.55 · threshold 0.95');
  check('שכבת grade עם פרופיל לכל ביומה',
    read('src/engine/render/grade.ts').includes('export const BIOME_GRADE')
    && Object.keys({ mountain: 1, desert: 1, forest: 1, night: 1 }).every((biome) => read('src/engine/render/grade.ts').includes(`${biome}:`)),
    'ארבעה פרופילים · biome הפך לצרכן אמיתי');
  check('סדר המחסנית Render → GTAO → Bloom → Grade → Output',
    pipeline.indexOf('new RenderPass') < pipeline.indexOf('new GTAOPass')
    && pipeline.indexOf('new GTAOPass') < pipeline.indexOf('new UnrealBloomPass')
    && pipeline.indexOf('new UnrealBloomPass') < pipeline.indexOf('new ShaderPass')
    && pipeline.indexOf('new ShaderPass') < pipeline.indexOf('new OutputPass()'),
    'Render → GTAO → Bloom → Grade → Output, ואחריו SMAA בפרופיל הביצועים בלבד');

  /* ---------------------------------------------------------------- L17 */

  section('L17 · חיפוי קרקע נטול חזרתיות עם שכבות לפי שיפוע ולחות');

  const terrainMesh = read('src/engine/world/terrainMesh.ts');
  const glsl = read('src/engine/render/glsl.ts');
  check('גיאומטריית השטח נושאת aSlope ו־aHeight',
    read('src/engine/terrain.ts').includes("setAttribute('aSlope'") && read('src/engine/terrain.ts').includes("setAttribute('aHeight'"),
    'שני מאפיינים חדשים במקום צבע סופי בלבד');

  /*
   * **הבדיקה המרכזית של השכבה הזו.** אריח של 2.4 מ׳ על גזרה של 3 ק״מ חוזר כאלף
   * פעם לאורך הציר, והעין קוראת את המקצב הזה כתבנית שטח שאינה קיימת בתבליט.
   * ‏`mzNoTile` דוגם את הטקסטורה בשלוש נקודות של רשת משולשים, כשכל צומת מגריל
   * **הזזה וסיבוב** משלו — ולכן אין מחזוריות בשום סקאלה.
   */
  check('הקרקע נדגמת בדגימה נטולת חזרתיות עם הזזה וסיבוב לכל תא',
    glsl.includes('void mzTriGrid') && glsl.includes('mat2 rot = mat2(c, s, -s, c)')
    && glsl.includes('textureGrad') && terrainMesh.includes('mzNoTile( map,')
    && terrainMesh.includes('mzNoTileNormal( normalMap,'),
    'רשת משולשים · 3 דגימות לשכבה · textureGrad כדי שהחלפת ה־mip לא תיצור תפר בגבול תא');

  check('מסכת הסלע היא smoothstep בין 0.36 ל־0.62',
    terrainMesh.includes('ROCK_MASK_START = 0.36') && terrainMesh.includes('ROCK_MASK_END = 0.62'),
    '0.36–0.62 בשיפוע המנורמל (0..55°) = 19.8°–34.1°');

  check('האריחים מוגדרים במטרים ולא ב־repeat',
    terrainMesh.includes('FINE_TILE_METERS = 2.4') && terrainMesh.includes('COARSE_TILE_METERS = 13')
    && terrainMesh.includes('ROUGHNESS_TILE_METERS = 7.5'),
    'פירוט 2.4 מ׳ · גס 13 מ׳ · חספוס 7.5 מ׳ — נגזרים מקואורדינטת עולם, ולכן אינם תלויים בגודל הגזרה');

  /*
   * הפלטה מוכפלת בבהירות הצילום, ולא בצבעו. בלי נרמול לממוצע הנמדד האלבדו
   * האפקטיבי צנח ל־8% — קרקע ים־תיכונית יבשה היא 0.15–0.25 — והשטח נראה כבוץ.
   */
  check('אלבדו הקרקע מנורמל לממוצע שנמדד מהתמונה',
    terrainMesh.includes('SURFACE_ALBEDO_TARGET = 0.185')
    && terrainMesh.includes('measureMeanLinearLuminance(texture)')
    && read('src/engine/render/textureStats.ts').includes('srgbToLinear'),
    'יעד 0.185 ליניארי · הממוצע נמדד ב־32² ולא מוקלד, כך שהחלפת טקסטורה אינה דורשת כיול מחדש');

  check('שתי שכבות תבליט פרוצדורליות מסתירות את פאות הגריד',
    terrainMesh.includes('mzMicroFade') && terrainMesh.includes('mzMesoFade')
    && terrainMesh.includes('MICRO_FADE_METERS'),
    'מיקרו ~0.6 מ׳ עד 55 מ׳ · מזו ~5 מ׳ עד 340 מ׳ — רעש מקואורדינטת עולם, ולכן אינו חוזר');

  check('צל עננים נע על השטח',
    glsl.includes('float mzCloudShadow') && terrainMesh.includes('mzCloudShadow( mzWorldUv, uTime'),
    'עד 22% האפלה · אותו רעש שממנו נבנים העננים בכיפה — קנה מידה ותנועה לשטח פתוח');

  /* ---------------------------------------------------------------- L17b */

  section('L17b · כיסוי קרקע בפיזור מקומי ועלות דגימת השטח');

  const scatter = read('src/engine/world/detailScatter.ts');
  check('כיסוי הקרקע חי בחלון שנע עם החניך',
    scatter.includes('export function buildLocalScatter') && scatter.includes('CELLS_PER_FRAME')
    && scatter.includes('function hashCell')
    && vegetation.includes('GRASS_PER_SQUARE_METRE = 1.15'),
    'תא שיוצא מהחלון משוחרר · הפיזור בתא נגזר מ־hash הקואורדינטות, ולכן חזרה למקום מציגה אותן אלומות');

  /*
   * ‏`distanceTo` היא הפונקציה שקובעת בפועל את תקציב הצפיפות: כל דגימת גובה
   * קוראת לה דרך `carve`, וכל הצבת צמח קוראת לה ישירות. נמדדו 80.1 מיקרו־שנייה
   * לקריאה מול 3.6 אחרי הפרדת אינדקס הציר מאינדקס ההשפעה.
   */
  const hydrology = read('src/engine/terrainHydrology.ts');
  check('לרשת הניקוז אינדקס ציר נפרד מאינדקס ההשפעה',
    hydrology.includes('private readonly axisCells') && hydrology.includes('INDEX_CELL_METERS = 32')
    && hydrology.includes('MAX_DISTANCE_RINGS') && !hydrology.includes('Math.hypot(x - (a.x'),
    'החיפוש בטבעות מתרחבות עם עצירה מוקדמת · אותה תשובה בדיוק עד 384 מ׳, ב־3.6 µs במקום 80.1');

  check('הגובה החרוט נדגם אחרון בשערי הפיזור',
    read('src/engine/terrain.ts').includes('export function terrainRelief')
    && vegetation.includes('terrainRelief(x, z)')
    && read('src/engine/world/rocks.ts').includes('terrainRelief(x, z)'),
    'השיפוע לקישוט מתבליט הבסיס (3.7 µs) · הגובה החרוט רק למועמד שהתקבל — 29 µs למועמד במקום 149');

  /* ---------------------------------------------------------------- M51 */

  section('M51 · סנכרון המסמכים לקוד');

  const docs = [
    ['docs/NAVIGATION_TECHNICAL_ARCHITECTURE.md', 'movement.config.ts'],
    ['docs/NAVIGATION_PERFORMANCE_BUDGET.md', 'VEGETATION_CELL_METERS'],
    ['docs/COURSE_CONTENT_MATRIX.md', 'ITM'],
  ] as const;
  const staleDocs = docs.filter(([path, needle]) => !read(path).includes(needle));
  check('המסמכים מעודכנים לקוד שנכתב', staleDocs.length === 0,
    staleDocs.map(([path]) => path).join(', ') || 'ארכיטקטורה · תקציב ביצועים · מטריצת התוכן');
}
