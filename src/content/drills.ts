import { distanceBetween } from '../engine/coordinates';
import { CLEAR_MORNING, CLEAR_MORNING_VISIBILITY_KM, UNLOADED } from './lighting';
import { TRAINING_AREA_DECLINATION, TRAINING_SEED, TRAINING_TERRAIN_ID } from './missions';
import { landmarks } from './terrainFeatures';
import type { MissionConfig, WorldPoint } from '../types';

/**
 * דרילים — תרגול מיומנות בודדת ברפטיציות.
 *
 * כל יחידת תרגול בסימולטור הייתה ניווט מלא של 7–10 דקות, ולכן חניך שמתקשה בכיול
 * צעד או באומדן מרחק היה חייב לעבור ניווט שלם כדי לקבל ניסיון אחד. דריל הוא
 * ההפך: מיומנות אחת, חזרה קצרה, ומדד מספרי בסוף כל חזרה.
 *
 * ⚠️ פרוטוקול הכיול (אורך המקטע, מספר החזרות, יחידת הספירה) וסף שגיאת האומדן
 * לא אומתו מול חומר הקורס — ראו docs/COURSE_CONTENT_MATRIX.md.
 */

export type DrillId = 'pace-calibration' | 'distance-estimation';

/** אורך מסדרון הכיול, במטרים */
export const CALIBRATION_LEG_METERS = 100;

/** נקודת ההתחלה של מסדרון הכיול — שטח פתוח ומתון, נבחר בסקר scripts/checks/survey-open.ts */
export const CALIBRATION_START: WorldPoint = { x: 0, z: -960 };

/**
 * קצה המסדרון. הכיוון נבחר כך שהמקטע כמעט מישורי: הכיול האישי נמדד במישור,
 * ומדידה במדרון הייתה מזהמת אותו בקיצור הצעד.
 */
export const CALIBRATION_END: WorldPoint = { x: 0, z: -860 };

/** מספר החזרות המומלץ בדריל הכיול. ⚠️ ערך פנימי. */
export const CALIBRATION_RECOMMENDED_RUNS = 3;

/** משך מרבי לחזרה בדריל אומדן המרחקים, בשניות */
export const ESTIMATION_TIME_LIMIT_SECONDS = 90;

/**
 * הפרטים שדריל אומדן המרחקים מסמן: שלושה עוגנים ושני עצים בולטים.
 * העוגנים נלקחים מאותה רשומת נתונים שבונה אותם בעולם, ולכן המרחק שהחניך מנחש
 * הוא בדיוק המרחק שקיים בשטח.
 */
export const ESTIMATION_STAND: WorldPoint = { x: -400, z: -350 };

export type EstimationTarget = {
  id: string;
  label: string;
  position: WorldPoint;
  /** המרחק האמיתי מנקודת העמידה, במטרים */
  rangeMeters: number;
  kind: 'landmark' | 'tree';
};

/** שני עצים בולטים שנבחרו בסקר; מרחקיהם נמדדים מנקודת העמידה כמו כל פרט אחר */
const ESTIMATION_TREES: { id: string; label: string; position: WorldPoint }[] = [
  { id: 'lone-pine-near', label: 'האורן הבודד הקרוב', position: { x: -352, z: -268 } },
  { id: 'grove-edge-tree', label: 'העץ שבקצה החורש', position: { x: -498, z: -276 } },
];

export function estimationTargets(): EstimationTarget[] {
  const chosen = ['spur-ruin', 'ridge-water-tower', 'south-lookout'];
  const fromLandmarks: EstimationTarget[] = chosen
    .map((id) => landmarks.find((landmark) => landmark.id === id))
    .filter((landmark): landmark is NonNullable<typeof landmark> => Boolean(landmark))
    .map((landmark) => ({
      id: landmark.id,
      label: landmark.label,
      position: landmark.position,
      rangeMeters: distanceBetween(ESTIMATION_STAND, landmark.position),
      kind: 'landmark' as const,
    }));
  const fromTrees: EstimationTarget[] = ESTIMATION_TREES.map((tree) => ({
    ...tree,
    rangeMeters: distanceBetween(ESTIMATION_STAND, tree.position),
    kind: 'tree' as const,
  }));
  return [...fromLandmarks, ...fromTrees];
}

/** מרווח עמודי הסימון לאורך מסדרון הכיול, במטרים */
export const CALIBRATION_MARKER_SPACING_METERS = 10;

/**
 * משימת הרקע של הדריל.
 *
 * דריל אינו משימה: אין בו יעד, אין תכנון ואין תחקיר. הוא בכל זאת עובר דרך
 * `MissionConfig` כדי שהמנוע, העולם ומודל התנועה יהיו **בדיוק אותם** — כיול שנמדד
 * על מודל תנועה אחר אינו כיול.
 */
function drillMission(overrides: Partial<MissionConfig>): MissionConfig {
  return {
    id: 'drill',
    index: 0,
    code: 'דריל',
    title: 'דריל',
    subtitle: '',
    description: '',
    duration: '',
    biome: 'mountain',
    terrainId: TRAINING_TERRAIN_ID,
    seed: TRAINING_SEED,
    difficulty: 'בסיסי',
    available: false,
    draft: true,
    movement: 'free',
    start: { ...CALIBRATION_START },
    goal: { ...CALIBRATION_END },
    goalFeatureId: null,
    goalDeliveredAsNiz: false,
    positionAid: 'none',
    magneticDeclination: TRAINING_AREA_DECLINATION,
    visibilityKm: CLEAR_MORNING_VISIBILITY_KM,
    lighting: CLEAR_MORNING,
    load: UNLOADED,
    declaredStart: null,
    knownPoints: [],
    successConditions: ['goal'],
    planningGate: null,
    showsPaceReadout: false,
    corridor: null,
    learningObjective: '',
    prerequisiteSkills: [],
    teachesSkills: [],
    assessment: [],
    masteryCriteria: { consecutiveSuccesses: 1, maxMeanAzimuthErrorDegrees: null, maxPacingErrorPercent: null, sourceRef: null },
    phases: ['דריל'],
    objective: { skill: '', summary: '', steps: [] },
    checkpoints: [],
    requiredCheckpoints: 0,
    legs: [],
    catchingFeature: null,
    successCriteria: { kind: 'reach-point', successRadius: 20, azimuthToleranceDegrees: 5, azimuthGraded: false },
    ...overrides,
  };
}

/** מסדרון הכיול: 100 מ׳ מסומנים, בלי אף מד על המסך */
export function calibrationMission(): MissionConfig {
  return drillMission({
    id: 'drill-pace-calibration',
    title: DRILL_TITLES['pace-calibration'],
    teachesSkills: ['pacing'],
    corridor: {
      from: { ...CALIBRATION_START },
      to: { ...CALIBRATION_END },
      markerSpacingMeters: CALIBRATION_MARKER_SPACING_METERS,
    },
  });
}

/** דריל אומדן המרחקים: עמידה במקום, חמישה פרטים בשדה הראייה */
export function estimationMission(): MissionConfig {
  return drillMission({
    id: 'drill-distance-estimation',
    title: DRILL_TITLES['distance-estimation'],
    movement: 'static',
    start: { ...ESTIMATION_STAND },
    goal: { ...ESTIMATION_STAND },
    teachesSkills: ['pacing'],
  });
}

export const DRILL_TITLES: Record<DrillId, string> = {
  'pace-calibration': 'כיול 100 מ׳',
  'distance-estimation': 'אומדן מרחקים בעין',
};

export const DRILL_SUBTITLES: Record<DrillId, string> = {
  'pace-calibration': 'הולכים מקטע מדוד וסופרים בעצמכם — בלי אף מד על המסך',
  'distance-estimation': 'חמישה פרטים בשדה הראייה, אומדן לכל אחד, ומדד ההטיה האישי שלכם',
};
