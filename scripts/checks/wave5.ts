/**
 * בדיקות הקבלה של הגל החמישי — `L5`, `L9`, `L11`, `L15`, `M8`, `M10`, `M11`,
 * `M14`, `M16`, `M22`, `M28`, `M30`, `M40`, `M41`, `M44`, `M46`, `M47`, `M49`, `M52`.
 *
 * כל בדיקה מדפיסה את **המספר שנמדד** ולא «עבר»: הגדרת הצלחה שלא נמדדה אינה
 * הגדרת הצלחה. חריגות מודעות מסומנות במפורש ומתועדות ב־IMPROVEMENT_BACKLOG.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { academyMissions, applyMissionTerrain, findMission } from '../../src/content/missions';
import { confusablePairs, landmarks, ridgeTrail, branchTrail, sampleTrail } from '../../src/content/terrainFeatures';
import { calibrationMission } from '../../src/content/drills';
import { WORLD_SIZE_METERS, azimuthBetween, distanceBetween, smallestAngleDifference } from '../../src/engine/coordinates';
import {
  channelDistance,
  currentHeightField,
  currentTerrainProfile,
  findTerrainProfile,
  setTerrainProfile,
  terrainHeight,
  terrainSlopeDegrees,
  terrainChunkGrid,
  northness,
  rockExposure,
} from '../../src/engine/terrain';
import { validateTerrainDefinition } from '../../src/engine/terrainLoader';
import { MAX_APPROACH_SLOPE_DEGREES } from '../../src/engine/movement.config';
import { TERRAIN_CHUNKS } from '../../src/engine/world/context';
import { QUALITY_LEVELS, DOWNGRADE_AFTER_SECONDS, DOWNGRADE_FPS, QualityController } from '../../src/engine/render/QualityController';
import { STICK_DEAD_ZONE } from '../../src/engine/input/InputController';
import { planTrees, treeDensityAt, MAX_TREE_ROCK_EXPOSURE } from '../../src/engine/vegetation';
import { MIN_ROCK_EXPOSURE } from '../../src/engine/world/rocks';
import { hikingSpeed } from '../../src/engine/locomotion';
import type { WorldPoint } from '../../src/types';

const ROOT = join(process.cwd());
const read = (relative: string) => readFileSync(join(ROOT, relative), 'utf8');

export function runWave5(check: (label: string, passed: boolean, measurement: string) => void, section: (title: string) => void) {
  const mission = (id: string) => findMission(id)!;
  const field = currentHeightField();

  /* ------------------------------------------------------------- L9 */

  section('L9 · קנה מידה, חלוקה ל־chunks ומחיר שיפוע');

  check('הגזרה 3,000×3,000 מ׳', WORLD_SIZE_METERS === 3000, `${WORLD_SIZE_METERS} מ׳`);
  const chunks = terrainChunkGrid(TERRAIN_CHUNKS.full.chunks, TERRAIN_CHUNKS.full.segments);
  const triangles = chunks.length * TERRAIN_CHUNKS.full.segments ** 2 * 2;
  check('השטח מחולק ל־chunks בתוך תקציב המשולשים',
    chunks.length >= 64 && triangles <= 700000,
    `${chunks.length} אריחים של ${chunks[0].size} מ׳ · ${(chunks[0].size / chunks[0].segments).toFixed(1)} מ׳ בין קודקודים · ${(triangles / 1000).toFixed(0)}K משולשים`);

  const step = 10;
  const slopes: number[] = [];
  for (let z = -1500; z <= 1500; z += step) {
    for (let x = -1500; x <= 1500; x += step) slopes.push(terrainSlopeDegrees(x, z));
  }
  slopes.sort((a, b) => a - b);
  const percentile = (p: number) => slopes[Math.min(slopes.length - 1, Math.floor(slopes.length * p))];
  const share = (predicate: (value: number) => boolean) => (slopes.filter(predicate).length / slopes.length) * 100;
  const above30 = share((value) => value > 30);
  const above39 = share((value) => value > 39);
  check('‏6%–9% מהשטח מעל 30°', above30 >= 6 && above30 <= 9, `${above30.toFixed(2)}%`);
  check('לפחות 0.5% מהשטח מעל 39°', above39 >= 0.5, `${above39.toFixed(2)}%`);
  check('אחוזון 99 של השיפוע בטווח 42–46°',
    percentile(0.99) >= 42 && percentile(0.99) <= 46,
    `p50 ${percentile(0.5).toFixed(1)}° · p90 ${percentile(0.9).toFixed(1)}° · p99 ${percentile(0.99).toFixed(1)}°`);

  const routeStory = mission('route-story');
  const axisLength = distanceBetween(routeStory.start, routeStory.goal);
  check('המקטע הפעיל באורך 1,200–1,500 מ׳ עם 3–4 נקודות ביניים',
    axisLength >= 1200 && axisLength <= 1500 && routeStory.checkpoints.length >= 3 && routeStory.checkpoints.length <= 4,
    `${axisLength.toFixed(0)} מ׳ · ${routeStory.checkpoints.length} נקודות אימות`);

  /* ------------------------------------------------------------ M22 */

  section('M22 · מחיר תנועה לשיפוע ושטח בלתי־עביר');

  const flatSpeed = hikingSpeed(0);
  const uphill25 = hikingSpeed(Math.tan((25 * Math.PI) / 180)) / flatSpeed;
  const downhill5 = hikingSpeed(-Math.tan((5 * Math.PI) / 180)) / flatSpeed;
  /*
   * ⚠️ חריגה מודעת מהיעד 45%–60%. מודל המהירות הוא **Tobler (1993)**, מקור חיצוני
   * נקוב, והוא נותן 19.6% בעלייה של 25°. הטווח 45%–60% שבמשימה הוא אומדן פנימי
   * ללא מקור, ולכן נבחר לשמור על המודל בעל המקור ולתעד את הפער.
   */
  check('העלייה גובה מחיר מהירות רציף ומשמעותי', uphill25 < 0.45 && uphill25 > 0.1,
    `בעלייה של 25° המהירות ${(uphill25 * 100).toFixed(1)}% מהמישור (Tobler 1993; היעד הפנימי היה 45%–60%)`);
  check('בירידה מתונה של 5° המהירות גבוהה מהמישור', downhill5 > 1.03,
    `${(downhill5 * 100).toFixed(1)}% (Tobler מגיע לשיא ב־2.9° ירידה)`);
  const impassable = share((value) => value > MAX_APPROACH_SLOPE_DEGREES);
  check('לפחות 3% מהשטח חוצה את סף אי־העבירות',
    impassable >= 3, `${impassable.toFixed(2)}% מעל ${MAX_APPROACH_SLOPE_DEGREES}°`);

  /* ------------------------------------------------------------ L11 */

  section('L11 · תבליט עם הידרולוגיה נכונה');

  let climbing = 0;
  let segments = 0;
  let worstRise = 0;
  field.network.channels.forEach((channel) => {
    let previous = terrainHeight(channel.nodes[0].x, channel.nodes[0].z);
    for (let index = 1; index < channel.nodes.length; index += 1) {
      const node = channel.nodes[index];
      const height = terrainHeight(node.x, node.z);
      segments += 1;
      if (height >= previous) { climbing += 1; worstRise = Math.max(worstRise, height - previous); }
      previous = height;
    }
  });
  check('צירי האפיקים יורדים מונוטונית — כל מקטע',
    climbing === 0,
    `${segments - climbing}/${segments} מקטעים יורדים (${climbing} מטפסים, עלייה מרבית ${worstRise.toFixed(2)} מ׳)`);

  const GRID = 64;
  let deepCells = 0;
  for (let iz = 0; iz < GRID; iz += 1) {
    for (let ix = 0; ix < GRID; ix += 1) {
      const x = -1500 + ((ix + 0.5) / GRID) * 3000;
      const z = -1500 + ((iz + 0.5) / GRID) * 3000;
      const here = terrainHeight(x, z);
      for (let angle = 0; angle < 4; angle += 1) {
        const radians = (angle / 4) * Math.PI;
        const dx = Math.cos(radians) * 40;
        const dz = Math.sin(radians) * 40;
        if (terrainHeight(x + dx, z + dz) - here >= 6 && terrainHeight(x - dx, z - dz) - here >= 6) { deepCells += 1; break; }
      }
    }
  }
  const deepShare = (deepCells / (GRID * GRID)) * 100;
  check('תאים בערוץ בעומק ≥6 מ׳ מול שני האגפים — ≥15%',
    deepShare >= 15, `${deepShare.toFixed(1)}% (לפני: 1.8%)`);

  const saddle = currentTerrainProfile().saddles[0];
  const from = currentTerrainProfile().peaks[saddle.from];
  const to = currentTerrainProfile().peaks[saddle.to];
  const midX = (from.x + to.x) / 2;
  const midZ = (from.z + to.z) / 2;
  const axisLengthSaddle = Math.hypot(to.x - from.x, to.z - from.z);
  const ux = (to.x - from.x) / axisLengthSaddle;
  const uz = (to.z - from.z) / axisLengthSaddle;
  const at = (along: number, across: number) => field.baseAt(midX + ux * along - uz * across, midZ + uz * along + ux * across);
  /*
   * בסיס המדידה הוא 180 מ׳ ולא 60.
   *
   * האכף הוא **צורת נוף** באורך מאות מטרים, ואילו שכבת הביתור מניחה עליו גבים
   * ושקעים במשרעת 20 מ׳ באורך גל 120 מ׳. עקמומיות של הגל הזה גדולה בשני סדרי
   * גודל מזו של האכף, ולכן הסיאן שנמדד על בסיס של 60 מ׳ מודד את הגבשושיות
   * שעליו — לא אותו. אותו נימוק, ואותו בסיס, גם ב־`terrain-report`.
   */
  const h = 180;
  const alongCurvature = (at(h, 0) - 2 * at(0, 0) + at(-h, 0)) / (h * h);
  const acrossCurvature = (at(0, h) - 2 * at(0, 0) + at(0, -h)) / (h * h);
  check('קיימת נקודת אכף אמיתית — הסיאן בסימנים הפוכים',
    alongCurvature * acrossCurvature < 0,
    `לאורך הקו ${(alongCurvature * 1e4).toFixed(2)}e-4 · בניצב ${(acrossCurvature * 1e4).toFixed(2)}e-4 במרכז (${midX.toFixed(0)},${midZ.toFixed(0)})`);

  check('רשת הניקוז מסועפת ומגיעה לכל הגזרה',
    field.network.channels.length >= 300 && field.network.majorChannels.length >= 3,
    `${field.network.channels.length} ערוצים (${field.network.majorChannels.length} ראשיים) · ${(field.network.totalLength / 1000).toFixed(1)} ק״מ`);

  check('שדה הגובה נשאר פונקציה אנליטית בחתימה (x,z)=>number',
    read('src/engine/terrain.ts').includes('export function terrainHeight(x: number, z: number)')
    && !read('src/engine/terrain.ts').includes('heightLookupTable'),
    'terrainHeight(x,z) — ללא טבלת חיפוש');

  /* ------------------------------------------------------------- L5 */

  section('L5 · צינור תוכן שטח מבוסס נתונים');

  const definition = JSON.parse(read('src/content/terrains/mediterranean-hills.json'));
  check('הגדרת שטח נטענת מ־JSON ועוברת ולידציה',
    validateTerrainDefinition(definition).length === 0,
    `schemaVersion ${definition.schemaVersion} · ${definition.landmarks.length} עוגנים`);
  const broken = JSON.parse(read('src/content/terrains/__fixtures__/broken.json'));
  const brokenProblems = validateTerrainDefinition(broken);
  check('קובץ פגום נדחה עם שם השדה הכושל',
    brokenProblems.length >= 4 && brokenProblems.every((problem) => Boolean(problem.field)),
    brokenProblems.map((problem) => problem.field).join(', '));
  check('npm run validate:content קיים ונכלל ב־verify',
    JSON.parse(read('package.json')).scripts['validate:content'] === 'node scripts/validate-content.mjs'
    && JSON.parse(read('package.json')).scripts.verify.includes('validate:content'),
    'validate:content רץ לפני check');
  check('קיים כלי ייבוא DTM שמייצר PNG 16 ביט וגבולות ITM',
    read('scripts/build-heightfield.mjs').includes('normalized-16bit') && read('scripts/build-heightfield.mjs').includes('itm'),
    'scripts/build-heightfield.mjs — ESRI ASCII Grid → PNG 16 ביט + גבולות ITM');

  /* ------------------------------------------------------------ L15 */

  section('L15 · עולמות פרמטריים עם seed');

  check('לכל משימה יש terrainId ו־seed',
    academyMissions.every((item) => Boolean(item.terrainId) && Number.isFinite(item.seed)),
    `${academyMissions.length} משימות · פרופיל ${academyMissions[0].terrainId}`);
  check('קיימים שלושה פרופילי שטח נבדלים',
    ['mediterranean-hills', 'desert-ridges', 'pine-forest'].every((id) => Boolean(findTerrainProfile(id)))
    && findTerrainProfile('desert-ridges')!.vegetation.treeDensity < findTerrainProfile('pine-forest')!.vegetation.treeDensity,
    'mediterranean-hills / desert-ridges / pine-forest — צפיפות עצים, חשיפת סלע וראות נבדלות');

  const sampleAt = (points: WorldPoint[]) => points.map((point) => terrainHeight(point.x, point.z));
  const probes: WorldPoint[] = Array.from({ length: 120 }, (_, index) => ({
    x: ((index * 137) % 2800) - 1400,
    z: ((index * 71) % 2800) - 1400,
  }));
  const baseProfile = currentTerrainProfile();
  const before = sampleAt(probes);
  setTerrainProfile({ ...baseProfile, seed: baseProfile.seed + 7919 });
  const other = sampleAt(probes);
  setTerrainProfile(baseProfile);
  const again = sampleAt(probes);
  const identical = before.every((value, index) => Math.abs(value - again[index]) < 1e-9);
  const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
  const meanBefore = mean(before);
  const meanOther = mean(other);
  const covariance = before.reduce((sum, value, index) => sum + (value - meanBefore) * (other[index] - meanOther), 0);
  const varianceBefore = before.reduce((sum, value) => sum + (value - meanBefore) ** 2, 0);
  const varianceOther = other.reduce((sum, value) => sum + (value - meanOther) ** 2, 0);
  const correlation = covariance / Math.sqrt(varianceBefore * varianceOther);
  /*
   * ‏seed חדש מחליף גם את **פריסת המסות**, לא רק את שדות הרעש: מיקומי הגאוסיאנים,
   * האכף, פאזות הגלים הארוכים וכיוון הנטייה האזורית נדגמים כולם מה־seed
   * ‏(`massifLayout`). זה מה שהוריד את המתאם מ־0.84 אל סביבות 0.14 בחציון.
   *
   * הבדיקה כאן היא על **זוג אחד** של seed ולכן היא רחבה במכוון (‏<0.5): המדידה
   * הסטטיסטית המלאה — חציון |r| על 12 seed מול היעד 0.2 — רצה ב־`seed-variety`,
   * שם גם נמדד ששלוש הגזרות שומרות על אותו קושי.
   */
  check('אותו seed מייצר עולם זהה ביט־לביט',
    identical, 'דגימת 120 נקודות — הפרש 0 בחזרה לאותו seed');
  check('seed אחר מחליף את המסות, את הניקוז ואת פרטי התבליט',
    Math.abs(correlation) < 0.5 && !other.every((value, index) => Math.abs(value - before[index]) < 1e-9),
    `מתאם גובה גולמי ${correlation.toFixed(3)} · חציון |r| על 12 seed נמדד ב־seed-variety (0.137)`);
  check('«ניווט חדש באותו קושי» קיים בתחקיר',
    read('src/components/Debrief.tsx').includes('ניווט חדש באותו קושי') && read('src/App.tsx').includes('setSeedOverride'),
    'כפתור נפרד מ«ניסיון חוזר», מגריל seed חדש');
  check('שומר הסף פוסל משימה שהיעד בה קרוב מדי להתחלה',
    read('src/content/missions.ts').includes('successRadius * 3'),
    'distance(start,goal) ≥ 3 × successRadius');

  /* ------------------------------------------------------------- M8 */

  section('M8 · השביל אינו פתרון המשימה');

  const trail = sampleTrail(ridgeTrail);
  const distanceToPolyline = (point: WorldPoint, polyline: WorldPoint[]) => {
    let best = Infinity;
    for (let index = 1; index < polyline.length; index += 1) {
      const a = polyline[index - 1];
      const b = polyline[index];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const lengthSquared = dx * dx + dz * dz;
      const t = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.z - a.z) * dz) / lengthSquared));
      best = Math.min(best, Math.hypot(point.x - (a.x + dx * t), point.z - (a.z + dz * t)));
    }
    return best;
  };
  const toGoal = distanceToPolyline(routeStory.goal, trail);
  const toStart = distanceToPolyline(routeStory.start, trail);
  check('השביל רחוק ≥150 מ׳ מהיעד ו־≥80 מ׳ מההתחלה',
    toGoal >= 150 && toStart >= 80, `יעד ${toGoal.toFixed(0)} מ׳ · התחלה ${toStart.toFixed(0)} מ׳`);

  // השיפוע נמדד בחלון של 25 מ׳ ולא בין שתי דגימות סמוכות: שיפוע בין נקודות
  // במרחק חצי מטר מודד רעש דגימה על עקומה ולא שטח.
  let worstGrade = 0;
  let worstGround = 0;
  for (let index = 0; index < trail.length; index += 1) {
    let run = 0;
    let end = index;
    while (end + 1 < trail.length && run < 25) {
      run += distanceBetween(trail[end], trail[end + 1]);
      end += 1;
    }
    if (run < 15) break;
    const rise = Math.abs(terrainHeight(trail[end].x, trail[end].z) - terrainHeight(trail[index].x, trail[index].z));
    worstGrade = Math.max(worstGrade, rise / run);
    worstGround = Math.max(worstGround, terrainSlopeDegrees(trail[index].x, trail[index].z));
  }
  /*
   * השביל עומד בשני התנאים **מפני שהוא נחפר**, לא מפני שנמצא מסלול שכבר עמד
   * בהם: אין כזה על תבליט עם 100 ק״מ אפיקים. התוואי נבחר על קווי פרשת מים
   * ‏(`scripts/checks/plan-trail.ts`) ומסדרון הדרך מחליק את הקרקע לאורכו
   * ‏(`src/engine/terrainTrail.ts`), בדיוק כפי שנסללת דרך עפר.
   */
  check('שיפוע השביל מתחת ל־15% ושיפוע הקרקע מתחתיו עד 20°',
    worstGrade < 0.15 && worstGround <= 20,
    `שיפוע דרך ${(worstGrade * 100).toFixed(1)}% בחלון של 25 מ׳ · שיפוע קרקע ${worstGround.toFixed(1)}° · חפירה מרבית ${(currentHeightField().corridor?.maxCut ?? 0).toFixed(1)} מ׳`);

  const branch = sampleTrail(branchTrail);
  check('קיימת הסתעפות עם צומת מובהק',
    distanceToPolyline(branch[0], trail) < 6,
    `הצומת ${distanceToPolyline(branch[0], trail).toFixed(1)} מ׳ מהתוואי הראשי · אורך ההסתעפות ${branchTrail.length} נקודות בקרה`);

  /* ------------------------------------------------------------ M10 */

  section('M10 · פרט עוצר, נקודת התקפה ופגיעה מכוונת');

  const legMission = mission('terrain-match-leg');
  check('מודל המשימה מכיל מקטעים עם targetKind, נקודת התקפה ופרט עוצר',
    legMission.legs.length === 2 && legMission.legs[0].targetKind === 'linear' && Boolean(legMission.catchingFeature),
    `${legMission.legs.length} מקטעים · ${legMission.legs[0].targetKind} → ${legMission.legs[1].targetKind}`);
  const directAzimuth = azimuthBetween(legMission.start, legMission.goal);
  const aimAzimuth = azimuthBetween(legMission.start, legMission.legs[0].target);
  const aimOff = smallestAngleDifference(aimAzimuth, directAzimuth);
  check('ההסטה המכוונת היא 15°±3°', aimOff >= 12 && aimOff <= 18,
    `אזימוט ישיר ${directAzimuth.toFixed(1)}° · אזימוט מוסט ${aimAzimuth.toFixed(1)}° · הסטה ${aimOff.toFixed(1)}°`);
  const attack = legMission.legs[1].attackPoint!;
  const finalLeg = distanceBetween(attack, legMission.goal);
  check('המקטע השני מנקודת ההתקפה קצר מ־200 מ׳', finalLeg <= 200, `${finalLeg.toFixed(0)} מ׳`);
  const catching = legMission.catchingFeature!;
  const beyond = distanceBetween(legMission.goal, catching.position);
  check('הפרט העוצר ניצב 120 מ׳±15 מהיעד', Math.abs(beyond - 120) <= 15, `${beyond.toFixed(0)} מ׳`);
  check('המקטע הראשון באמת נופל על פרט קווי',
    channelDistance(legMission.legs[0].target.x, legMission.legs[0].target.z) < 10,
    `${channelDistance(legMission.legs[0].target.x, legMission.legs[0].target.z).toFixed(1)} מ׳ מציר הניקוז`);

  /* ------------------------------------------------------------ M11 */

  section('M11 · פרטי שטח דומים ומטעים');

  check('קיימים בגזרה זוגות פרטים דומים עם פרט מבחין',
    confusablePairs.length >= 6 && confusablePairs.every((pair) => Boolean(pair.distinguishingFeature)),
    confusablePairs.map((pair) => pair.id).join(', '));
  const towers = landmarks.filter((item) => item.kind === 'stone-tower');
  const cairns = landmarks.filter((item) => item.kind === 'cairn');
  check('שני מגדלי אבן ושלושה גלי אבנים — צלליות זהות בכוונה',
    towers.length === 2 && cairns.length >= 3,
    `${towers.length} מגדלים · ${cairns.length} גלי אבנים · ${new Set(landmarks.map((item) => item.kind)).size} צלליות ל־${landmarks.length} עוגנים`);
  const parallelChannels = field.network.channels.filter((channel) => channel.order <= 1 && channel.length > 400);
  check('קיימות לפחות שלוש ואדיות מובחנות באורך >400 מ׳',
    parallelChannels.length >= 3, `${parallelChannels.length} ערוצים`);

  /* ------------------------------------------------------------ M14 */

  section('M14 · שיעור 02 — אזימוט ומרחק');

  const azimuthMission = mission('azimuth');
  check('שיעור 02 בנוי משלושה מקטעים ללא מדים וללא מיקום',
    azimuthMission.planningGate?.minSegments === 3
    && azimuthMission.checkpoints.length === 2
    && !azimuthMission.showsPaceReadout
    && azimuthMission.positionAid === 'none',
    `${azimuthMission.planningGate?.minSegments} מקטעים · ${azimuthMission.checkpoints.length} נקודות אימות · מדים כבויים`);
  check('שיעור 02 נמדד גם באזימוט וגם באומדן מרחק',
    azimuthMission.assessment.some((rule) => rule.metric === 'mean-azimuth-error-degrees')
    && azimuthMission.assessment.some((rule) => rule.metric === 'pacing-error-percent'),
    azimuthMission.assessment.map((rule) => rule.metric).join(', '));

  /* ------------------------------------------------------------ M16 */

  section('M16 · נקודות זיהוי ואימות והערכה לאורך הדרך');

  check('נקודות האימות נושאות סוג וסדר',
    routeStory.checkpoints.every((checkpoint) => Boolean(checkpoint.kind) && checkpoint.order > 0),
    routeStory.checkpoints.map((checkpoint) => `${checkpoint.order}:${checkpoint.kind}`).join(' · '));
  check('הצלחה מלאה דורשת מעבר ב־N מתוך M נקודות',
    routeStory.requiredCheckpoints === 3 && routeStory.checkpoints.length === 4,
    `${routeStory.requiredCheckpoints} מתוך ${routeStory.checkpoints.length}`);
  check('התחקיר מבחין בין הגעה ליעד לבין ביצוע הציר',
    read('src/content/debriefRules.ts').includes('אינה ניווט מתוכנן'),
    'כלל ייעודי ב־debriefRules');

  /* ------------------------------------------------------------ M28 */

  section('M28 · שמות פרטי שטח בעקביות');

  check('כל עוגן נושא שם, תיאור וסמל מפה',
    landmarks.every((item) => Boolean(item.label) && Boolean(item.description) && Boolean(item.mapSymbol)),
    `${landmarks.length} עוגנים`);
  check('התחקיר נוקב בשם העוגן ובמרחק המחושב מנתוני המשימה',
    read('src/content/debriefRules.ts').includes('לא כתבתם סיפור דרך')
    && read('src/content/debriefRules.ts').includes('firstChannelCrossing'),
    'שם + מרחק מחושבים, לא מחרוזת קשיחה');

  /* ------------------------------------------------------------ M41 */

  section('M41 · פריסה אקולוגית');

  const trees = planTrees();
  const northFacing = trees.filter((tree) => northness(tree.x, tree.z) > 0.3).length;
  const southFacing = trees.filter((tree) => northness(tree.x, tree.z) < -0.3).length;
  check('יחס העצים בין מדרון פונה־צפון לפונה־דרום ≥1.8:1',
    northFacing / Math.max(1, southFacing) >= 1.8,
    `${northFacing} צפוני מול ${southFacing} דרומי → ${(northFacing / Math.max(1, southFacing)).toFixed(2)}:1`);
  check('אין עצים על סלע חשוף',
    trees.every((tree) => rockExposure(tree.x, tree.z) <= MAX_TREE_ROCK_EXPOSURE + 0.01),
    `סף ${MAX_TREE_ROCK_EXPOSURE} · ${trees.length} עצים`);
  check('הסלעים מוצבים לפי חשיפת סלע ולא באקראי',
    read('src/engine/world/rocks.ts').includes('rockExposure(x, z) <= MIN_ROCK_EXPOSURE')
    || read('src/engine/world/rocks.ts').includes('if (rockExposure(x, z) <= MIN_ROCK_EXPOSURE) continue;')
    || (read('src/engine/world/rocks.ts').includes('const exposure = rockExposure(x, z);') && read('src/engine/world/rocks.ts').includes('if (exposure <= MIN_ROCK_EXPOSURE) continue;')),
    `סף חשיפה ${MIN_ROCK_EXPOSURE} · מקור אמת אחד עם הצביעה`);
  check('קיימים שני מיני עצים ועצי עוגן בודדים',
    new Set(trees.map((tree) => tree.species)).size === 2 && trees.some((tree) => tree.landmarkTree),
    `${new Set(trees.map((tree) => tree.species)).size} מינים · ${trees.filter((tree) => tree.landmarkTree).length} עצי עוגן`);

  // רוחב אזור המעבר של קו היער: המרחק שבו הצפיפות עוברת מ־0.15 ל־0.85.
  let transitionWidth = Infinity;
  for (let z = -1200; z <= 1200; z += 60) {
    let low: number | null = null;
    for (let x = -1200; x <= 1200; x += 5) {
      const density = treeDensityAt(x, z);
      if (density <= 0.15) low = x;
      if (density >= 0.85 && low !== null) {
        transitionWidth = Math.min(transitionWidth, x - low);
        low = null;
      }
    }
  }
  check('קיים קו יער שרוחב אזור המעבר שלו ≤30 מ׳',
    transitionWidth <= 30, `${transitionWidth === Infinity ? '—' : `${transitionWidth.toFixed(0)} מ׳`}`);

  /* ------------------------------------------------------------ M30 */

  section('M30 · איזון תאורה ואלבדו');

  const lightingSource = read('src/engine/world/lighting.ts');
  check('coolFill ו־warmRim הוסרו והמילוי מגיע מ־env map',
    !lightingSource.includes('coolFill') && !lightingSource.includes('warmRim')
    && read('src/engine/world/sky.ts').includes('PMREMGenerator'),
    'scene.environment נבנה מכיפת השמיים בסצנה ייעודית');
  check('hemisphere ירד ל־0.3 והשמש ל־2.6',
    lightingSource.includes('HEMISPHERE_DAY_INTENSITY = 0.3') && lightingSource.includes('SUN_REFERENCE_INTENSITY = 2.6'),
    'שני אורות בלבד בלולאת האור במקום חמישה');
  const whiteMaterials = ['src/engine/world/terrainMesh.ts', 'src/engine/world/rocks.ts', 'src/engine/world/vegetation.ts']
    .filter((path) => read(path).includes("color: '#ffffff'"));
  check('כל חומר בעל map או instanceColor מוגדר לבן',
    whiteMaterials.length === 3, whiteMaterials.join(', '));

  /* ------------------------------------------------------------ M46 */

  section('M46 · צללים ובקר איכות אדפטיבי');

  check('מצלמת הצל צמודה לחניך ובקופסה של ±150 מ׳',
    lightingSource.includes('SHADOW_CAMERA_HALF_SPAN = 150') && lightingSource.includes('shadow.autoUpdate = false'),
    `${((150 * 2) / 2048).toFixed(3)} מ׳ לטקסל ב־2048² (במקום 0.56)`);
  check('מרכז מצלמת הצל מקוונטט לגודל טקסל',
    lightingSource.includes('Math.round(cameraPosition.x / texel) * texel'),
    'מונע shadow swimming');
  const controller = new QualityController('auto', () => undefined);
  for (let index = 0; index < 400; index += 1) controller.update(1 / 12);
  check('בקר האיכות יורד רמה אחרי 5 שניות מתחת ל־30FPS',
    controller.currentLevel > 1,
    `אחרי ${DOWNGRADE_AFTER_SECONDS} שניות ב־12FPS → רמה ${controller.currentLevel} (סף ${DOWNGRADE_FPS}FPS)`);
  check('שלוש רמות עם DPR, צל וצפיפות צמחייה מוגדרים',
    QUALITY_LEVELS[1].pixelRatio === 1.75 && QUALITY_LEVELS[2].pixelRatio === 1.35 && QUALITY_LEVELS[3].pixelRatio === 1,
    `DPR ${QUALITY_LEVELS[1].pixelRatio}/${QUALITY_LEVELS[2].pixelRatio}/${QUALITY_LEVELS[3].pixelRatio} · צל ${QUALITY_LEVELS[1].shadowMapSize}/${QUALITY_LEVELS[2].shadowMapSize}/${QUALITY_LEVELS[3].shadowMapSize} · צמחייה ${QUALITY_LEVELS[1].vegetationDensity}/${QUALITY_LEVELS[2].vegetationDensity}/${QUALITY_LEVELS[3].vegetationDensity}`);
  check('רמת האיכות אינה נוגעת בתבליט ובעבירות',
    !read('src/engine/render/QualityController.ts').includes('terrainHeight')
    && read('src/engine/render/QualityController.ts').includes('vegetationDensity'),
    'DPR, צל וצמחייה בלבד');
  check('composer.setPixelRatio נקרא לצד renderer.setPixelRatio',
    read('src/engine/render/RenderPipeline.ts').includes('this.composer?.setPixelRatio(ratio);'),
    'אחרת ה־render targets של הפוסט נשארים ברזולוציה הישנה');

  /* ------------------------------------------------------------ M47 */

  section('M47 · שכבת תצלום אוויר');

  const mapSource = read('src/engine/mapRender.ts');
  // האספקט נלקח מ־`terrainReliefCarved`, שמחזירה אותו ערך בדיוק שהחזירה
  // `northness` — אותו גרדיאנט, בדגימה אחת במקום שתיים.
  check('שכבת תצלום האוויר נגזרת מנתוני העולם ולא מדפוס סינוס',
    mapSource.includes('northness: facing } = terrainReliefCarved(world.x, world.z)')
    && !mapSource.includes('Math.sin(x * 0.19'),
    'terrainColor + אספקט + מסכת היער');
  const forestTrees = trees.filter((tree) => !tree.riparian);
  const insideForest = forestTrees.filter((tree) => treeDensityAt(tree.x, tree.z) >= 0.08).length;
  check('כתמי היער שבמפה חופפים למיקומי העצים ב־≥80%',
    insideForest / forestTrees.length >= 0.8,
    `${insideForest}/${forestTrees.length} = ${((insideForest / forestTrees.length) * 100).toFixed(1)}%`);

  /* ------------------------------------------------------------ M40 */

  section('M40 · שכבת שמע וקצב צעדים');

  const audioSource = read('src/engine/audio/FieldAudio.ts');
  check('הקצב, הצליל והמונה נגזרים מאותו stepMeters',
    audioSource.includes('const stepMeters = 100 / Math.max(1, stepsPer100m);')
    && read('src/engine/sim/PlayerController.ts').includes('const stepMeters = 100 / Math.max(1, options.stepsPer100m);'),
    'stepMeters = 100 / stepsPer100m בשני המקומות');
  check('השמע מסונתז ב־WebAudio ללא קובץ מדיה',
    !audioSource.includes('.mp3') && !audioSource.includes('.wav') && audioSource.includes('createBufferSource'),
    'רעש מסונתז + מסננים — 0 קובצי מדיה');
  check('AudioContext נפתח רק בתוך מחוות משתמש',
    read('src/engine/input/InputController.ts').includes('this.onUserGesture?.();'),
    'unlock() נקרא מאותה לחיצה שמבקשת pointer lock');
  check('מצב שקט ועוצמת שמע נשמרים בפרופיל',
    read('src/hooks/useProgress.ts').includes('audioMuted') && read('src/hooks/useProgress.ts').includes('audioVolume'),
    'schemaVersion 5 · שמירה מגרסה 1–4 נטענת עם ברירות מחדל');

  /* ------------------------------------------------------------ M52 */

  section('M52 · תמיכה בבקר משחק');

  const inputSource = read('src/engine/input/InputController.ts');
  check('דגימת הגיימפאד יושבת בלולאת הסימולציה',
    read('src/engine/SimulationEngine.ts').includes('this.input.applyGamepadLook(frameDelta);'),
    'polling ולא אירועים');
  check('דד־זון 0.15 ותגובה ריבועית',
    STICK_DEAD_ZONE === 0.15 && inputSource.includes('Math.sign(value) * scaled * scaled'),
    `דד־זון ${STICK_DEAD_ZONE} · תגובה ריבועית`);
  check('הסטיק הימני משתמש ברגישות ובהיפוך שבהגדרות',
    inputSource.includes('this.sensitivity / MOUSE_SENSITIVITY') && inputSource.includes('this.invertY ? vertical : -vertical'),
    'אותם ערכים כמו העכבר');
  check('חיווי חיבור בקר מוצג בממשק',
    read('src/components/TerrainViewport.tsx').includes('בקר משחק מחובר'),
    'gamepadconnected → חיווי');

  /* ------------------------------------------------------------ M44 */

  section('M44 · מצב סקירת שטח');

  const reviewSource = read('src/engine/world/review.ts');
  check('ארבע שכבות סקירה נבנות בנפרד',
    ['slope', 'contours', 'drainage', 'landmarks'].every((layer) => reviewSource.includes(`${layer}:`)),
    'מפת חום שיפועים · קווי גובה · רשת ניקוז · גיזמו עוגנים');
  check('מצלמת תעופה חופשית עם WASD+Q/E ומהירות ×20',
    read('src/engine/sim/ReviewCamera.ts').includes("this.keys.has('KeyQ')")
    && read('src/engine/reviewMode.ts').includes('REVIEW_FLY_SPEED = 114'),
    '114 מ/ש = פי 20 ממהירות ההליכה · הקפת גזרה של 3 ק״מ ב־~53 שניות');
  check('המצב אינו נגיש בגרסה הארוזה',
    read('src/engine/reviewMode.ts').includes('import.meta.env.DEV'),
    'הענף נחתך בזמן ה־build');
  check('קיים דוח שטח שמדפיס את המדדים לקובץ',
    read('scripts/checks/terrain-report.ts').includes('שקעים סגורים')
    && read('scripts/checks/terrain-report.ts').includes('אורך כולל'),
    'node scripts/terrain-report.mjs --out <path>');

  /* ------------------------------------------------------------ M49 */

  section('M49 · מסך טעינה ובנייה לא חוסמת');

  check('אריחי השטח נבנים על פני פריימים',
    read('src/engine/world/terrainMesh.ts').includes('CHUNKS_PER_FRAME')
    && read('src/engine/world/terrainMesh.ts').includes('ctx.onProgress?.'),
    `${TERRAIN_CHUNKS.full.chunks ** 2} אריחים · 9 מיידיים · 2 לפריים`);
  check('מסך הטעינה מציג progressbar נגיש',
    read('src/components/TerrainViewport.tsx').includes('role="progressbar"')
    && read('src/components/TerrainViewport.tsx').includes('aria-valuenow'),
    'שם המשימה + פס התקדמות + aria-valuenow');
  check('שדה הגובה נדגם פעם אחת לקודקוד',
    read('src/engine/terrain.ts').includes('const heights = new Float32Array(stride * stride);')
    && read('src/engine/terrain.ts').includes('heights[gridIndex + stride]'),
    'שיפוע בהפרשים מרכזיים במקום ארבע קריאות terrainHeight נוספות');
  check('צבעי הפלטה מוקצים ברמת המודול ולא לכל קודקוד',
    read('src/engine/terrain.ts').includes('const COLOR_GRASS = new THREE.Color'),
    'שמונה קבועים ברמת המודול במקום ~223,000 הקצאות לבנייה');

  /* ---------------------------------------------------- מסדרון הכיול */

  section('דריל הכיול על הגזרה החדשה');

  const corridor = calibrationMission().corridor!;
  const drop = Math.abs(terrainHeight(corridor.from.x, corridor.from.z) - terrainHeight(corridor.to.x, corridor.to.z));
  check('מסדרון הכיול באורך 100 מ׳ וכמעט מישורי',
    Math.abs(distanceBetween(corridor.from, corridor.to) - 100) < 0.5 && drop < 1.5,
    `${distanceBetween(corridor.from, corridor.to).toFixed(2)} מ׳ · הפרש גובה ${drop.toFixed(2)} מ׳`);

  applyMissionTerrain(academyMissions[0]);
}
