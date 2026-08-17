import type { MissionConfig, WorldPoint } from '../types';

/**
 * שער אישור התכנון.
 *
 * החלטה מרכזית: השער בודק **שלמות** ולא **נכונות**. הוא דורש שלכל מקטע יהיה
 * אזימוט מוזן, אומדן מרחק ופרט מאמת — אבל אינו מסגיר את הערך הנכון ואינו מונע
 * יציאה עם אזימוט שגוי. ההפרש מהערך האמיתי נשמר ומוצג בתחקיר בלבד; אחרת השער
 * היה הופך למחשבון שפותר את התרגיל במקום החניך.
 */

export type PlanConditionId = 'segments' | 'azimuth' | 'pacing' | 'anchor';

export type PlanCondition = {
  id: PlanConditionId;
  label: string;
  met: boolean;
  /** ההסבר שמוצג ליד ה־X, כולל מספר המקטע החסר */
  detail: string;
};

export type PlanInput = {
  mission: MissionConfig;
  route: WorldPoint[];
  /** האזימוט שהוזן לכל מקטע, לפי אינדקס המקטע מ־0 */
  azimuthInputs: Record<number, string>;
  /** אומדן המרחק שהוזן לכל מקטע */
  distanceEstimates: Record<number, string>;
  /** מזהה העוגן המאמת שנבחר לכל מקטע */
  anchors: Record<number, string>;
};

const hasNumber = (value: string | undefined) => value !== undefined && value.trim() !== '' && Number.isFinite(Number(value));

/** רשימת המקטעים שחסר להם ערך, בניסוח שמצביע על המקטע ולא על הכלל */
function missingList(count: number, has: (index: number) => boolean) {
  const missing: number[] = [];
  for (let index = 0; index < count; index += 1) if (!has(index)) missing.push(index + 1);
  return missing;
}

export function evaluatePlan(input: PlanInput): PlanCondition[] {
  const gate = input.mission.planningGate;
  if (!gate) return [];
  const segments = Math.max(0, input.route.length - 1);
  const conditions: PlanCondition[] = [];

  conditions.push({
    id: 'segments',
    label: gate.minSegments === 1 ? 'ציר מסומן במפה' : `לפחות ${gate.minSegments} מקטעים בציר`,
    met: segments >= gate.minSegments,
    detail: segments === 0
      ? 'עדיין לא סומן ציר'
      : `${segments} מקטעים מתוך ${gate.minSegments} הנדרשים`,
  });

  if (gate.requireAzimuth) {
    const missing = missingList(segments, (index) => hasNumber(input.azimuthInputs[index]));
    conditions.push({
      id: 'azimuth',
      label: 'אזימוט מגנטי לכל מקטע',
      met: segments > 0 && missing.length === 0,
      detail: segments === 0
        ? 'אין מקטעים'
        : missing.length === 0 ? 'הוזן לכל המקטעים' : `חסר במקטע ${missing.join(', ')}`,
    });
  }

  if (gate.requirePacing) {
    const missing = missingList(segments, (index) => hasNumber(input.distanceEstimates[index]));
    conditions.push({
      id: 'pacing',
      label: 'אומדן מרחק וצעדים לכל מקטע',
      met: segments > 0 && missing.length === 0,
      detail: segments === 0
        ? 'אין מקטעים'
        : missing.length === 0 ? 'הוזן לכל המקטעים' : `חסר במקטע ${missing.join(', ')}`,
    });
  }

  if (gate.requireAnchor) {
    const missing = missingList(segments, (index) => Boolean(input.anchors[index]));
    conditions.push({
      id: 'anchor',
      label: 'פרט שטח מאמת לכל מקטע',
      met: segments > 0 && missing.length === 0,
      detail: segments === 0
        ? 'אין מקטעים'
        : missing.length === 0 ? 'נבחר לכל המקטעים' : `חסר במקטע ${missing.join(', ')}`,
    });
  }

  return conditions;
}

/** האם מותר לצאת לשטח */
export function planApproved(conditions: PlanCondition[]) {
  return conditions.every((condition) => condition.met);
}

/** ההודעה שמוצגת כשהיציאה נחסמת — מצביעה על התנאי החסר הראשון */
export function blockedMessage(conditions: PlanCondition[]) {
  const failing = conditions.find((condition) => !condition.met);
  return failing ? `${failing.label} — ${failing.detail}` : '';
}
