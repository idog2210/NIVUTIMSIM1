import { distanceBetween } from '../engine/coordinates';
import { MEDITERRANEAN_HILLS, findTerrainProfile, setTerrainProfile, terrainIdentity } from '../engine/terrain';
import {
  CLEAR_MORNING,
  CLEAR_MORNING_VISIBILITY_KM,
  FIELD_LOAD_KG,
  HAZY_AFTERNOON,
  HAZY_AFTERNOON_VISIBILITY_KM,
  NIGHT,
  NIGHT_VISIBILITY_KM,
  UNLOADED,
} from './lighting';
import { isSurveyedTerrain, sampleMissionEndpoints } from '../engine/terrainPlacement';
import { findLandmark, landmarks } from './terrainFeatures';
import { SKILL_DEFINITIONS, type SkillId, type VerifiedSkillId } from './skills';
import type { AssessmentRule, MasteryCriteria, MissionConfig } from '../types';
import type { MagneticDeclination } from '../types';

/**
 * הפרש הצפונים בגזרת האימון.
 *
 * הערך עצמו נלקח ממודל השדה המגנטי העולמי IGRF לישראל בעידן 2026 — כלומר יש לו
 * מקור חיצוני נקוב, בניגוד לקבוע 4° שישב כאן קודם ללא כל מקור. מה שעדיין **לא**
 * אומת הוא הצד הפדגוגי: האם התיקון המגנטי הידני נלמד בשלב הזה של הקורס, ובאיזה
 * ניסוח — ראו docs/COURSE_CONTENT_MATRIX.md.
 */
export const TRAINING_AREA_DECLINATION: MagneticDeclination = {
  declinationDeg: 5,
  epochYear: 2026,
  annualDriftDeg: 0.09,
  sourceRef: 'IGRF — כ־‎+5.0°‎ מזרחה לישראל, עידן 2026, נדידה כ־‎+0.09°‎ לשנה',
};

/** השנה שלפיה מחושבת ההצהרה. נקראת פעם אחת כדי שהערך יישאר יציב לאורך הסשן. */
const CURRENT_YEAR = new Date().getFullYear();

/**
 * ההצהרה בפועל לשנה נתונה: ערך העידן ועוד הנדידה השנתית מאז.
 * מעוגל למעלה אחת אחרי הנקודה — מעבר לכך אין משמעות מעשית בשדה.
 */
export function declinationDegrees(mission: MissionConfig, year = CURRENT_YEAR) {
  const { declinationDeg, epochYear, annualDriftDeg } = mission.magneticDeclination;
  return Math.round((declinationDeg + annualDriftDeg * (year - epochYear)) * 10) / 10;
}

/**
 * ⚠️ ערכים זמניים — לא אומתו מול חומר הקורס.
 *
 * שמות היחידות, סדר השיעורים, המינוח ('התאמת מפה לשטח' מול 'הצפנת מפה'),
 * מספר פרטי הזיהוי הנדרשים וסף שגיאת ההצפנה במעלות נקבעו כאן פנימית בלבד,
 * משום שחומרי הקורס אינם קיימים בפרויקט (ראו docs/COURSE_CONTENT_MATRIX.md).
 * אין להתייחס אליהם כאל ערכי הוראה עד שיאומתו מול שקף/עמוד במקור.
 */
export const PROVISIONAL_MAX_ORIENTATION_ERROR_DEGREES = 10;
export const PROVISIONAL_REQUIRED_IDENTIFICATIONS = 4;

/** רף הדיוק באזימוט המוצג בתדריך ונבדק במשימה 02. אומדן פנימי — לא מאומת. */
export const PROVISIONAL_AZIMUTH_TOLERANCE_DEGREES = 5;

/** רף שגיאת אומדן המרחק באחוזים. ⚠️ אומדן פנימי — לא מאומת. */
export const PROVISIONAL_PACING_TOLERANCE_PERCENT = 10;

/**
 * הזמן המרבי המותר מרגע שהסטייה חצתה את הסף ועד ההכרזה על איבוד התמצאות,
 * בשניות. זהו המדד שמדריך באמת מסתכל עליו בתרגיל התאוששות.
 * ⚠️ אומדן פנימי — לא מאומת מול חומר הקורס.
 */
export const PROVISIONAL_LOST_DECLARATION_SECONDS = 90;

/**
 * ⚠️ קריטריון השליטה — כמה ניסיונות מוצלחים רצופים נדרשים כדי לומר שהחניך שולט
 * בשיעור. ערך פנימי; ראו docs/COURSE_CONTENT_MATRIX.md.
 */
export const PROVISIONAL_CONSECUTIVE_SUCCESSES = 2;

function mastery(overrides: Partial<MasteryCriteria> = {}): MasteryCriteria {
  return {
    consecutiveSuccesses: PROVISIONAL_CONSECUTIVE_SUCCESSES,
    maxMeanAzimuthErrorDegrees: null,
    maxPacingErrorPercent: null,
    sourceRef: null,
    ...overrides,
  };
}

/** כלל הערכה עם sourceRef ריק — הצורה היחידה שאפשר להשתמש בה כל עוד אין מקור */
function rule(
  id: string,
  label: string,
  metric: AssessmentRule['metric'],
  threshold: number,
  direction: AssessmentRule['direction'],
  unit: string,
): AssessmentRule {
  return { id, label, metric, threshold, direction, unit, sourceRef: null };
}

/**
 * שיוך מיומנות מאומתת לשיעור שמלמד אותה.
 *
 * זהו **שער ברמת הטיפוסים**, לא בדיקה: `VerifiedSkillId` נגזר מהצמתים שסטטוסם
 * `'verified'` ב־skills.ts, וכרגע אין כאלה — ולכן הטבלה ריקה כדין. ברגע שצומת
 * יסומן כמאומת מול חומר הקורס, `tsc -b` ייכשל עד שיתווסף לכאן שיעור שמלמד אותו.
 * הפרויקט חסר test runner היסטורית, ולכן האכיפה חייבת להיות בטיפוסים.
 */
export const VERIFIED_SKILL_LESSONS: Record<VerifiedSkillId, string> = {};

/**
 * ה־seed וה־פרופיל של גזרת האימון.
 *
 * אותו seed מייצר עולם זהה ביט־לביט בכל הרצה — כולל מיקומי כל העצים, הסלעים
 * ורשת הניקוז — ולכן «ניסיון נוסף» משחזר את אותו עולם בדיוק, ואילו «ניווט חדש
 * באותו קושי» מגריל seed אחר.
 */
export const TRAINING_TERRAIN_ID = 'mediterranean-hills';
export const TRAINING_SEED = 20260813;

/** נקודת העמידה של 01a — נבחרה בסקר שטח (scripts/checks/place-content.ts) */
const ORIENT_STAND = { x: -900, z: 125 };

/**
 * יעד משימה 02. הקואורדינטות נבחרו בסקר שטח מספרי (scripts/checks/survey-open.ts):
 * שני הקצוות בשטח פתוח (forestBand < 0.46, שיפוע < 10°), מרחק ≥ 87 מ׳ מהשביל
 * לאורך כל הרגל כדי שלא ישמש מעקה, ו־396 מ׳ מהעוגן הקיים הקרוב ביותר.
 */
const OPEN_LEG_START = { x: 125, z: -800 };
const OPEN_LEG_GOAL = { x: -175, z: -525 };

/** רגל 01b/04 — 255 מ׳, שיפוע מרבי 11.8° לאורך הציר */
const SHORT_LEG_START = { x: -1325, z: -50 };
const SHORT_LEG_GOAL = { x: -1140, z: -240 };

/** ציר 03 — 1,312 מ׳, בטווח 1,200–1,500 שהמשימה מגדירה, שיפוע מרבי 24.8° */
const LONG_AXIS_START = { x: -400, z: -225 };
const LONG_AXIS_GOAL = { x: -1290, z: 660 };

const placeholder = (
  id: string,
  index: number,
  code: string,
  title: string,
  subtitle: string,
  description: string,
  duration: string,
  biome: MissionConfig['biome'],
  difficulty: MissionConfig['difficulty'],
  start: { x: number; z: number },
  goal: { x: number; z: number },
  teachesSkills: SkillId[],
  prerequisiteSkills: SkillId[],
): MissionConfig => ({
  id,
  index,
  code,
  title,
  subtitle,
  description,
  duration,
  biome,
  terrainId: TRAINING_TERRAIN_ID,
  seed: TRAINING_SEED,
  difficulty,
  available: false,
  draft: true,
  movement: 'free',
  // הקואורדינטות אומתו כעבירות בסקר scripts/checks/survey-open.ts. אין להשאיר
  // רשומת דמה עם start === goal: שומר הסף שבתחתית הקובץ פוסל אותה במפורש.
  start: { ...start },
  goal: { ...goal },
  // ⚠️ טרם הוצב פרט מזוהה ביעד של המשימות החסומות — ראו docs/COURSE_CONTENT_MATRIX.md
  goalFeatureId: null,
  goalDeliveredAsNiz: false,
  positionAid: 'lastConfirmed',
  magneticDeclination: TRAINING_AREA_DECLINATION,
  visibilityKm: HAZY_AFTERNOON_VISIBILITY_KM,
  phases: ['תכנון ציר במפה', 'ניווט בשטח'],
  objective: { skill: title, summary: description, steps: ['תוכן היחידה טרם נכתב.'] },
  checkpoints: [],
  requiredCheckpoints: 0,
  legs: [],
  catchingFeature: null,
  successCriteria: {
    kind: 'reach-point',
    successRadius: 20,
    azimuthToleranceDegrees: PROVISIONAL_AZIMUTH_TOLERANCE_DEGREES,
    azimuthGraded: false,
  },
  learningObjective: `בסיום היחידה החניך יבצע «${title}» בעצמו — התוכן טרם נכתב.`,
  prerequisiteSkills,
  teachesSkills,
  assessment: [rule('reach', 'הגעה ליעד', 'distance-to-goal-meters', 20, 'atMost', 'מ׳')],
  masteryCriteria: mastery(),
  lighting: HAZY_AFTERNOON,
  load: UNLOADED,
  declaredStart: null,
  knownPoints: [],
  successConditions: ['goal'],
  planningGate: { minSegments: 1, requireAzimuth: true, requirePacing: true, requireAnchor: false },
  // המדים כבויים: אומדן המרחק והצעדים הוא התרגיל, לא נתון שמקבלים.
  showsPaceReadout: false,
  // מסדרון מדוד קיים בדרילים בלבד ולא במשימות ניווט.
  corridor: null,
});

export const academyMissions: MissionConfig[] = [
  {
    id: 'terrain-match-orient',
    index: 1,
    code: '01a',
    title: 'הצפנה וזיהוי',
    subtitle: 'עומדים בנקודה ידועה וקוראים את השטח',
    description: 'ללא תנועה. מצפינים את המפה ידנית מול השטח ומזהים ארבעה פרטי שטח המסומנים במפה.',
    duration: '5–7 דקות',
    biome: 'mountain',
    terrainId: TRAINING_TERRAIN_ID,
    seed: TRAINING_SEED,
    difficulty: 'בסיסי',
    available: true,
    draft: false,
    movement: 'static',
    start: { ...ORIENT_STAND },
    goal: { ...ORIENT_STAND },
    // משימה סטטית: אין יעד להגיע אליו, ולכן אין פרט יעד.
    goalFeatureId: null,
    // נקודת העמידה מסומנת במפה כנקודת ציון קבועה; אין חץ מיקום חי, שאחרת היה
    // מוסר את זווית ההצפנה הנכונה — בדיוק הערך שהמשימה מודדת.
    goalDeliveredAsNiz: false,
    positionAid: 'none',
    magneticDeclination: TRAINING_AREA_DECLINATION,
    // בוקר בהיר: השיעור כולו נשען על זיהוי חזותי למרחק, ולכן הראות היא תנאי
    // מוקדם ולא בחירה אסתטית.
    visibilityKm: CLEAR_MORNING_VISIBILITY_KM,
    lighting: CLEAR_MORNING,
    load: UNLOADED,
    declaredStart: null,
    knownPoints: [],
    successConditions: ['goal'],
    // משימה סטטית: אין ציר לתכנן, ולכן אין שער.
    planningGate: null,
    // שיעור ההיכרות: המדים גלויים כדי שהחניך יכיר את הקשר בין צעדים למרחק.
    showsPaceReadout: true,
    // מסדרון מדוד קיים בדרילים בלבד ולא במשימות ניווט.
    corridor: null,
    learningObjective: `בסיום השיעור החניך יצפין מפה מול השטח בשגיאה שאינה עולה על ${PROVISIONAL_MAX_ORIENTATION_ERROR_DEGREES}°, ויזהה ${PROVISIONAL_REQUIRED_IDENTIFICATIONS} פרטי שטח מסומנים מנקודת עמידה ידועה.`,
    prerequisiteSkills: [],
    teachesSkills: ['map-reading', 'map-orientation', 'terrain-identification'],
    assessment: [
      rule('orientation', 'שגיאת ההצפנה', 'orientation-error-degrees', PROVISIONAL_MAX_ORIENTATION_ERROR_DEGREES, 'atMost', '°'),
      rule('identify', 'פרטים שזוהו', 'identifications', PROVISIONAL_REQUIRED_IDENTIFICATIONS, 'atLeast', 'פרטים'),
    ],
    masteryCriteria: mastery(),
    phases: ['הצפנת המפה', 'זיהוי פרטי שטח'],
    objective: {
      skill: 'הצפנת מפה וזיהוי פרטי שטח',
      summary: 'לראות את המפה בשטח — לפני שמתחילים ללכת.',
      steps: [
        'סובבו את המפה ידנית עד שכיוון הגיליון מתאים לכיוון שאתם עומדים בו.',
        'סגרו את המפה כדי לצאת לשטח — ברגע הזה נמדדת שגיאת ההצפנה.',
        'בחרו פרט מהרשימה, כוונו אליו את הרטיקל ולחצו F לזיהוי.',
      ],
    },
    checkpoints: [],
    requiredCheckpoints: 0,
    legs: [],
    catchingFeature: null,
    successCriteria: {
      kind: 'orient-and-identify',
      requiredIdentifications: PROVISIONAL_REQUIRED_IDENTIFICATIONS,
      maxOrientationErrorDegrees: PROVISIONAL_MAX_ORIENTATION_ERROR_DEGREES,
      targets: [
        {
          id: 'ridge-water-tower',
          label: 'מגדל המים',
          mapHint: 'סימון מכל מים במפה, ממערב לנקודת העמידה',
          position: { x: -750, z: -360 },
          aimHeight: 16,
          toleranceDegrees: 8,
        },
        {
          id: 'spur-ruin',
          label: 'החורבה שעל השלוחה',
          mapHint: 'סימון חורבה על השלוחה שמצפון־מערב, עם עץ בודד לצידה',
          position: { x: -480, z: -60 },
          aimHeight: 10,
          toleranceDegrees: 9,
        },
        {
          id: 'signal-mast',
          label: 'תורן השידור',
          mapHint: 'סימון נקודתי במזרח — הגוף הגבוה בגיליון',
          position: { x: -30, z: 150 },
          aimHeight: 34,
          toleranceDegrees: 7,
        },
        {
          id: 'south-lookout',
          label: 'מגדל התצפית הדרומי',
          mapHint: 'מגדל תצפית ממזרח, על מדרון פונה־דרום חשוף',
          position: { x: 300, z: -240 },
          aimHeight: 18,
          toleranceDegrees: 8,
        },
      ],
    },
  },
  {
    id: 'terrain-match-leg',
    index: 2,
    code: '01b',
    title: 'רגל קצרה על מעקה',
    subtitle: 'מקטע יחיד לאורך שביל, עם יעד נראה לעין',
    description: 'רגל אחת של כ־250 מ׳ הצמודה לשביל העפר. גל האבנים שביעד נראה כבר מנקודת ההתחלה.',
    duration: '4–6 דקות',
    biome: 'mountain',
    terrainId: TRAINING_TERRAIN_ID,
    seed: TRAINING_SEED,
    difficulty: 'בסיסי',
    available: true,
    draft: false,
    movement: 'free',
    start: { ...SHORT_LEG_START },
    goal: { ...SHORT_LEG_GOAL },
    goalFeatureId: 'north-cairn',
    goalDeliveredAsNiz: false,
    positionAid: 'lastConfirmed',
    magneticDeclination: TRAINING_AREA_DECLINATION,
    visibilityKm: CLEAR_MORNING_VISIBILITY_KM,
    lighting: CLEAR_MORNING,
    load: UNLOADED,
    declaredStart: null,
    knownPoints: [],
    successConditions: ['goal'],
    planningGate: { minSegments: 1, requireAzimuth: true, requirePacing: true, requireAnchor: true },
    // שיעור ההיכרות: המדים גלויים כדי שהחניך יכיר את הקשר בין צעדים למרחק.
    showsPaceReadout: true,
    // מסדרון מדוד קיים בדרילים בלבד ולא במשימות ניווט.
    corridor: null,
    learningObjective: 'בסיום השיעור החניך ילך רגל של כ־250 מ׳ לאורך פרט שטח קווי ויעצור בפרט שמסמן את סופה, בלי למדוד אזימוט.',
    prerequisiteSkills: ['map-orientation', 'terrain-identification'],
    teachesSkills: ['handrail-walking'],
    assessment: [rule('reach', 'הגעה לגל האבנים', 'distance-to-goal-meters', 20, 'atMost', 'מ׳')],
    masteryCriteria: mastery(),
    phases: ['תכנון הרגל במפה', 'הליכה על המעקה'],
    objective: {
      skill: 'הליכה לאורך פרט שטח קווי',
      summary: 'רגל קצרה אחת: השביל הוא המעקה, גל האבנים הוא היעד.',
      steps: [
        'אתרו במפה את השביל היוצא מנקודת ההתחלה ואת גל האבנים שביעד.',
        'הצפינו את המפה, ואז זהו את היעד בשטח לפני שאתם יוצאים.',
        'לכו לאורך השביל עד גל האבנים וסיימו את הרגל.',
      ],
    },
    /**
     * ‏M10: המשימה בנויה משני מקטעים ולא מקו ישר אחד.
     *
     * מנווט מנוסה אינו מכוון לנקודה קטנה: הוא מכוון **בכוונה** 17° מהיעד אל תוך
     * קו הניקוז שחוצה את הציר, פוגע בו, ואז **יודע** שהגל נמצא שמאלה — במקום
     * לעמוד ליד השביל ולא לדעת אם החטיא ימינה או שמאלה. מאחורי היעד, 120 מ׳
     * ממנו, עובר ערוץ נוסף שמשמש פרט עוצר: מי שחצה אותו עבר את היעד.
     */
    legs: [
      {
        id: 'aim-off-to-channel',
        label: 'פגיעה מכוונת בקו הניקוז',
        target: { x: -1246, z: -97 },
        targetKind: 'linear',
        attackPoint: { x: -1246, z: -97 },
        catchingFeature: null,
        aimOffSide: 'right',
        aimOffDegrees: 15,
      },
      {
        id: 'attack-to-cairn',
        label: 'מנקודת ההתקפה אל גל האבנים',
        target: { x: -1140, z: -240 },
        targetKind: 'point',
        attackPoint: { x: -1246, z: -97 },
        catchingFeature: 'east-channel',
        aimOffSide: null,
        aimOffDegrees: null,
      },
    ],
    catchingFeature: { label: 'הערוץ שמעבר לגל', position: { x: -1048, z: -335 }, radius: 30 },
    checkpoints: [],
    requiredCheckpoints: 0,
    successCriteria: {
      kind: 'reach-point',
      successRadius: 20,
      azimuthToleranceDegrees: PROVISIONAL_AZIMUTH_TOLERANCE_DEGREES,
      azimuthGraded: false,
    },
  },
  {
    id: 'azimuth',
    index: 3,
    code: '02',
    title: 'אזימוט ומרחק',
    subtitle: 'רגל אחת בשטח פתוח, בלי מעקה ובלי מפה בדרך',
    description: 'מודדים אזימוט ומרחק במפה, יוצאים לשטח פתוח ומגיעים לעמוד הסימון בלי לפתוח את המפה בדרך.',
    duration: '5–8 דקות',
    biome: 'mountain',
    terrainId: TRAINING_TERRAIN_ID,
    seed: TRAINING_SEED,
    difficulty: 'בסיסי',
    available: true,
    // ⚠️ טיוטה: סדר השיעורים, המינוח ורף הדיוק לא אומתו מול חומר הקורס.
    draft: true,
    movement: 'free',
    start: { ...OPEN_LEG_START },
    goal: { ...OPEN_LEG_GOAL },
    goalFeatureId: 'open-marker-post',
    // היעד נמסר כנ.צ. בלבד: שרטוט הנקודה על הגיליון הוא שער הכניסה לכל ניווט,
    // והמערכת מודדת את שגיאת השרטוט במטרים.
    goalDeliveredAsNiz: true,
    // אין מעקה ואין מפה חיה: המדידה היחידה שנשארת לחניך היא האזימוט והמרחק.
    positionAid: 'none',
    magneticDeclination: TRAINING_AREA_DECLINATION,
    // אובך אחר הצהריים: בשטח פתוח עם ראות ארוכה החניך פשוט רואה את היעד
    // ומהלך אליו, וכל תרגיל האזימוט מתבטל.
    visibilityKm: HAZY_AFTERNOON_VISIBILITY_KM,
    lighting: HAZY_AFTERNOON,
    load: UNLOADED,
    declaredStart: null,
    knownPoints: [],
    successConditions: ['goal'],
    planningGate: { minSegments: 3, requireAzimuth: true, requirePacing: true, requireAnchor: true },
    // המדים כבויים: אומדן המרחק והצעדים הוא התרגיל, לא נתון שמקבלים.
    showsPaceReadout: false,
    // מסדרון מדוד קיים בדרילים בלבד ולא במשימות ניווט.
    corridor: null,
    learningObjective: `בסיום השיעור החניך ימדוד אזימוט ואומדן צעדים לכל אחד משלושה מקטעים בשטח פתוח ויבצע אותם, בשגיאת אזימוט שאינה עולה על ${PROVISIONAL_AZIMUTH_TOLERANCE_DEGREES}° ובשגיאת אומדן מרחק שאינה עולה על ${PROVISIONAL_PACING_TOLERANCE_PERCENT}%.`,
    prerequisiteSkills: ['map-orientation', 'terrain-identification'],
    teachesSkills: ['azimuth', 'pacing'],
    assessment: [
      rule('azimuth', 'שגיאת האזימוט', 'mean-azimuth-error-degrees', PROVISIONAL_AZIMUTH_TOLERANCE_DEGREES, 'atMost', '°'),
      rule('reach', 'הגעה לעמוד הסימון', 'distance-to-goal-meters', 20, 'atMost', 'מ׳'),
      rule('pacing', 'שגיאת אומדן המרחק', 'pacing-error-percent', PROVISIONAL_PACING_TOLERANCE_PERCENT, 'atMost', '%'),
    ],
    masteryCriteria: mastery({
      maxMeanAzimuthErrorDegrees: PROVISIONAL_AZIMUTH_TOLERANCE_DEGREES,
      maxPacingErrorPercent: PROVISIONAL_PACING_TOLERANCE_PERCENT,
    }),
    phases: ['מדידת אזימוט ומרחק במפה', 'הליכה על האזימוט'],
    objective: {
      skill: 'מדידת אזימוט והליכה לפיו',
      summary: 'בשטח פתוח אין מה לעקוב אחריו — רק כיוון ומרחק.',
      steps: [
        'פרקו את הציר לשלושה מקטעים דרך שתי נקודות האימות שבמפה.',
        'לכל מקטע מדדו אזימוט ואומדן צעדים ורשמו אותם — שניהם נבדקים בתחקיר.',
        'צאו לשטח, בחרו נקודת מטרה על הציר, ולכו אליה. אמתו בכל נקודת אימות.',
      ],
    },
    /**
     * שתי נקודות אימות מחלקות את הרגל לשלושה מקטעים של כ־186 מ׳ — הבסיס לטבלת
     * האזימוט והמרחק הפר־מקטעית שהתחקיר מציג.
     */
    checkpoints: [
      {
        id: 'open-leg-first',
        label: 'שליש הדרך',
        description: 'המדרון מתמתן וקו החורש נשאר מימין — סימן שאתם על הציר.',
        position: { x: -917, z: 183 },
        radius: 28,
        kind: 'verification',
        order: 1,
      },
      {
        id: 'open-leg-second',
        label: 'חציית קו הניקוז',
        description: 'קו ניקוז דק חוצה את הציר; קרקעית חלוקים בהירה ברוחב כמה מטרים.',
        position: { x: -833, z: 17 },
        radius: 28,
        kind: 'verification',
        order: 2,
      },
    ],
    requiredCheckpoints: 2,
    legs: [],
    catchingFeature: null,
    successCriteria: {
      kind: 'reach-point',
      successRadius: 20,
      azimuthToleranceDegrees: PROVISIONAL_AZIMUTH_TOLERANCE_DEGREES,
      /*
       * ‏02 עברה לשלושה מקטעים, ולכן ההשוואה מול הקו הישיר start→goal אינה
       * נכונה יותר: כל מקטע נבדק מול האזימוט שתוכנן **לו** בטבלת התחקיר.
       */
      azimuthGraded: false,
    },
  },
  {
    id: 'route-story',
    index: 4,
    code: '03',
    title: 'סיפור דרך וצעדים',
    subtitle: 'ציר בן ארבעה מקטעים, נקודת אימות בכל מקטע',
    description: 'ציר של כ־495 מ׳ בארבעה מקטעים. בכל מקטע יש פרט שטח שחייבים לעבור לידו, וזו נקודת האימות שלו. השביל אינו מוביל ליעד — הוא עוזב את הציר מיד אחרי הזינוק.',
    duration: '8–10 דקות',
    biome: 'mountain',
    terrainId: TRAINING_TERRAIN_ID,
    seed: TRAINING_SEED,
    difficulty: 'בינוני',
    available: true,
    // ⚠️ טיוטה: חלוקת המקטעים, המינוח 'נקודת אימות' וספי הדיוק לא אומתו מול חומר הקורס.
    draft: true,
    movement: 'free',
    start: { ...LONG_AXIS_START },
    goal: { ...LONG_AXIS_GOAL },
    goalFeatureId: 'stone-tower',
    goalDeliveredAsNiz: false,
    positionAid: 'lastConfirmed',
    magneticDeclination: TRAINING_AREA_DECLINATION,
    visibilityKm: HAZY_AFTERNOON_VISIBILITY_KM,
    lighting: HAZY_AFTERNOON,
    load: UNLOADED,
    declaredStart: null,
    knownPoints: [],
    successConditions: ['goal'],
    planningGate: { minSegments: 4, requireAzimuth: true, requirePacing: true, requireAnchor: true },
    // המדים כבויים: אומדן המרחק והצעדים הוא התרגיל, לא נתון שמקבלים.
    showsPaceReadout: false,
    // מסדרון מדוד קיים בדרילים בלבד ולא במשימות ניווט.
    corridor: null,
    learningObjective: 'בסיום השיעור החניך יפרק ציר של כ־495 מ׳ לארבעה מקטעים, יצהיר על פרט מאמת לכל מקטע, ויעבור בפועל בשלוש מתוך ארבע נקודות האימות.',
    prerequisiteSkills: ['azimuth', 'pacing'],
    teachesSkills: ['route-selection'],
    assessment: [
      rule('reach', 'הגעה למגדל האבן', 'distance-to-goal-meters', 20, 'atMost', 'מ׳'),
      rule('checkpoints', 'נקודות אימות שנחצו', 'checkpoints-passed', 3, 'atLeast', 'נקודות'),
    ],
    masteryCriteria: mastery({ maxPacingErrorPercent: PROVISIONAL_PACING_TOLERANCE_PERCENT }),
    phases: ['תכנון הציר וכתיבת סיפור הדרך', 'ניווט לפי המקטעים'],
    objective: {
      skill: 'תכנון ציר רב־מקטעי וכתיבת סיפור דרך',
      summary: 'ציר אינו קו — הוא רצף של מקטעים, ולכל מקטע יש פרט שמאשר אותו.',
      steps: [
        'סמנו במפה ארבעה מקטעים דרך ארבע נקודות האימות המסומנות.',
        'כתבו סיפור דרך: מה תראו בכל מקטע ומה צריך להישאר מימין ומשמאל.',
        'לכו מקטע־מקטע, ובכל נקודת אימות ודאו שאתם רואים את הפרט שכתבתם.',
      ],
    },
    /**
     * נקודות האימות אומתו מספרית ב־scripts/checks/survey-route.ts: קרקעית האגן
     * היא מינימום מקומי ברדיוס 45 מ׳, חציית הוואדי במרחק 2 מ׳ מציר הניקוז,
     * ונקודת השביל במרחק 9 מ׳ מציר השביל.
     */
    checkpoints: [
      {
        id: 'first-channel',
        label: 'חציית הערוץ הראשון',
        description: 'האפיק הראשון שהציר חוצה; קרקעית חלוקים בהירה בין שתי גדות.',
        position: { x: -478, z: -147 },
        radius: 35,
        kind: 'verification',
        order: 1,
      },
      {
        id: 'west-cairn-pass',
        label: 'גל האבנים המערבי',
        description: 'ערימת אבנים עם מוט ופס אדום — שימו לב, יש בגזרה עוד שני גלי אבנים.',
        position: { x: -960, z: 660 },
        radius: 40,
        kind: 'identification',
        order: 3,
        landmarkId: 'west-cairn',
      },
      {
        id: 'trail-branch-end',
        label: 'קצה הדרך המסתעפת',
        description: 'הדרך המסתעפת יוצאת מצומת על השביל ונגמרת כאן — נקודת אימות מובהקת באמצע הציר.',
        position: { x: -770, z: 190 },
        radius: 60,
        kind: 'verification',
        order: 2,
      },
      {
        id: 'tower-approach',
        label: 'המדרון שמתחת למגדל',
        description: 'המדרון האחרון לפני המגדל; מכאן המגדל נראה מעל קו החורש.',
        position: { x: -1134, z: 505 },
        radius: 40,
        kind: 'verification',
        order: 4,
      },
    ],
    requiredCheckpoints: 3,
    legs: [],
    catchingFeature: null,
    successCriteria: {
      kind: 'reach-point',
      successRadius: 20,
      azimuthToleranceDegrees: PROVISIONAL_AZIMUTH_TOLERANCE_DEGREES,
      azimuthGraded: false,
    },
  },
  {
    id: 'night',
    index: 5,
    code: '04',
    title: 'ניווט בחשיכה',
    subtitle: 'אותה רגל של 01b — הפעם בראות של 40 מ׳',
    description: 'אותו מעקה ואותו יעד כמו ב־01b, אבל הפנס מאיר 40 מ׳ קדימה בלבד. מה שהיה זיהוי חזותי מרחוק הופך למדידה: אזימוט, צעדים, ואימות בכל נקודה.',
    duration: '6–9 דקות',
    biome: 'night',
    terrainId: TRAINING_TERRAIN_ID,
    seed: TRAINING_SEED,
    difficulty: 'מתקדם',
    available: true,
    // ⚠️ טיוטה: טווח הראות בלילה, אורך הרגל בין נקודות האימות ופרוטוקול הפנס
    // לא אומתו מול חומר הקורס.
    draft: true,
    movement: 'free',
    start: { ...SHORT_LEG_START },
    goal: { ...SHORT_LEG_GOAL },
    goalFeatureId: 'north-cairn',
    goalDeliveredAsNiz: false,
    // בחושך אין ממה להתמצא, ולכן מיקום חי היה מבטל את כל השיעור.
    positionAid: 'none',
    magneticDeclination: TRAINING_AREA_DECLINATION,
    visibilityKm: NIGHT_VISIBILITY_KM,
    lighting: NIGHT,
    load: { loadKg: FIELD_LOAD_KG, timeLimitSeconds: null },
    declaredStart: null,
    knownPoints: [],
    successConditions: ['goal'],
    planningGate: { minSegments: 3, requireAzimuth: true, requirePacing: true, requireAnchor: true },
    // המדים כבויים: אומדן המרחק והצעדים הוא התרגיל, לא נתון שמקבלים.
    showsPaceReadout: false,
    // מסדרון מדוד קיים בדרילים בלבד ולא במשימות ניווט.
    corridor: null,
    learningObjective: 'בסיום השיעור החניך יבצע רגל של כ־250 מ׳ בראות של 40 מ׳, כשהוא מאמת את מיקומו בכל מקטע קצר במקום להסתמך על זיהוי חזותי מרחוק.',
    prerequisiteSkills: ['handrail-walking', 'azimuth', 'pacing'],
    teachesSkills: ['night-navigation'],
    assessment: [
      rule('reach', 'הגעה לגל האבנים', 'distance-to-goal-meters', 20, 'atMost', 'מ׳'),
      rule('checkpoints', 'נקודות אימות שנחצו', 'checkpoints-passed', 2, 'atLeast', 'נקודות'),
    ],
    masteryCriteria: mastery({ maxPacingErrorPercent: PROVISIONAL_PACING_TOLERANCE_PERCENT }),
    phases: ['תכנון הרגל במפה', 'ניווט בחשיכה'],
    objective: {
      skill: 'שמירת כיוון ומרחק בראות מוגבלת',
      summary: 'הפנס מאיר 40 מ׳. כל מה שמעבר לזה קיים רק במפה ובמצפן.',
      steps: [
        'פרקו את הרגל למקטעים קצרים — הראות היא גבול המקטע, לא היעד.',
        'לכל מקטע רשמו אזימוט ואומדן צעדים לפני היציאה. בחושך אין תיקון תוך כדי.',
        'בכל נקודת אימות ודאו שאתם רואים את הפרט לפני שאתם ממשיכים.',
      ],
    },
    /**
     * שתי נקודות אימות מחלקות את הרגל לשלושה מקטעים של פחות מ־100 מ׳ כל אחד —
     * קצרים מהרגל היומית של 248 מ׳, בדיוק משום שבראות של 40 מ׳ אי אפשר לתקן
     * סטייה על מקטע ארוך. שתיהן יושבות על תוואי השביל ואומתו ב־survey-night.ts.
     */
    checkpoints: [
      {
        id: 'night-first-third',
        label: 'שליש הדרך',
        description: 'קטע עולה קצר; העלייה מורגשת ברגליים גם בלי לראות אותה.',
        position: { x: -1263, z: -113 },
        radius: 22,
        kind: 'verification',
        order: 1,
      },
      {
        id: 'night-two-thirds',
        label: 'שני שלישים',
        description: 'המדרון מתמתן והקרקע נעשית חלוקית — סימן שהערוץ קרוב.',
        position: { x: -1202, z: -177 },
        radius: 22,
        kind: 'verification',
        order: 2,
      },
    ],
    requiredCheckpoints: 2,
    legs: [],
    catchingFeature: null,
    successCriteria: {
      kind: 'reach-point',
      successRadius: 20,
      azimuthToleranceDegrees: PROVISIONAL_AZIMUTH_TOLERANCE_DEGREES,
      azimuthGraded: false,
    },
  },
  placeholder(
    'hostile', 6, '05', 'שטח עוין והליכת מעקה', 'בחירת ציר בטוח',
    // 'נתיב עביר' כאן במשמעות עבירות פיזית — השימוש היחיד שהמילון מאשר למונח.
    'תכנון ציר דרך נתיב עביר שאינו הקצר ביותר, והימנעות משטח עוין.', '8–10 דקות', 'mountain', 'מתקדם',
    { x: -850, z: -250 }, { x: 300, z: -240 },
    // ⚠️ המיומנות שהיחידה תלמד טרם הוכרעה — היא תיקבע יחד עם התוכן, ולכן הרשימה ריקה.
    [], ['route-selection', 'pacing'],
  ),
  {
    id: 'recovery',
    index: 7,
    code: '06',
    title: 'איבוד התמצאות וחזרה',
    subtitle: 'מתחילים לא במקום שבמפה — ומתאוששים בשיטה',
    description: 'המפה אומרת שאתם בבור המים שבקרקעית האגן. אתם לא. אין חץ מיקום, אין מי שיתקן אתכם, וההצלחה היא לחזור לנקודה מוכרת — לא בהכרח ליעד.',
    duration: '8–10 דקות',
    biome: 'forest',
    terrainId: TRAINING_TERRAIN_ID,
    seed: TRAINING_SEED,
    difficulty: 'מתקדם',
    available: true,
    // ⚠️ טיוטה: הגדרת «איבוד התמצאות», שלבי הנוהל, המונח «אזימוט חוזר» וקריטריוני
    // ההצלחה של תרגיל ההתאוששות לא אומתו מול חומר הקורס.
    draft: true,
    movement: 'free',
    /**
     * ההיסט בין המיקום האמיתי לנקודה שבמפה הוא 170 מ׳ — בתוך טווח 150–250 מ׳
     * שהמשימה מגדירה. זה גדול מספיק כדי שהתבליט מסביב לא יתאים למה שבגיליון,
     * וקטן מספיק כדי שהתאוששות מסודרת תחזיר את החניך תוך כמה מאות מטרים.
     */
    start: { x: -675, z: 925 },
    declaredStart: { x: -600, z: 1140 },
    goal: { ...LONG_AXIS_GOAL },
    goalFeatureId: 'stone-tower',
    goalDeliveredAsNiz: false,
    positionAid: 'none',
    magneticDeclination: TRAINING_AREA_DECLINATION,
    visibilityKm: HAZY_AFTERNOON_VISIBILITY_KM,
    lighting: HAZY_AFTERNOON,
    load: { loadKg: FIELD_LOAD_KG, timeLimitSeconds: null },
    /**
     * שתי נקודות מוכרות. הגעה לאחת מהן סוגרת את התרגיל בהצלחה גם בלי להגיע
     * ליעד — זה מה ש־`successConditions` מבטא, ובלעדיו «הצלחה» הייתה שוב
     * distanceToGoal בלבד.
     */
    knownPoints: [
      {
        id: 'basin-cistern',
        label: 'בור המים שבקרקעית האגן',
        description: 'טבעת אבן נמוכה בקרקעית האגן, עם עץ בודד גבוה לצידה — הנקודה שבמפה.',
        position: { x: -1170, z: 1050 },
        radius: 30,
      },
      {
        id: 'far-cairn',
        label: 'גל האבנים שבצפון־מערב',
        description: 'ערימת אבנים עם מוט סימון, בתוך האפיק שמצפון־מערב.',
        position: { x: -1140, z: 1320 },
        radius: 30,
      },
    ],
    successConditions: ['goal', 'knownPoint'],
    planningGate: { minSegments: 1, requireAzimuth: true, requirePacing: true, requireAnchor: true },
    // המדים כבויים: אומדן המרחק והצעדים הוא התרגיל, לא נתון שמקבלים.
    showsPaceReadout: false,
    // מסדרון מדוד קיים בדרילים בלבד ולא במשימות ניווט.
    corridor: null,
    learningObjective: `בסיום השיעור החניך יזהה שאיבד התמצאות, יכריז על כך תוך ${PROVISIONAL_LOST_DECLARATION_SECONDS} שניות מרגע הסטייה, ויתאושש בחזרה לנקודה מוכרת באזימוט חוזר שהוא חישב בעצמו.`,
    prerequisiteSkills: ['resection', 'route-selection'],
    teachesSkills: ['lost-procedure'],
    assessment: [
      rule('declare', 'זמן עד ההכרזה', 'lost-declaration-seconds', PROVISIONAL_LOST_DECLARATION_SECONDS, 'atMost', 'שנ׳'),
      rule('recover', 'חזרה לנקודה מוכרת או ליעד', 'distance-to-goal-meters', 30, 'atMost', 'מ׳'),
    ],
    masteryCriteria: mastery(),
    phases: ['הצפנה וזיהוי המצב', 'התאוששות וחזרה לנקודה מוכרת'],
    objective: {
      skill: 'נוהל איבוד התמצאות והתאוששות',
      summary: 'המיומנות אינה להגיע ליעד — היא לזהות שאיבדת את עצמך ולחזור בשיטה.',
      steps: [
        'הצפינו את המפה והשוו את התבליט סביבכם למה שבגיליון. אם זה לא מתאים — זה לא מתאים.',
        'ברגע שאתם לא בטוחים איפה אתם: לחצו L, עצרו, ומלאו את ארבעת שלבי הנוהל.',
        'חשבו אזימוט חוזר אל הנקודה האחרונה שזיהיתם בוודאות, ולכו אליה. סיום בנקודה מוכרת הוא הצלחה.',
      ],
    },
    checkpoints: [],
    requiredCheckpoints: 0,
    legs: [],
    catchingFeature: null,
    successCriteria: {
      kind: 'reach-point',
      successRadius: 20,
      azimuthToleranceDegrees: PROVISIONAL_AZIMUTH_TOLERANCE_DEGREES,
      azimuthGraded: false,
    },
  },
];

/**
 * שומר סף התוכן. משימה פגומה נכשלת ברגע טעינת המודול ולא בשקט תוך כדי המשימה:
 * לפני השומר הזה, סימון `available: true` על רשומת דמה עם start === goal היה
 * מייצר משימה שנסגרת בהצלחה בלי לזוז, ומזהם את נתוני ההתקדמות.
 *
 * התנאי מנוסח סביב `successCriteria.kind` ולא סביב הנקודות עצמן, מפני שב־01a
 * start === goal בכוונה — היא משימה סטטית שאינה נמדדת בהגעה לנקודה.
 */
export function validateMissions(missions: MissionConfig[]): string[] {
  const problems: string[] = [];
  const seen = new Set<string>();

  missions.forEach((mission) => {
    const where = `${mission.code} (${mission.id})`;
    if (seen.has(mission.id)) problems.push(`${where}: מזהה משימה כפול`);
    seen.add(mission.id);
    if (!mission.phases.length) problems.push(`${where}: אין שלבים מוגדרים`);
    if (!mission.objective.steps.length) problems.push(`${where}: אין צעדי תדריך`);

    if (mission.movement === 'static' && mission.successCriteria.kind !== 'orient-and-identify') {
      problems.push(`${where}: משימה סטטית חייבת קריטריון 'orient-and-identify' — אי אפשר להגיע לנקודה בלי לזוז`);
    }

    if (mission.goalFeatureId !== null) {
      const feature = findLandmark(mission.goalFeatureId);
      if (!feature) {
        problems.push(`${where}: goalFeatureId '${mission.goalFeatureId}' אינו קיים ב־terrainFeatures`);
      } else {
        // פרט היעד חייב לעמוד ביעד ולא ליד. אחרת התדריך מבטיח משהו שאי אפשר לראות.
        const offset = distanceBetween(feature.position, mission.goal);
        if (offset > 20) {
          problems.push(`${where}: פרט היעד '${feature.label}' עומד ${offset.toFixed(1)} מ׳ מהיעד`);
        }
      }
    } else if (mission.available && mission.successCriteria.kind === 'reach-point') {
      problems.push(`${where}: משימת הגעה־לנקודה זמינה ללא פרט מזוהה ביעד`);
    }

    if (mission.successCriteria.kind === 'reach-point') {
      const span = distanceBetween(mission.start, mission.goal);
      if (span <= mission.successCriteria.successRadius) {
        problems.push(
          `${where}: המרחק בין ההתחלה ליעד (${span.toFixed(1)} מ׳) אינו גדול מרדיוס ההצלחה (${mission.successCriteria.successRadius} מ׳) — המשימה נסגרת בהצלחה בלי לזוז`,
        );
      }
      /*
       * ‏L15: המרחק חייב להיות גדול פי שלושה מרדיוס ההצלחה. `span > radius`
       * לבדו מאפשר רגל של 21 מ׳ על רדיוס 20 — משימה שנסגרת בצעד אחד — וזה בדיוק
       * מה שקרה בחמש רשומות הדמה שהיו כאן עם start=goal=(0,0).
       */
      if (span < mission.successCriteria.successRadius * 3) {
        problems.push(
          `${where}: המרחק בין ההתחלה ליעד (${span.toFixed(1)} מ׳) קטן מפי שלושה מרדיוס ההצלחה (${mission.successCriteria.successRadius} מ׳)`,
        );
      }
      if (mission.successCriteria.azimuthToleranceDegrees <= 0) {
        problems.push(`${where}: רף הדיוק באזימוט חייב להיות חיובי`);
      }
      // בדיקת האזימוט הנוכחית משווה מול הקו הישיר start→goal בלבד. במשימה רבת
      // מקטעים ההשוואה הזו שגויה, ולכן ציון לפי אזימוט מותר רק בציר חד־מקטעי.
      if (mission.successCriteria.azimuthGraded && mission.checkpoints.length > 0) {
        problems.push(`${where}: ציון לפי אזימוט מוגדר על ציר רב־מקטעי — ההשוואה מול הקו הישיר start→goal אינה נכונה כאן`);
      }
    } else {
      const { targets, requiredIdentifications } = mission.successCriteria;
      if (requiredIdentifications < 1) problems.push(`${where}: נדרש לפחות זיהוי אחד`);
      if (targets.length < requiredIdentifications) {
        problems.push(`${where}: נדרשים ${requiredIdentifications} זיהויים אך מוגדרים ${targets.length} פרטים בלבד`);
      }
    }

    mission.checkpoints.forEach((checkpoint) => {
      if (checkpoint.radius <= 0) problems.push(`${where}: לנקודת האימות '${checkpoint.label}' רדיוס לא חוקי`);
    });

    /* ------------------------------ מודל השיעור ------------------------------ */

    if (mission.available && !mission.learningObjective.trim()) {
      problems.push(`${where}: שיעור זמין ללא מטרת למידה`);
    }
    if (mission.available && mission.teachesSkills.length === 0) {
      problems.push(`${where}: שיעור זמין שאינו מלמד אף מיומנות`);
    }
    if (mission.available && mission.assessment.length === 0) {
      problems.push(`${where}: שיעור זמין ללא כללי הערכה`);
    }
    if (mission.masteryCriteria.consecutiveSuccesses < 1) {
      problems.push(`${where}: קריטריון שליטה דורש לפחות ניסיון מוצלח אחד`);
    }
    // מיומנות שהשיעור מלמד לא יכולה להיות גם תנאי כניסה אליו.
    mission.teachesSkills.forEach((skill) => {
      if (mission.prerequisiteSkills.includes(skill)) {
        problems.push(`${where}: המיומנות '${skill}' מופיעה גם כתנאי כניסה וגם כמיומנות שהשיעור מלמד`);
      }
    });

    /* --------------------------- נוהל איבוד התמצאות --------------------------- */

    if (mission.successConditions.length === 0) {
      problems.push(`${where}: אין תנאי הצלחה מוגדר`);
    }
    if (mission.successConditions.includes('knownPoint') && mission.knownPoints.length === 0) {
      problems.push(`${where}: תנאי ההצלחה כולל 'knownPoint' אך אין נקודות מוכרות`);
    }
    mission.knownPoints.forEach((known) => {
      if (known.radius <= 0) problems.push(`${where}: לנקודה המוכרת '${known.label}' רדיוס לא חוקי`);
    });
    if (mission.declaredStart) {
      // ההיסט חייב להיות גדול מספיק כדי שהתבליט לא יתאים לגיליון, וקטן מספיק
      // כדי שהתאוששות מסודרת תספיק. מחוץ לטווח — התרגיל אינו התרגיל שהוגדר.
      const offset = distanceBetween(mission.declaredStart, mission.start);
      if (offset < 150 || offset > 250) {
        problems.push(`${where}: ההיסט בין הנקודה שבמפה למיקום האמיתי הוא ${offset.toFixed(1)} מ׳ — מחוץ לטווח 150–250 מ׳`);
      }
    }

    /* --------------------------------- תאורה --------------------------------- */

    if (mission.lighting.localHour < 0 || mission.lighting.localHour >= 24) {
      problems.push(`${where}: שעה מקומית מחוץ לטווח`);
    }
    if (mission.lighting.dayOfYear < 1 || mission.lighting.dayOfYear > 366) {
      problems.push(`${where}: יום בשנה מחוץ לטווח`);
    }
    if (mission.visibilityKm <= 0) problems.push(`${where}: ראות חייבת להיות חיובית`);
    if (mission.load.loadKg < 0) problems.push(`${where}: עומס שלילי`);

    /* ----------------------------- שער אישור התכנון ----------------------------- */

    if (mission.movement === 'static' && mission.planningGate) {
      problems.push(`${where}: משימה סטטית אינה מתכננת ציר ולכן אינה יכולה לשאת שער תכנון`);
    }
    if (mission.movement !== 'static' && mission.available && !mission.planningGate) {
      problems.push(`${where}: משימת ניווט זמינה ללא שער אישור תכנון`);
    }
    if (mission.planningGate && mission.planningGate.minSegments < 1) {
      problems.push(`${where}: שער התכנון דורש פחות ממקטע אחד`);
    }
    // שער שדורש פרט מאמת בלי שיהיו עוגנים בגזרה חוסם את החניך בלי מוצא.
    if (mission.planningGate?.requireAnchor && landmarks.length === 0) {
      problems.push(`${where}: השער דורש פרט מאמת אך אין עוגנים בגזרה`);
    }
  });

  // כל מיומנות שמישהו מלמד או דורש חייבת להיות קיימת בעץ. הטיפוסים תופסים מזהה
  // שגוי בקוד; כאן נתפסת גם רשומה שהגיעה מנתונים.
  const knownSkills = new Set<string>(SKILL_DEFINITIONS.map((skill) => skill.id));
  missions.forEach((mission) => {
    [...mission.prerequisiteSkills, ...mission.teachesSkills].forEach((skill) => {
      if (!knownSkills.has(skill)) problems.push(`${mission.code}: מיומנות '${skill}' אינה קיימת בעץ המיומנויות`);
    });
  });

  return problems;
}

const contentProblems = validateMissions(academyMissions);
if (contentProblems.length) {
  throw new Error(`תוכן משימות פגום:\n- ${contentProblems.join('\n- ')}`);
}

/**
 * מחילה על שדה הגובה את הפרופיל וה־seed של המשימה.
 *
 * **חייבת להיקרא לפני כל צרכן של התבליט** — לפני המנוע, לפני המפה ולפני
 * התחקיר. ה־seed אינו מועבר כפרמטר ל־`terrainHeight` בכוונה: הפונקציה מיובאת
 * ישירות בארבעה מקומות בלתי תלויים, והוספת פרמטר הייתה מסכנת חוסר עקביות בין
 * המפה לשטח.
 */
export function applyMissionTerrain(mission: MissionConfig): MissionConfig {
  const profile = findTerrainProfile(mission.terrainId) ?? MEDITERRANEAN_HILLS;
  setTerrainProfile(profile.seed === mission.seed ? profile : { ...profile, seed: mission.seed });
  return missionForActiveTerrain(mission);
}

/**
 * המשימה כפי שהיא בגזרה הפעילה.
 *
 * ב־seed הסקר זו המשימה עצמה, מילה במילה. ב־seed אחר **התוכן שנסקר ידנית אינו
 * בתוקף**: גל האבנים אינו במקום שנסקר, נקודות האימות מצביעות על פרטים שכבר לא
 * קיימים שם, והרגליים עם העקיפה המכוונת תוכננו מול אפיק שהוזז. לכן נדגם זוג
 * התחלה־יעד חדש **באותו אורך רגל**, והתוכן התלוי־סקר יורד — ומה שנשאר הוא בדיוק
 * מה שהכפתור מבטיח: ניווט חדש באותו קושי.
 */
export function missionForActiveTerrain(mission: MissionConfig): MissionConfig {
  if (isSurveyedTerrain()) return mission;
  const span = distanceBetween(mission.start, mission.goal);
  const sampled = span > 0 ? sampleMissionEndpoints(span, mission.seed) : null;
  if (!sampled) return mission;
  return {
    ...mission,
    start: sampled.start,
    goal: sampled.goal,
    goalFeatureId: null,
    checkpoints: [],
    requiredCheckpoints: 0,
    legs: [],
  };
}

/**
 * זהות הגזרה של המשימה — המפתח שתחתיו הגזרה המחושבת נשמרת באחסון.
 *
 * נגזרת בלי לגעת בתבליט, ולכן אפשר לשאול אותה לפני שהמשימה הופעלה — וזה בדיוק
 * מה שנדרש כדי לחמם את המטמון לפני הרינדור הראשון.
 */
export function missionTerrainIdentity(mission: MissionConfig) {
  const profile = findTerrainProfile(mission.terrainId) ?? MEDITERRANEAN_HILLS;
  return terrainIdentity(profile.seed === mission.seed ? profile : { ...profile, seed: mission.seed });
}

/** המשימה שמשמשת רק כרקע תלת־ממדי בתפריט הראשי */
export const previewMission = academyMissions[0];

export function findMission(missionId: string): MissionConfig | undefined {
  return academyMissions.find((mission) => mission.id === missionId);
}

/**
 * המשימות שנספרות בהתקדמות: זמינות ולא־טיוטה. תוכן שטרם אומת מול חומר הקורס
 * ניתן לשחקן אך אינו מזיז את המונה — ראו docs/COURSE_CONTENT_MATRIX.md.
 */
export const countedMissions = academyMissions.filter((mission) => mission.available && !mission.draft);

export const playableMissions = academyMissions.filter((mission) => mission.available);

/** רדיוס ההצלחה סביב היעד; 0 למשימה שאינה נמדדת בהגעה לנקודה */
export function reachRadius(mission: MissionConfig) {
  return mission.successCriteria.kind === 'reach-point' ? mission.successCriteria.successRadius : 0;
}

export function azimuthTolerance(mission: MissionConfig) {
  return mission.successCriteria.kind === 'reach-point' ? mission.successCriteria.azimuthToleranceDegrees : null;
}

export function identificationTargets(mission: MissionConfig) {
  return mission.successCriteria.kind === 'orient-and-identify' ? mission.successCriteria.targets : [];
}

/** הפרט שעומד ביעד המשימה, או null אם אין כזה */
export function goalFeature(mission: MissionConfig) {
  return mission.goalFeatureId === null ? null : findLandmark(mission.goalFeatureId) ?? null;
}

/**
 * הנקודה שהמפה והתדריך מציגים כנקודת ההתחלה.
 *
 * במשימת התאוששות זו **אינה** הנקודה שבה החניך באמת עומד — וזה כל התרגיל. כל
 * צרכן שמצייר את הציר או פותח אותו חייב לעבור דרך כאן ולא דרך `mission.start`.
 */
export function plannedStart(mission: MissionConfig) {
  return mission.declaredStart ?? mission.start;
}

/** האם המשימה מריצה נוהל איבוד התמצאות */
export function hasRecoveryProcedure(mission: MissionConfig) {
  return mission.knownPoints.length > 0 || mission.successConditions.includes('knownPoint');
}

/**
 * המיומנויות שנדרשות לשיעור ואינן נלמדות בו — הרשימה שמוצגת ככניסה לשיעור.
 * מוחזרת לפי סדר ההגדרה בעץ, כדי שהתצוגה לא תשתנה בין רינדורים.
 */
export function lessonPrerequisites(mission: MissionConfig): SkillId[] {
  return SKILL_DEFINITIONS
    .filter((skill) => (mission.prerequisiteSkills as string[]).includes(skill.id))
    .map((skill) => skill.id);
}
