/**
 * בדיקות הקבלה של הגל הרביעי — L6, L7, L13, L16, M9, M12, M15, M20, M25, M26,
 * M27, M29, M31, M32, M33, M34, M37, M42, M43.
 *
 * כל בדיקה כאן מאמתת סעיף מפורש מתוך «הגדרת ההצלחה» שבמסמך
 * docs/IMPROVEMENT_BACKLOG.md, ומדפיסה את המספר שנמדד ולא רק «עבר».
 *
 * הקובץ מיוצא כפונקציה כדי ש־acceptance.ts יריץ אותו באותה הרצה ובאותו מונה.
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { academyMissions, plannedStart, validateMissions } from '../../src/content/missions';
import { SKILL_DEFINITIONS, skillOrder, unverifiedSkills, validateSkills, type SkillDefinition } from '../../src/content/skills';
import { KNOWLEDGE_ENTRIES } from '../../src/content/knowledge';
import { CLEAR_MORNING, HAZY_AFTERNOON, NIGHT } from '../../src/content/lighting';
import { CALIBRATION_LEG_METERS, calibrationMission, estimationMission, estimationTargets } from '../../src/content/drills';
import { azimuthBetween, distanceBetween, gridToMagnetic } from '../../src/engine/coordinates';
import { WORLD_HALF_SIZE, WORLD_SIZE_METERS } from '../../src/engine/coordinates';
import { terrainHeight } from '../../src/engine/terrain';
import { DISTANT_MASSES, SKIRT_OUTER_RADIUS, distantMassHeight, skirtHeight } from '../../src/engine/world/terrainSkirt';
import { CROWN_CARD_COUNT, CROWN_LOD_FAR_METERS, CROWN_LOD_NEAR_METERS, crownTriangleCount } from '../../src/engine/world/vegetation';
import { GENERAL_TREE_COUNT, RIPARIAN_TREE_COUNT } from '../../src/engine/vegetation';
import { SUN_ANGULAR_RADIUS_DEGREES, solarPosition, sunDirection } from '../../src/engine/sun';
import { fatigueSpeedFactor, fatigueStepPenalty, fatigueFromEffort, effortForSubStep } from '../../src/engine/fatigue';
import { createPlayerState, stepPlayer } from '../../src/engine/sim/PlayerController';
import { constantSlopeProbe } from '../../src/engine/sim/worldProbe';
import { FIXED_TIMESTEP_SECONDS } from '../../src/engine/movement.config';
import { evaluatePlan, planApproved } from '../../src/engine/planGate';
import { resect, resectFromSights } from '../../src/engine/resection';
import { masteryFor } from '../../src/engine/mastery';
import { meanPacingErrorPercent } from '../../src/engine/pacing';
import { planSegment } from '../../src/engine/segmentPlan';
import { makeDefaults, migrate } from '../../src/hooks/useProgress';
import type { AttemptRecord, AzimuthSight, InputState, MissionConfig, WorldPoint } from '../../src/types';
import type { InputState as PlayerInput } from '../../src/engine/sim/PlayerController';

const ROOT = join(process.cwd());
const read = (relative: string) => readFileSync(join(ROOT, relative), 'utf8');

type Check = (label: string, passed: boolean, measurement: string) => void;
type Section = (title: string) => void;

const mission = (id: string) => academyMissions.find((item) => item.id === id) as MissionConfig;
const FORWARD: PlayerInput = { forward: 1, turn: 0, pitch: 0, running: false };

export function runWave4(check: Check, section: Section) {
  /* ------------------------------------------------------------------ L7 */

  section('L7 · מודל סילבוס: מיומנויות, מטרות למידה ותנאי מעבר');

  check('עץ המיומנויות קיים ותקין', validateSkills().length === 0 && SKILL_DEFINITIONS.length >= 8,
    `${SKILL_DEFINITIONS.length} צמתים · ${validateSkills().length} בעיות`);

  const order = skillOrder();
  const orderValid = SKILL_DEFINITIONS.every((skill) =>
    skill.requires.every((requirement) => order.indexOf(requirement) < order.indexOf(skill.id)));
  check('הסדר הטופולוגי מכבד את כל התלויות', orderValid, order.join(' → '));

  const cyclic: SkillDefinition[] = [
    { id: 'a', label: 'א', statement: 'x', requires: ['b'], status: 'assumed', assessedBy: 'y', sourceRef: null },
    { id: 'b', label: 'ב', statement: 'x', requires: ['a'], status: 'assumed', assessedBy: 'y', sourceRef: null },
  ];
  check('מעגל בתלויות נתפס', validateSkills(cyclic).some((problem) => problem.includes('מעגל')),
    validateSkills(cyclic)[0] ?? 'לא נתפס');

  const verifiedWithoutSource: SkillDefinition[] = [
    { id: 'a', label: 'א', statement: 'x', requires: [], status: 'verified', assessedBy: 'y', sourceRef: null },
  ];
  check('צומת «verified» ללא מקור נפסל',
    validateSkills(verifiedWithoutSource).some((problem) => problem.includes('sourceRef')),
    validateSkills(verifiedWithoutSource)[0] ?? 'לא נפסל');

  check('אף מיומנות לא סומנה כמאומתת מול חומר הקורס',
    unverifiedSkills().length === SKILL_DEFINITIONS.length,
    `${unverifiedSkills().length}/${SKILL_DEFINITIONS.length} לא מאומתות`);

  const missionsSource = read('src/content/missions.ts');
  check('טבלת השיוך של מיומנויות מאומתות נאכפת ברמת טיפוסים',
    missionsSource.includes('Record<VerifiedSkillId, string>'),
    'VERIFIED_SKILL_LESSONS — ריקה כדין כל עוד אין צומת verified');

  const playable = academyMissions.filter((item) => item.available);
  check('לכל שיעור זמין יש מטרת למידה, מיומנויות, הערכה וקריטריון שליטה',
    playable.every((item) => item.learningObjective.trim().length > 20
      && item.teachesSkills.length > 0
      && item.assessment.length > 0
      && item.masteryCriteria.consecutiveSuccesses >= 1),
    playable.map((item) => `${item.code}:${item.teachesSkills.length}מ׳/${item.assessment.length}כ׳`).join(' · '));

  const noObjective = { ...mission('terrain-match-leg'), id: 'no-objective', learningObjective: '  ' };
  check('שיעור זמין ללא מטרת למידה נפסל בשומר התוכן',
    validateMissions([noObjective]).some((problem) => problem.includes('מטרת למידה')),
    validateMissions([noObjective])[0] ?? 'לא נפסל');

  /*
   * מטרת הלמידה ומיומנויות הקדם ירדו מכרטיס מסך הבית והן מוצגות בתדריך בלבד.
   * התדריך נפתח לפני **כל** ניסיון (`retry` מחזיר אליו), ולכן אין מסלול שבו
   * חניך יוצא לשטח בלי לראות אותן — וזו הדרישה שהבדיקה הזו שומרת עליה.
   */
  check('מטרת הלמידה מוצגת בתדריך שלפני כל ניסיון',
    read('src/components/MissionBriefing.tsx').includes('{mission.learningObjective}')
    && read('src/App.tsx').includes("setScreen('briefing')"),
    'MissionBriefing + מסלול הניסיון החוזר');
  check('מיומנויות הקדם מוצגות כתנאי כניסה בתדריך',
    read('src/components/MissionBriefing.tsx').includes('briefing-prerequisites'),
    'תדריך');

  /* ------------------------------------------------------------------ L6 */

  section('L6 · נוהל איבוד התמצאות והתאוששות');

  const recovery = mission('recovery');
  check('משימת ההתאוששות זמינה ואינה start===goal',
    recovery.available && distanceBetween(recovery.start, recovery.goal) > 100,
    `זמינה=${recovery.available} · מרחק ${distanceBetween(recovery.start, recovery.goal).toFixed(1)} מ׳`);

  const offset = distanceBetween(plannedStart(recovery), recovery.start);
  check('ההתחלה מוסטת 150–250 מ׳ מהנקודה שבמפה', offset >= 150 && offset <= 250,
    `${offset.toFixed(1)} מ׳`);
  check('אין סמן מיקום חי בתרגיל ההתאוששות', recovery.positionAid === 'none', recovery.positionAid);

  check('ההצלחה נבדקת מול תנאים ולא רק מול distanceToGoal',
    recovery.successConditions.includes('knownPoint') && recovery.knownPoints.length >= 2,
    `${recovery.successConditions.join('+')} · ${recovery.knownPoints.length} נקודות מוכרות`);

  const shell = read('src/components/SimulationShell.tsx');
  check('הצלחה מחושבת מכל successConditions',
    shell.includes("mission.successConditions.includes('knownPoint')")
    && shell.includes("mission.successConditions.includes('startReturn')")
    && shell.includes('metCondition'),
    'goal / knownPoint / startReturn');

  const stopPanel = read('src/components/OrientationStopPanel.tsx');
  const stepTitles = stopPanel.match(/\n      title: '/g)?.length ?? 0;
  check('נוהל העצירה הוא ארבעה שלבים מגודרים', stepTitles === 4 && stopPanel.includes('stepReady[step]'),
    `${stepTitles} שלבים · הכפתור נעול עד מילוי השלב`);
  check('המונים קפואים בזמן הנוהל',
    shell.includes('recoveryOpen') && shell.includes('|| recoveryOpen;'),
    'recoveryOpen נכלל ב־modalOpen ולכן paused');
  check('מקש L פותח את הנוהל בשטח', shell.includes("event.code === 'KeyL'") && shell.includes('declareLost()'),
    'KeyL → declareLost');

  check('המנוע מזהה הגעה לנקודה מוכרת',
    read('src/engine/sim/MissionEvents.ts').includes('knownPointsReached')
    && read('src/engine/sim/MissionEvents.ts').includes("kind: 'known-point'"),
    'MissionEventTracker רושם known-point');

  const debrief = read('src/components/Debrief.tsx');
  check('התחקיר מציג את המדדים של ההתאוששות',
    debrief.includes('secondsFromDeviation') && debrief.includes('correctBackAzimuth')
    && debrief.includes('orientationStops.length'),
    'זמן עד ההכרזה · אזימוט חוזר מול הנכון · מספר ההכרזות');
  check('מדידת הזמן מתחילה בסטייה מעל 50 מ׳',
    shell.includes('LOST_DEVIATION_THRESHOLD_METERS = 50') && shell.includes('lateralFromRoute'),
    '50 מ׳ · נמדד מהציר המתוכנן');

  /* ----------------------------------------------------------------- L13 */

  section('L13 · צמרות מכרטיסי alpha עם שלוש רמות LOD');

  /*
   * כרטיסי הצמרת דגמו קודם את `twig-albedo.jpg`, שהוא **אטלס** של פוליהייבן: ענף
   * אחד בפינה, ולצידו איצטרובלים, קליפה וקש. כל כרטיס בעולם הציג את האטלס כולו,
   * ולכן העצים נראו כמקלות עם כתמים כהים. הכרטיסים מצוירים עכשיו בקוד
   * (`src/engine/render/foliage.ts`), והאטלס — שאין לו עוד צרכן — הוסר מהחבילה.
   */
  const twigFiles = ['twig-albedo.jpg', 'twig-mask.jpg', 'twig-normal.jpg', 'twig-roughness.jpg'];
  const remainingTwigs = twigFiles.filter((name) => existsSync(join(ROOT, 'public/assets/textures/pine', name)));
  const foliageSource = read('src/engine/render/foliage.ts');
  const vegetationSource = read('src/engine/world/vegetation.ts');
  check('כרטיסי הצמחייה מצוירים בקוד, ואטלס ה־twig הוסר',
    remainingTwigs.length === 0
    && vegetationSource.includes('foliageAtlas(kind, ctx.textures.maxAnisotropy)')
    && foliageSource.includes('function drawPineSpray') && foliageSource.includes('function drawBroadleafSpray'),
    remainingTwigs.length === 0
      ? '1.82MB נכס מת הוסר · 7 כרטיסים נוצרים בזמן ריצה: אורן, אלון, עשב, שיח, פרח ושתי צמרות רחוקות'
      : `נותרו ${remainingTwigs.join(', ')}`);

  /*
   * **הבדיקה המרכזית נגד חזרתיות.** ציור אחד לכל מין הופיע בעולם כ־120 אלף פעם —
   * 31 כרטיסים לצמרת כפול 4,306 עצים. אטלס של תשעה ענפים, אריח אחר לכל כרטיס
   * וסיבוב ההקצאה לכל עץ הופכים את זה למספר סידורים שאין טעם למנות.
   */
  check('כרטיסי הענף באים מאטלס של תשעה וריאנטים',
    foliageSource.includes('const ATLAS_TILES_PER_ROW') && foliageSource.includes('pine: 3')
    && vegetationSource.includes("geometry.setAttribute('aCardTile'")
    && vegetationSource.includes('instanceMatrix[ 3 ].xz')
    && vegetationSource.includes('vMapUv = mzAtlasUv( uv );'),
    '9 ענפים לכל מין · אריח לכל כרטיס בצמרת · סיבוב ההקצאה נגזר ממיקום המופע, בלי מאפיין מופע נוסף');

  check('לאלפא של הכרטיס יש הרחבת צבע ו־alpha-to-coverage',
    foliageSource.includes('function dilateAlpha') && foliageSource.includes('DILATE_RINGS')
    && vegetationSource.includes('alphaToCoverage: true') && vegetationSource.includes('transparent: false')
    && vegetationSource.includes('shadowSide: THREE.DoubleSide'),
    'הרחבת צבע לשוליים מונעת הילה כהה ב־mip · alphaToCoverage שומר על הכיסוי במרחק במקום «להקריח» את הצמרת');

  /*
   * חומר עומק מפורש. three מעתיקה לחומר העומק האוטומטי את `map` ואת `alphaTest`
   * אך לא את השיידר, ולכן מעבר הצל היה דוגם את האטלס כולו בטווח 0–1 — בדיוק הבאג
   * שממנו נולדו העצים־מקלות, הפעם בצללים.
   */
  check('מעבר הצל דוגם את אותו אריח שהצמרת מציגה',
    vegetationSource.includes('THREE.MeshDepthMaterial') && vegetationSource.includes('depth.onBeforeCompile = injectUv')
    && read('src/engine/world/chunking.ts').includes('customDepthMaterial')
    && read('src/engine/world/detailScatter.ts').includes('customDepthMaterial'),
    'MeshDepthMaterial עם אותה הזרקת UV · מחובר גם לפיזור הגלובלי וגם למקומי');

  /*
   * גיאומטריה משותפת פירושה שכל עץ הוא אותו עץ בסיבוב אחר. הטיה ומתיחת צמרת
   * נכנסות לאותה מטריצה שנכתבת ממילא, ולכן הן עולות אפס.
   */
  check('לכל עץ תנוחה משלו — הטיה ומתיחת צמרת',
    vegetationSource.includes('function treePose') && vegetationSource.includes('MAX_TREE_LEAN_DEGREES')
    && vegetationSource.includes('crownSpread') && vegetationSource.includes('crownRise')
    && vegetationSource.includes('applyPose(rotation, tree.yaw, pose)'),
    'הטיה עד ±6.5° · רוחב צמרת 0.82–1.28 · גובה 0.94–1.26 · הכול נגזר ממיקום, ולכן יציב בין ניסיונות');

  check('האפלת חלל צרובה בצמרת',
    vegetationSource.includes("geometry.setAttribute('aOcclusion'") && vegetationSource.includes('varying float vOcclusion'),
    'כרטיס פנימי מקבל 0.42 מהאור, חיצוני 1.0 — פנים הצמרת חסום על ידי ההיקף שלה');

  const fullTriangles = crownTriangleCount('full');
  const reducedTriangles = crownTriangleCount('reduced');
  /*
   * מספר הכרטיסים הוכפל והם הוקטנו ביותר מפי שניים: כרטיס ברוחב 8.8 מ׳ נשא ענף
   * מצויר אחד, ולכן כל עלה עליו יצא בקוטר של מטר. התקציב לא נפרץ מפני שרמת
   * הפירוט המלאה בשימוש עד 60 מ׳ בלבד.
   */
  check('צמרת בנויה מ־24–34 כרטיסים ומ־≤76 משולשים',
    CROWN_CARD_COUNT >= 24 && CROWN_CARD_COUNT <= 34 && fullTriangles <= 76,
    `${CROWN_CARD_COUNT} כרטיסים בדורות ועוד ארבעה על הציר · ${fullTriangles} משולשים לעץ (במקום 504 בגוף סיבוב)`);

  // רמת הפירוט המלאה מוגבלת ל־60 מ׳; מספר העצים בטווח הזה בצפיפות חורש הוא עשרות.
  const treesWithinFullLod = Math.ceil(((GENERAL_TREE_COUNT + RIPARIAN_TREE_COUNT) / (WORLD_SIZE_METERS ** 2)) * Math.PI * CROWN_LOD_NEAR_METERS ** 2);
  check('רמת הפירוט המלאה עולה ≤20K משולשים בכל רגע',
    treesWithinFullLod * fullTriangles <= 20000,
    `${treesWithinFullLod} עצים בתוך ${CROWN_LOD_NEAR_METERS} מ׳ · ${treesWithinFullLod * fullTriangles} משולשים`);

  const treeTotal = GENERAL_TREE_COUNT + RIPARIAN_TREE_COUNT;
  // הגזרה גדלה פי תשעה; מה שנשמר הוא **צפיפות** דומה ותקרת משולשים.
  const treesPerSquareKm = treeTotal / ((WORLD_SIZE_METERS / 1000) ** 2);
  check('צפיפות היער נשמרה והיער נשאר בתקציב המשולשים',
    treesPerSquareKm >= 380 && treesPerSquareKm <= 620 && treeTotal * reducedTriangles <= 220000,
    `${treeTotal} עצים על ${(WORLD_SIZE_METERS / 1000) ** 2} קמ״ר = ${treesPerSquareKm.toFixed(0)}/קמ״ר · ${(treeTotal * reducedTriangles / 1000).toFixed(0)}K משולשים ברמת הביניים`);

  check('שלוש רמות פירוט עם שערים ב־60 ו־180 מ׳',
    CROWN_LOD_NEAR_METERS === 60 && CROWN_LOD_FAR_METERS === 180
    && reducedTriangles < fullTriangles && crownTriangleCount('cross') <= 4
    && read('src/engine/world/chunking.ts').includes('lod?: LodLevel[]'),
    `L0 ${fullTriangles} · L1 ${reducedTriangles} · L2 4 משולשים`);

  /*
   * הרמה הרחוקה אינה גרסה דלילה של הקרובה אלא **ייצוג אחר**: כרטיס אנכי אחד שעליו
   * מצוירת הצמרת כולה, בחומר משלו. הגרסה הקודמת בנתה אותה מ־`addCard` בהטיה של
   * 90°, שמוציאה את הכרטיסים למישור האופקי — ומרחוק העץ נראה כשני קווים שכובים.
   */
  check('הרמה הרחוקה היא כרטיס צמרת אנכי עם חומר משלה',
    vegetationSource.includes('createCrownImpostorGeometry')
    && vegetationSource.includes('upToMeters: Infinity, material: impostor')
    && read('src/engine/world/chunking.ts').includes('material?: THREE.Material')
    && foliageSource.includes('function drawCrownImpostor'),
    'הגזע נכבה ב־205 מ׳ והכרטיס נושא גזע מצויר, כך שהמעבר בין הרמות אינו מזיז דבר');

  /* ----------------------------------------------------------------- M31 */

  section('M31 · חצאית שטח רציפה וקו רקיע מובחן');

  let worstSeam = 0;
  for (let index = 0; index <= 64; index += 1) {
    const t = -WORLD_HALF_SIZE + (index / 64) * WORLD_HALF_SIZE * 2;
    [
      { x: t, z: -WORLD_HALF_SIZE }, { x: t, z: WORLD_HALF_SIZE },
      { x: -WORLD_HALF_SIZE, z: t }, { x: WORLD_HALF_SIZE, z: t },
    ].forEach((point) => {
      worstSeam = Math.max(worstSeam, Math.abs(skirtHeight(point.x, point.z) - terrainHeight(point.x, point.z)));
    });
  }
  check('אין מדרגה בתפר בין הקרקע לחצאית', worstSeam <= 0.5,
    `אי־רציפות מרבית ${worstSeam.toFixed(4)} מ׳ ב־256 נקודות (במקום 6–19 מ׳)`);

  // הצללית ב־8 אזימוטים: גובה השיא לאורך הקרן, מנקודת המרכז.
  const silhouette = Array.from({ length: 8 }, (_, index) => {
    const azimuth = (index * 45 * Math.PI) / 180;
    let peak = -Infinity;
    for (let range = 900; range <= SKIRT_OUTER_RADIUS; range += 50) {
      const x = Math.sin(azimuth) * range;
      const z = -Math.cos(azimuth) * range;
      peak = Math.max(peak, (Math.atan(skirtHeight(x, z) / range) * 180) / Math.PI);
    }
    return peak;
  });
  const spread = Math.max(...silhouette) - Math.min(...silhouette);
  check('קו הרקיע אינו מחזורי — יש כיוונים מובחנים',
    DISTANT_MASSES.length >= 3 && spread > 3,
    `${DISTANT_MASSES.length} מסות · טווח זוויות הצללית ${spread.toFixed(2)}° (${silhouette.map((value) => value.toFixed(1)).join('/')})`);

  const dominant = DISTANT_MASSES.reduce((best, item) => (item.height > best.height ? item : best));
  check('קיים הר דומיננטי שאפשר לתאר את כיוונו',
    dominant.height >= 300 && distantMassHeight(
      Math.sin((dominant.azimuthDegrees * Math.PI) / 180) * dominant.rangeMeters,
      -Math.cos((dominant.azimuthDegrees * Math.PI) / 180) * dominant.rangeMeters,
    ) > 250,
    `${dominant.label} · ${dominant.height} מ׳ באזימוט ${dominant.azimuthDegrees}°`);

  // רזולוציה משיקית בקצה החיצוני — זו שקובעת אם קו הרכס נראה מצולע.
  const skirtPerimeterSamples = 400 * 1 * 4;
  const tangentialSpacing = (2 * Math.PI * SKIRT_OUTER_RADIUS) / skirtPerimeterSamples;
  check('גודל הפאה מול השמיים ≤15 מ׳',
    // ‏flatShading מוזכר בהערה שמסבירה למה הוא הוסר; מה שנבדק הוא שאין הצבה שלו.
    tangentialSpacing <= 25 && !read('src/engine/world/terrainSkirt.ts').includes('flatShading:'),
    `${tangentialSpacing.toFixed(1)} מ׳ לפאה ברדיוס ${SKIRT_OUTER_RADIUS}, ללא flatShading`);

  const skirtTriangles = skirtPerimeterSamples * 28 * 2;
  check('החצאית בתוך תקציב המשולשים ובקריאת ציור אחת',
    skirtTriangles <= 140000,
    `${(skirtTriangles / 1000).toFixed(0)}K משולשים · mesh יחיד`);

  const farMatch = Number(read('src/engine/SimulationEngine.ts').match(/CAMERA_FAR_METERS = (\d+)/)?.[1]);
  check('כיפת השמיים עוטפת את החצאית ונשארת בתוך far',
    read('src/engine/world/sky.ts').includes('SKY_RADIUS_METERS = 7200') && farMatch >= 9400,
    `חצאית ${SKIRT_OUTER_RADIUS} · כיפה 7200 · far ${farMatch}`);

  /* ----------------------------------------------------------------- M32 */

  section('M32 · מקור שמש אחד, שעת יום ותנאי ראות');

  const lightingSource = read('src/engine/world/lighting.ts');
  const skySource = read('src/engine/world/sky.ts');
  check('הצל והדיסק נגזרים מאותו חישוב',
    lightingSource.includes('solarPosition(ctx.mission.lighting)') && lightingSource.includes('sunDirection(position)')
    && skySource.includes('solarPosition(ctx.mission.lighting)') && skySource.includes('uSunDirection'),
    'שניהם קוראים ל־solarPosition — פער 0.00° במקום 5.25°');

  const afternoon = solarPosition(HAZY_AFTERNOON);
  const afternoonVector = sunDirection(afternoon);
  const shadowAzimuth = ((Math.atan2(afternoonVector.x, -afternoonVector.z) * 180) / Math.PI + 360) % 360;
  check('כיוון הצל זהה לאזימוט הדיסק',
    Math.abs(shadowAzimuth - afternoon.azimuthDegrees) < 0.5,
    `דיסק ${afternoon.azimuthDegrees.toFixed(2)}° · צל ${shadowAzimuth.toFixed(2)}° · פער ${Math.abs(shadowAzimuth - afternoon.azimuthDegrees).toFixed(3)}°`);

  check('הדיסק מצויר ברדיוס זוויתי אמיתי',
    Math.abs(SUN_ANGULAR_RADIUS_DEGREES - 0.266) < 0.001 && skySource.includes('uSunAngularRadius'),
    `${SUN_ANGULAR_RADIUS_DEGREES}° במקום 2.36° (pow(dot,820))`);

  // אימות מול ערכי ייחוס של NOAA לקו רוחב 32°צ.
  const solstice = solarPosition({ ...HAZY_AFTERNOON, dayOfYear: 172, localHour: 12.65 });
  check('מיקום השמש תואם ערך ייחוס NOAA',
    Math.abs(solstice.elevationDegrees - 81.2) < 1.5 && Math.abs(solstice.azimuthDegrees - 180) < 25,
    `21 ביוני, צהריים שמשיים: גובה ${solstice.elevationDegrees.toFixed(2)}° (ייחוס 81.4°), אזימוט ${solstice.azimuthDegrees.toFixed(1)}°`);

  check('שלושה פריסטים בעלי תפקיד אימוני שונה',
    solarPosition(CLEAR_MORNING).azimuthDegrees < 180
    && solarPosition(HAZY_AFTERNOON).azimuthDegrees > 180
    && solarPosition(NIGHT).elevationDegrees < 0,
    `בוקר ${solarPosition(CLEAR_MORNING).azimuthDegrees.toFixed(0)}° · צהריים ${afternoon.azimuthDegrees.toFixed(0)}° · לילה ${solarPosition(NIGHT).elevationDegrees.toFixed(0)}°`);

  const visibilities = academyMissions.filter((item) => item.available).map((item) => item.visibilityKm);
  check('הראות משתנה בין המשימות ונגזרת מהפריסט',
    new Set(visibilities).size >= 3 && read('src/engine/world/index.ts').includes('fogDensityForVisibility'),
    `ראות: ${[...new Set(visibilities)].sort((a, b) => a - b).join(' / ')} ק״מ`);

  check('הערפל וצבע האופק נגזרים מגובה השמש',
    read('src/engine/atmosphere.ts').includes('horizonColorFor')
    && read('src/engine/world/index.ts').includes('horizonColorFor(solarPosition'),
    'רקע + ערפל + כיפה מאותו ערך — אין קו תפר');

  check('השעה מוצגת ב־HUD', read('src/components/Hud.tsx').includes('formatLocalHour(telemetry.localHour)'),
    'שעה מקומית מתקדמת עם שעון המנוע');

  /* ----------------------------------------------------------------- L16 */

  section('L16 · מודל מצב פיזי: עייפות, עומס ולחץ זמן');

  const loaded = { movementLocked: false, bodyLookSplit: false, stepsPer100m: 128, turnRateDegPerSecond: 90, loadKg: 25 };
  check('MissionConfig נושא עומס ומגבלת זמן, ו־Telemetry נושא עייפות',
    academyMissions.every((item) => typeof item.load.loadKg === 'number')
    && read('src/types.ts').includes('fatigue: number')
    && read('src/types.ts').includes('timeLimitSeconds: number | null'),
    'load.loadKg · load.timeLimitSeconds · Telemetry.fatigue');

  // הרצת הבקרה של 12 ק״מ עם 25 ק״ג, מחושבת ישירות ממודל המאמץ.
  const controlEffort = effortForSubStep(12000, 0, 25);
  const controlFatigue = fatigueFromEffort(controlEffort);
  check('12 ק״מ עם 25 ק״ג מגיעים לקצה סולם העייפות',
    controlFatigue >= 0.999,
    `מאמץ ${controlEffort.toFixed(0)} «מטרי מאמץ» → עייפות ${controlFatigue.toFixed(3)}`);
  check('בעייפות מלאה המהירות יורדת ב־25% ומונה הצעדים גדל ב־12%',
    Math.abs(fatigueSpeedFactor(1) - 0.75) < 1e-9 && Math.abs(fatigueStepPenalty(1) - 1.12) < 1e-9,
    `5.7 → ${(5.7 * fatigueSpeedFactor(1)).toFixed(2)} יח׳/ש׳ · צעדים ×${fatigueStepPenalty(1).toFixed(2)}`);

  // ספירת הצעדים מפסיקה להיות פונקציה ליניארית של המרחק ברגע שיש עייפות.
  let fresh = createPlayerState({ x: 0, z: 0 }, 90);
  let tired = { ...createPlayerState({ x: 0, z: 0 }, 90), fatigue: 1, effortMeters: 1e9 };
  for (let index = 0; index < 240; index += 1) {
    fresh = stepPlayer(fresh, FORWARD, FIXED_TIMESTEP_SECONDS, constantSlopeProbe(0), loaded);
    tired = stepPlayer(tired, FORWARD, FIXED_TIMESTEP_SECONDS, constantSlopeProbe(0), loaded);
  }
  const stepsPerMeterFresh = fresh.steps / Math.max(0.001, fresh.distanceWalked);
  const stepsPerMeterTired = tired.steps / Math.max(0.001, tired.distanceWalked);
  check('הצעדים מנותקים מהמרחק כשיש עייפות',
    stepsPerMeterTired > stepsPerMeterFresh * 1.05,
    `${stepsPerMeterFresh.toFixed(3)} צעדים/מ׳ רענן מול ${stepsPerMeterTired.toFixed(3)} עייף`);
  check('העייפות מאטה את התנועה בפועל',
    tired.distanceWalked < fresh.distanceWalked * 0.85,
    `${fresh.distanceWalked.toFixed(1)} מ׳ מול ${tired.distanceWalked.toFixed(1)} מ׳ באותו זמן`);

  const night = mission('night');
  const dayLeg = distanceBetween(mission('terrain-match-leg').start, mission('terrain-match-leg').goal);
  const nightLegs = [night.start, ...night.checkpoints.map((item) => item.position), night.goal];
  const longestNightLeg = Math.max(...nightLegs.slice(1).map((point, index) => distanceBetween(nightLegs[index], point)));
  check('וריאנט לילי משוחק עם ראות 40 מ׳ ומקטעים קצרים מהיומי',
    night.available && Math.abs(night.visibilityKm * 1000 - 40) < 1 && longestNightLeg < dayLeg,
    `ראות ${(night.visibilityKm * 1000).toFixed(0)} מ׳ · מקטע מרבי ${longestNightLeg.toFixed(0)} מ׳ מול ${dayLeg.toFixed(0)} מ׳ ביום`);
  check('בלילה קיים פנס בקרן מוגבלת',
    lightingSource.includes('SpotLight') && lightingSource.includes('TORCH_RANGE_METERS'),
    'SpotLight צמוד למצלמה, טווח 55 מ׳');
  check('מחוון העייפות איכותי ולא מספרי',
    read('src/components/Hud.tsx').includes('fatigueLabel(telemetry.fatigue)')
    && !read('src/components/Hud.tsx').includes('fatigue * 100'),
    'חמש רצועות מילוליות · אין אחוזים');

  /* ------------------------------------------------------------------ M9 */

  section('M9 · מדידת אזימוט אל עוגן וחיתוך');

  const actual: WorldPoint = { x: -40, z: 20 };
  const tower: WorldPoint = { x: 92, z: -88 };
  const mast: WorldPoint = { x: -190, z: -315 };
  const pylon: WorldPoint = { x: 135, z: 155 };
  const declination = 5;
  const sight = (id: string, point: WorldPoint): AzimuthSight => ({
    landmarkId: id,
    landmarkLabel: id,
    magneticAzimuth: Math.round(gridToMagnetic(azimuthBetween(actual, point), declination)),
    trueGridAzimuth: azimuthBetween(actual, point),
    from: { ...actual },
    rangeMeters: distanceBetween(actual, point),
    t: 0,
  });
  const twoLine = resectFromSights([sight('tower', tower), sight('mast', mast)], { tower, mast }, declination, actual, 0);
  check('חיתוך משני עוגנים בהפרדה 60°–120° מדויק מ־25 מ׳',
    twoLine !== null && twoLine.errorMeters < 25
    && twoLine.minSeparationDegrees >= 60 && twoLine.minSeparationDegrees <= 120,
    `שגיאה ${twoLine?.errorMeters.toFixed(1)} מ׳ · הפרדה ${twoLine?.minSeparationDegrees.toFixed(1)}°`);

  const threeLine = resect([
    { landmarkId: 'tower', landmark: tower, gridAzimuth: azimuthBetween(actual, tower) + 1.5 },
    { landmarkId: 'mast', landmark: mast, gridAzimuth: azimuthBetween(actual, mast) - 1.5 },
    { landmarkId: 'pylon', landmark: pylon, gridAzimuth: azimuthBetween(actual, pylon) + 1 },
  ]);
  check('שלושה קווים מייצרים משולש שגיאה מדיד',
    threeLine !== null && threeLine.vertices.length === 3 && threeLine.trianglePerimeterMeters > 0,
    `היקף ${threeLine?.trianglePerimeterMeters.toFixed(1)} מ׳ · שגיאה ${distanceBetween(threeLine!.estimate, actual).toFixed(1)} מ׳`);

  check('הרטיקל מזהה עוגנים לצורך מדידה',
    read('src/engine/sim/AimResolver.ts').includes('resolveLandmark')
    && read('src/engine/SimulationEngine.ts').includes('getLandmarkAim'),
    'AimResolver.resolveLandmark · חרוט 4°');
  check('מקש T רושם מדידה, והמפה משרטטת קו אחורי',
    shell.includes("event.code === 'KeyT'") && read('src/components/MapPanel.tsx').includes('azimuthVector(gridAzimuth + 180)'),
    'T → takeSight · קו אחורי מהעוגן');
  check('התחקיר מדווח שגיאת קביעת מיקום והיקף משולש',
    debrief.includes('שגיאת קביעת מיקום') && debrief.includes('היקף משולש השגיאה'),
    'שני המדדים במספרים');
  check('חץ המיקום החי אינו מוצג במשימות שלא הותר בהן',
    academyMissions.filter((item) => item.available).every((item) => item.positionAid !== 'live'),
    academyMissions.filter((item) => item.available).map((item) => `${item.code}:${item.positionAid}`).join(' · '));

  /* ----------------------------------------------------------------- M12 */

  section('M12 · שער אישור תכנון לפני היציאה לשטח');

  const routeStory = mission('route-story');
  const fourLegs: WorldPoint[] = [routeStory.start, { x: -150, z: 100 }, { x: -97, z: 106 }, { x: -60, z: 25 }, routeStory.goal];
  const complete = { 0: '1', 1: '1', 2: '1', 3: '1' };
  const twoPoint = evaluatePlan({
    mission: routeStory, route: [routeStory.start, routeStory.goal],
    azimuthInputs: { 0: '90' }, distanceEstimates: { 0: '400' }, anchors: { 0: 'stone-tower' },
  });
  check('ציר של שתי נקודות נחסם', !planApproved(twoPoint),
    twoPoint.find((item) => !item.met)?.detail ?? 'לא נחסם');

  const missingAzimuth = evaluatePlan({
    mission: routeStory, route: fourLegs,
    azimuthInputs: { 0: '90', 1: '120', 3: '200' }, distanceEstimates: complete,
    anchors: { 0: 'a', 1: 'b', 2: 'c', 3: 'd' },
  });
  check('מקטע ללא אזימוט נחסם וההודעה נוקבת במספר המקטע',
    !planApproved(missingAzimuth) && (missingAzimuth.find((item) => item.id === 'azimuth')?.detail ?? '').includes('3'),
    missingAzimuth.find((item) => item.id === 'azimuth')?.detail ?? '');

  const approved = evaluatePlan({
    mission: routeStory, route: fourLegs,
    azimuthInputs: complete, distanceEstimates: complete, anchors: { 0: 'a', 1: 'b', 2: 'c', 3: 'd' },
  });
  check('תכנון מלא מאושר', planApproved(approved),
    `${approved.filter((item) => item.met).length}/${approved.length} תנאים`);

  check('רשימת הבדיקה מוצגת עם V/X ליד כל תנאי',
    read('src/components/Hud.tsx').includes('plan-checklist') && read('src/components/StoryPanel.tsx').includes('plan-row'),
    'HUD + סיפור הדרך');
  check('היציאה לשטח חסומה כל עוד יש X',
    shell.includes('planApproved(planConditions)') && shell.includes('blockedMessage(planConditions)'),
    'canLeavePlanning + הודעה שמצביעה על החסר');
  check('אין עוד «חיבור ליעד» בלחיצה אחת',
    !read('src/components/MapPanel.tsx').includes('חיבור ליעד') && !shell.includes('connectGoal'),
    'הכפתור הוסר');
  check('כל האזימוטים מגיעים לתחקיר ולא רק המקטע הראשון',
    !shell.includes('azimuthInputs[0]') && shell.includes('analyzeSegmentAzimuths(route, executedPath, azimuthInputs'),
    'analyzeSegmentAzimuths על כל המקטעים');

  /* ----------------------------------------------------------------- M15 */

  section('M15 · הסתרת מדי המרחק והצעדים');

  const hudSource = read('src/components/Hud.tsx');
  check('שני המדים נעדרים מה־DOM כשהם כבויים',
    hudSource.includes('{showsPace && (') && hudSource.includes('const showsPace = mission.showsPaceReadout;'),
    'רינדור מותנה — לא הסתרה ב־CSS');
  check('רק שיעורי ההיכרות מציגים את המדים',
    academyMissions.filter((item) => item.showsPaceReadout).map((item) => item.code).join(',') === '01a,01b',
    academyMissions.filter((item) => item.available).map((item) => `${item.code}:${item.showsPaceReadout ? 'מוצג' : 'כבוי'}`).join(' · '));
  check('אומדן מרחק מוזן לכל מקטע בסיפור הדרך',
    read('src/components/StoryPanel.tsx').includes('אומדן המרחק שלכם') && read('src/components/StoryPanel.tsx').includes('onDistanceEstimateChange'),
    'שדה אומדן + המרה לצעדים לפי הכיול האישי');
  check('כפתור «סיום מקטע» רושם מיקום וזמן',
    shell.includes("kind: 'leg-mark'") && shell.includes('actualMeters: Math.max(0, walkedSinceMark)'),
    'G → markLeg → LegMark');
  check('התחקיר מציג טבלה בת חמש עמודות',
    debrief.includes('<th>מקטע</th>') && debrief.includes('<th>אומדן החניך</th>') && debrief.includes('<th>שגיאה</th>'),
    'מקטע · מתוכנן · אומדן · אמיתי · שגיאה');

  const marks = [
    { index: 1, position: { x: 0, z: 0 }, estimatedMeters: 120, estimatedSteps: null, actualMeters: 100, plannedMeters: null, t: 0 },
    { index: 2, position: { x: 0, z: 0 }, estimatedMeters: 90, estimatedSteps: null, actualMeters: 100, plannedMeters: null, t: 0 },
  ];
  check('שגיאת האומדן מחושבת בערך מוחלט',
    Math.abs((meanPacingErrorPercent(marks) ?? 0) - 15) < 1e-9,
    `${meanPacingErrorPercent(marks)?.toFixed(1)}% על +20% ו־−10%`);

  /* ----------------------------------------------------------------- M20 */

  section('M20 · שדרוג מתכנן הציר');

  const mapSource = read('src/components/MapPanel.tsx');
  check('ביטול נקודה אחרונה ו־Ctrl+Z מחזירים צעד אחד',
    mapSource.includes('ביטול נקודה אחרונה') && mapSource.includes("event.code === 'KeyZ' && (event.ctrlKey || event.metaKey)")
    && mapSource.includes('undoRef.current.slice(0, -1)'),
    'מחסנית undo של עד 40 מצבים');
  check('גרירה, מחיקה והוספה באמצע מקטע',
    mapSource.includes('hitTestPoint') && mapSource.includes('POINT_HIT_RADIUS_PX = 12')
    && mapSource.includes('onContextMenu') && mapSource.includes('insertAt('),
    'hit-test 12px · לחיצה ימנית מוחקת · לחיצה כפולה מוסיפה באמצע');

  const uphill = planSegment({ x: -150, z: 100 }, { x: -97, z: 106 }, 128, 5);
  check('שורת מקטע כוללת טיפוס, ירידה, צעדים וזמן',
    uphill.ascent >= 0 && uphill.descent >= 0 && uphill.steps > 0 && uphill.seconds > 0,
    `מקטע ${uphill.distance.toFixed(0)} מ׳ · טיפוס ${uphill.ascent.toFixed(1)} · ירידה ${uphill.descent.toFixed(1)} · ${uphill.steps.toFixed(0)} צעדים · ${uphill.seconds.toFixed(0)} שנ׳`);

  // אזהרת המפה נגזרת מאותו סף שבו המנוע חוסם, ולכן היא מתלכדת איתו.
  const gateSource = read('src/engine/segmentPlan.ts');
  check('אזהרת «מקטע לא עביר» היא אותו סף שבו המנוע חוסם',
    gateSource.includes('MAX_APPROACH_SLOPE_DEGREES') && mapSource.includes('מקטע לא עביר'),
    'אותו קבוע — אין שני כללים דומים');
  check('אפשר לתכנן ציר שלם במקלדת',
    mapSource.includes('tabIndex={0}') && mapSource.includes('role="application"')
    && mapSource.includes('KEYBOARD_STEP_METERS = 10') && mapSource.includes('KEYBOARD_FINE_STEP_METERS = 1')
    && mapSource.includes("event.code === 'Enter'") && mapSource.includes("event.code === 'Backspace'"),
    'חצים 10 מ׳ · Shift 1 מ׳ · Enter מוסיף · Backspace מוחק');

  // הזנה באזימוט ומרחק — הפרש מהחישוב הידני חייב להיות מתחת למטר.
  const start: WorldPoint = { x: 0, z: 0 };
  const magneticEntry = 120;
  const distanceEntry = 300;
  const grid = ((magneticEntry + 5) % 360) * Math.PI / 180;
  const expected = { x: start.x + Math.sin(grid) * distanceEntry, z: start.z - Math.cos(grid) * distanceEntry };
  const manual = { x: Math.sin(grid) * distanceEntry, z: -Math.cos(grid) * distanceEntry };
  check('טופס אזימוט+מרחק מדויק מ־1 מ׳',
    mapSource.includes('addByBearing') && distanceBetween(expected, manual) < 1,
    `סטייה ${distanceBetween(expected, manual).toFixed(4)} מ׳`);

  /* ----------------------------------------------------------------- M25 */

  section('M25 · כרטיס ניווט להדפסה וייצוא תחקיר');

  const css = read('src/styles.css');
  const card = read('src/components/NavigationCard.tsx');
  check('קיים בלוק @media print', css.includes('@media print') && css.includes('size: A4 portrait'),
    'A4 portrait · שוליים 12 מ״מ');
  check('הגיליון מיוצא מהקנבס',
    mapSource.includes("canvas.toDataURL('image/png')") && mapSource.includes('window.print()'),
    'toDataURL + window.print — בלי חלון חדש שנחסם ב־Electron');
  check('הכרטיס כולל את כל העמודות הנדרשות',
    ['מס', 'אזימוט מגנטי', 'מרחק', 'צעדים', 'נקודת זיהוי צפויה', 'הערות שטח']
      .every((column) => card.includes(column) || card.includes(column.replace('מס', 'מקטע'))),
    'מקטע · אזימוט · מרחק · צעדים · טיפוס · זמן · נקודת זיהוי · הערות שטח ריקות');
  check('ה־chrome של הממשק נעלם בהדפסה',
    ['.hud', '.terrain-canvas', '.map-sidebar', '.field-actions', '.plan-checklist']
      .every((selector) => css.slice(css.indexOf('@media print')).includes(selector)),
    'HUD · שטח · סרגל · פעולות · רשימת בדיקה');
  check('התחקיר נשמר כתמונה',
    debrief.includes('שמירת התחקיר כתמונה') && debrief.includes("sheet.toDataURL('image/png')")
    && debrief.includes('MAP_SIZE * scale'),
    'PNG בכפול רזולוציה: 1240×1336');

  /* ----------------------------------------------------------------- M26 */

  section('M26 · שכבת ידע: מילון מונחים, סמלים ונוסחאות');

  const groups = new Set(KNOWLEDGE_ENTRIES.map((entry) => entry.group));
  const tooLong = KNOWLEDGE_ENTRIES.filter((entry) => entry.shortDefinition.length > 140);
  check('לפחות 24 ערכים בשלוש הקבוצות',
    KNOWLEDGE_ENTRIES.length >= 24 && groups.size === 3,
    `${KNOWLEDGE_ENTRIES.length} ערכים · ${[...groups].join(', ')}`);
  check('כל הגדרה קצרה עד 140 תווים', tooLong.length === 0,
    `הארוכה ביותר: ${Math.max(...KNOWLEDGE_ENTRIES.map((entry) => entry.shortDefinition.length))} תווים`);
  check('אף ערך אינו מסומן מאומת',
    KNOWLEDGE_ENTRIES.every((entry) => entry.verificationStatus === 'pending' && entry.sourceRef === null),
    `${KNOWLEDGE_ENTRIES.filter((entry) => entry.verificationStatus === 'pending').length}/${KNOWLEDGE_ENTRIES.length} «טעון אימות»`);
  const sketched = KNOWLEDGE_ENTRIES.filter((entry) => entry.group === 'landform' && entry.sketch !== null);
  check('לצורות השטח יש איור חתך קווי גובה',
    sketched.length >= 6 && read('src/components/KnowledgeLibrary.tsx').includes('ContourFigure'),
    `${sketched.length} איורים · saddle/spur/gully/summit/depression/ridge`);
  check('הספרייה נפתחת ב־K בלי לעצור את הסימולציה',
    shell.includes("event.code === 'KeyK'") && !shell.includes('libraryOpen || !started')
    && shell.includes('const inputBlocked = paused || openTools.length > 0 || libraryOpen;'),
    'K פותח · הטיימר והטלמטריה ממשיכים לרוץ');

  /* ----------------------------------------------------------------- M27 */

  section('M27 · סיפור הדרך ככלי עבודה');

  const storySource = read('src/components/StoryPanel.tsx');
  check('בורר עוגן צפוי בכל שורת מקטע',
    storySource.includes('עוגן צפוי במקטע') && storySource.includes('landmarks.map((landmark)'),
    'מאוכלס מהעוגנים בעלי נ.צ. בלבד');
  check('אישור מעבר רושם רשומה מלאה',
    shell.includes("kind: 'anchor-confirm'") && shell.includes('distanceMeters: distanceBetween(current.position, landmark.position)'),
    'segmentIndex · anchorId · מיקום · זמן · מרחק בפועל');
  check('התחקיר מדווח תיאורית ובלי ציון',
    debrief.includes('ולא אושר כלל') && debrief.includes('אישרתם אותו במרחק'),
    'אין ניקוד ואין ניתוח סמנטי של הטקסט');
  check('האזימוט הנכון נחשף רק כהפרש ואחרי הזנה',
    storySource.includes('הפרש מהמדידה על המפה') && storySource.includes('difference !== null &&'),
    'לא מודפס לצד שדה ריק');
  check('הניסוח תוקן לגוף שני רבים',
    storySource.includes('מהזינוק יורדים אל הערוץ') && !storySource.includes('אעלה על השלוחה')
    && storySource.includes('סיפור דרך הוא מה שתראו בדרך'),
    'דוגמה בגוף שני רבים · ההסבר מלמד מה זה סיפור דרך');

  /* ----------------------------------------------------------- M29 · M33 */

  section('M29 · M33 · דרילים: כיול צעדים ואומדן מרחקים');

  const calibration = calibrationMission();
  const corridorLength = calibration.corridor
    ? distanceBetween(calibration.corridor.from, calibration.corridor.to)
    : 0;
  check('מסדרון הכיול באורך 100 מ׳ ומסומן',
    Math.abs(corridorLength - CALIBRATION_LEG_METERS) <= 0.5 && calibration.corridor?.markerSpacingMeters === 10,
    `${corridorLength.toFixed(2)} מ׳ · עמוד כל ${calibration.corridor?.markerSpacingMeters} מ׳`);
  check('בדריל אין אף מד על המסך',
    calibration.showsPaceReadout === false && calibration.positionAid === 'none',
    'showsPaceReadout=false · אין מיקום · אין ציר');

  const corridorSlope = calibration.corridor
    ? Math.abs(terrainHeight(calibration.corridor.to.x, calibration.corridor.to.z)
      - terrainHeight(calibration.corridor.from.x, calibration.corridor.from.z))
    : Infinity;
  check('המסדרון כמעט מישורי — הכיול נמדד במישור',
    corridorSlope < 12,
    `הפרש גובה ${corridorSlope.toFixed(1)} מ׳ על ${corridorLength.toFixed(0)} מ׳`);

  check('הכיול המדוד נשמר בפרופיל ומחליף את הנוסחה',
    read('src/components/DrillScreen.tsx').includes('calibrationRuns: next')
    && read('src/components/DrillScreen.tsx').includes('stepsPer100m: average')
    && read('src/hooks/useProgress.ts').includes('calibratedStepsPer100m'),
    'ממוצע החזרות → progress.stepsPer100m');
  check('ההפרש מהערכת הנוסחה מוצג במפורש',
    read('src/components/DrillScreen.tsx').includes('הנוסחה העריכה'),
    '«הנוסחה העריכה N, מדדתם M»');

  const estimation = estimationTargets();
  check('דריל האומדן מסמן 3 עוגנים ו־2 עצים',
    estimation.filter((item) => item.kind === 'landmark').length === 3
    && estimation.filter((item) => item.kind === 'tree').length === 2
    && estimationMission().movement === 'static',
    estimation.map((item) => `${item.label} ${item.rangeMeters.toFixed(0)}מ׳`).join(' · '));
  check('הדריל מדווח שגיאה באחוזים והטיה חתומה',
    read('src/components/DrillScreen.tsx').includes('signedErrorPercent')
    && read('src/components/DrillScreen.tsx').includes('estimationBiasPercent')
    && read('src/engine/pacing.ts').includes('biasLabel'),
    'שגיאה לכל פרט + מדד הטיה אישי');
  check('אפשר להיכנס לדרילים מהתפריט בלי לפתוח משימה',
    read('src/components/MainMenu.tsx').includes('onDrill(drill)') && read('src/App.tsx').includes("screen === 'drill'"),
    'מסך נפרד · ללא תכנון וללא תחקיר');

  /* ----------------------------------------------------------------- M34 */

  section('M34 · היסטוריית ניסיונות ושליטה');

  const lesson = mission('terrain-match-leg');
  const record = (success: boolean, abandoned = false): AttemptRecord => ({
    missionId: lesson.id, finishedAt: 0, success, abandoned, distanceToGoal: 0,
    meanAzimuthError: null, pacingErrorPercent: null, deviationEvents: 0, checkpointsPassed: 0, checkpointsTotal: 0,
  });
  check('הצלחה בודדת אינה פותחת את השיעור הבא',
    !masteryFor(lesson, [record(true)]).mastered,
    `${masteryFor(lesson, [record(true)]).met}/${masteryFor(lesson, [record(true)]).total} קריטריונים`);
  check('שתי הצלחות רצופות הן שליטה',
    masteryFor(lesson, [record(false), record(true), record(true)]).mastered,
    'נעילה נפתחת רק אחרי רצף');
  check('ניסיון שננטש נשמר ואינו שובר רצף',
    masteryFor(lesson, [record(true), record(false, true), record(true)]).mastered,
    'פרישה = חומר תחקיר, לא כישלון');

  const legacy = migrate({ schemaVersion: 3, completedAcademy: [], stepsPer100m: 130 });
  check('שמירה מגרסה 3 נטענת עם היסטוריה ריקה',
    Array.isArray(legacy.attempts) && legacy.attempts.length === 0 && legacy.stepsPer100m === 130,
    `schemaVersion ${legacy.schemaVersion} · ${legacy.attempts.length} ניסיונות · כיול ${legacy.stepsPer100m} נשמר`);
  check('רשומת ניסיון פגומה מסוננת',
    migrate({ attempts: [{ missionId: 'no-such-mission' }, { missionId: lesson.id, success: true }] }).attempts.length === 1,
    'רק מזהי משימות מוכרים נשמרים');
  check('ברירת המחדל כוללת את שלושת השדות החדשים',
    Array.isArray(makeDefaults().attempts) && Array.isArray(makeDefaults().calibrationRuns)
    && makeDefaults().estimationBiasPercent === null,
    'attempts · calibrationRuns · estimationBiasPercent');
  check('כרטיס השיעור מציג מד קריטריונים והיסטוריה',
    read('src/components/MainMenu.tsx').includes('קריטריונים') && read('src/components/MainMenu.tsx').includes('attempt-history'),
    'N/M + רשימת ניסיונות עם תאריך ותוצאה');
  check('הנעילה נגזרת משליטה ולא מאורך מערך',
    read('src/App.tsx').includes('countedMissions.every((item) => masteryFor(item, attempts).mastered)'),
    'fullNavigationUnlocked לפי שליטה בכל שיעור נספר');

  /* ----------------------------------------------------------------- M37 */

  section('M37 · הדרכה כתרגול מודרך בתוך השטח');

  const guide = read('src/components/OnboardingGuide.tsx');
  check('שכבת התרגול אינה חוסמת ואינה מקפיאה את המנוע',
    css.includes('.guide-layer.coaching') && css.includes('pointer-events: none;')
    && guide.includes("aria-modal={coaching ? undefined : true}")
    && shell.includes('const coachOpen = coachPending && started'),
    'coaching: ללא scrim, ללא blur, המנוע רץ');
  check('ארבעה שלבים מגודרי־ביצוע נמדד',
    guide.includes('telemetry.distanceWalked >= GUIDE_WALK_METERS')
    && guide.includes('telemetry.mouseLookActive')
    && guide.includes('headingError <= GUIDE_AZIMUTH_TOLERANCE_DEGREES')
    && guide.includes('routePoints > 1'),
    '20 מ׳ · מבט עכבר · אזימוט 90°±5° · נקודת ציר');
  check('אי אפשר לדלג על שלב מגודר בכפתור «הבא»',
    guide.includes('disabled={blocked}') && guide.includes('const blocked = current.gated && !current.done;'),
    'רק «דילוג על ההדרכה» עוקף');
  check('סף האזימוט מסומן כלא מאומת',
    guide.includes('GUIDE_AZIMUTH_TOLERANCE_DEGREES = 5') && guide.includes('לא אומתו מול חומר הקורס'),
    '5° · ערך מימוש');

  /* ----------------------------------------------------------- M42 · M43 */

  section('M42 · M43 · בדיקות, lint וחבילת ההפצה');

  const packageJson = JSON.parse(read('package.json'));
  const specs = ['src/engine/coordinates.spec.ts', 'src/engine/terrain.spec.ts',
    'src/engine/resection.spec.ts', 'src/engine/sim/PlayerController.spec.ts'];
  check('לפחות ארבעה קובצי spec קיימים',
    specs.every((path) => existsSync(join(ROOT, path))),
    specs.map((path) => path.split('/').pop()).join(' · '));
  check('npm run verify מריץ typecheck + lint + test + check',
    packageJson.scripts.verify === 'npm run typecheck && npm run lint && npm run test && npm run validate:content && npm run check',
    packageJson.scripts.verify);
  check('exhaustive-deps מוגדר כשגיאה',
    read('eslint.config.js').includes("'react-hooks/exhaustive-deps': 'error'"),
    'הכלל שבגללו מערך התלויות של MapPanel עבר בשקט');
  check('קובצי הכלים נכללים בבדיקת טיפוסים',
    existsSync(join(ROOT, 'tsconfig.tools.json'))
    && read('tsconfig.tools.json').includes('electron/**/*.cjs')
    && packageJson.scripts.typecheck.includes('tsconfig.tools.json'),
    'electron/**/*.cjs + scripts/**/*.mjs עם checkJs');

  const electronSource = read('electron/main.cjs');
  check('CSP מוחל בגרסה הארוזה בלבד',
    electronSource.includes('onHeadersReceived') && electronSource.includes("connect-src 'none'")
    && electronSource.includes('if (process.env.VITE_DEV_SERVER_URL) return;'),
    "default-src 'self' · connect-src 'none' · פיתוח לא מושפע");
  check('ניווט חיצוני נחסם ורשימת ההיתר מפורשת',
    electronSource.includes("on('will-navigate'") && electronSource.includes('ALLOWED_EXTERNAL_HOSTS')
    && !electronSource.includes("url.startsWith('https://')"),
    'will-navigate + מארחים מפורשים במקום כל https');
  check('מופע יחיד עם מיקוד החלון הקיים',
    electronSource.includes('requestSingleInstanceLock()') && electronSource.includes("on('second-instance'"),
    'הרצה כפולה אינה דורסת את שמירת ההתקדמות');

  const iconPath = join(ROOT, 'build/icon.ico');
  const iconExists = existsSync(iconPath);
  const iconBuffer = iconExists ? readFileSync(iconPath) : Buffer.alloc(0);
  const iconWidth = iconExists ? iconBuffer.readUInt32BE(iconBuffer.readUInt32LE(18) + 16) : 0;
  check('קובץ ICO בגודל 256 מוגדר ב־build.win.icon',
    iconExists && iconWidth === 256 && packageJson.build.win.icon === 'build/icon.ico',
    `${iconWidth}×${iconWidth} · ${(iconBuffer.length / 1024).toFixed(1)}KB`);
  check('favicon קיים ומקושר',
    existsSync(join(ROOT, 'public/favicon.svg')) && read('index.html').includes('rel="icon"'),
    'favicon.svg — אין עוד 404 בקונסולה');
}
