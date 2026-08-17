/**
 * עץ המיומנויות של הקורס — מקור אמת יחיד לפדגוגיה.
 *
 * עד כה `MissionConfig` הכיל גיאומטריה בלבד (start/goal/successRadius), ולכן כל
 * משימה חדשה נכתבה כ־one-off: לא היה שדה שמצהיר מה השיעור מלמד, מה נדרש כדי
 * להיכנס אליו ומה נדרש כדי לעבור אותו. כאן המיומנויות מוגדרות פעם אחת, עם
 * תלויות מפורשות ביניהן, וכל שיעור מפנה אליהן במזהה — כך ש־`tsc` נכשל על מזהה
 * שאינו קיים, ושומר הסף שבתחתית הקובץ נכשל על מעגל בתלויות.
 *
 * ⚠️ **אף צומת כאן לא אומת מול חומר הקורס.** לפי docs/COURSE_CONTENT_MATRIX.md
 * חומרי הקורס אינם קיימים בפרויקט, ולכן כל הצמתים נושאים `status: 'assumed'`
 * ו־`sourceRef: null`, ומוצגים בממשק כהנחה ולא כתוכנית מאושרת. צומת עובר
 * ל־`'verified'` רק יחד עם הפניה לשקף/עמוד — וברגע שהוא עובר, `tsc` דורש
 * שהמיומנות תשויך לשיעור (ראו `VERIFIED_SKILL_LESSONS` ב־missions.ts).
 */

/**
 * סטטוס הצומת:
 * `verified` — הוגדר מול חומר הקורס ויש לו `sourceRef`;
 * `assumed` — נוסח פנימית לצורך עקביות, מוצג בממשק כהנחה;
 * `unimplemented` — מופיע בתוכנית הלימודים אך אין לו עדיין מימוש במוצר.
 */
export type SkillStatus = 'verified' | 'assumed' | 'unimplemented';

export type SkillDefinition = {
  id: string;
  /** השם שבו המיומנות מוצגת לחניך */
  label: string;
  /** מה החניך יודע לעשות כשהוא שולט בה — משפט אחד מדיד */
  statement: string;
  /** המיומנויות שחייבות לבוא לפניה */
  requires: readonly string[];
  status: SkillStatus;
  /** איך המוצר מודד אותה בפועל; ריק כשאין עדיין מדידה */
  assessedBy: string;
  /** הפניה לשקף/עמוד בחומר הקורס. null = לא אומת */
  sourceRef: string | null;
};

/**
 * `as const` הוא מה שמייצר את טיפוס ה־`SkillId` ואת `VerifiedSkillId`: בלעדיו
 * שניהם היו מתמוטטים ל־`string` ולא הייתה שום אכיפה ברמת הטיפוסים.
 */
export const SKILL_DEFINITIONS = [
  {
    id: 'map-reading',
    label: 'קריאת מפה',
    statement: 'החניך מזהה על הגיליון קווי גובה, רשת, קנה מידה וסמלים, וקורא מהם צורת שטח.',
    requires: [],
    status: 'assumed',
    assessedBy: 'זיהוי פרטי שטח מסומנים במשימה 01a',
    sourceRef: null,
  },
  {
    id: 'map-orientation',
    label: 'הצפנת מפה והתמצאות',
    statement: 'החניך מסובב את הגיליון עד שהוא מתאים לשטח, בשגיאה שאינה עולה על רף המשימה.',
    requires: ['map-reading'],
    status: 'assumed',
    assessedBy: 'שגיאת ההצפנה הנמדדת ברגע היציאה לשטח (01a)',
    sourceRef: null,
  },
  {
    id: 'terrain-identification',
    label: 'זיהוי פרטי שטח',
    statement: 'החניך מתאים פרט שמסומן במפה אל הגוף שהוא רואה בשטח, ומכוון אליו.',
    requires: ['map-orientation'],
    status: 'assumed',
    assessedBy: 'מספר הזיהויים המוצלחים וסטיית הכוונון במעלות (01a)',
    sourceRef: null,
  },
  {
    id: 'handrail-walking',
    label: 'הליכה לאורך פרט קווי (מעקה)',
    statement: 'החניך בוחר פרט שטח קווי ומחזיק אותו לצידו עד לפרט שעוצר אותו.',
    requires: ['terrain-identification'],
    status: 'assumed',
    assessedBy: 'הגעה ליעד 01b והמרחק המרבי מציר השביל',
    sourceRef: null,
  },
  {
    id: 'azimuth',
    label: 'מדידת אזימוט וביצועו',
    statement: 'החניך מודד אזימוט על הגיליון, ממיר אותו לאזימוט מגנטי והולך לפיו בשגיאה שמתחת לרף.',
    requires: ['map-orientation'],
    status: 'assumed',
    assessedBy: 'הפרש במעלות בין האזימוט שהוזן לאזימוט המגנטי האמיתי של הרגל (02)',
    sourceRef: null,
  },
  {
    id: 'pacing',
    label: 'אומדן מרחק וספירת צעדים',
    statement: 'החניך מעריך מרחק שעבר בשגיאה שמתחת לרף, על בסיס כיול צעדים אישי מדוד.',
    requires: ['azimuth'],
    status: 'assumed',
    assessedBy: 'שגיאת אומדן המרחק באחוזים לכל מקטע, ודריל כיול 100 מ׳',
    sourceRef: null,
  },
  {
    id: 'route-selection',
    label: 'בחירת ציר',
    statement: 'החניך מפרק מרחק ארוך למקטעים, ולכל מקטע בוחר פרט שמאמת אותו.',
    requires: ['azimuth', 'pacing'],
    status: 'assumed',
    assessedBy: 'שער אישור התכנון ומספר נקודות האימות שנחצו בפועל (03)',
    sourceRef: null,
  },
  {
    id: 'resection',
    label: 'קביעת מיקום עצמי בחיתוך',
    statement: 'החניך מודד אזימוט אל שני עוגנים מזוהים לפחות, ומצליב אותם לקביעת מיקומו.',
    requires: ['azimuth', 'terrain-identification'],
    status: 'assumed',
    assessedBy: 'המרחק בין מרכז משולש השגיאה למיקום האמיתי, במטרים',
    sourceRef: null,
  },
  {
    id: 'lost-procedure',
    label: 'נוהל איבוד התמצאות',
    statement: 'החניך מכריז על איבוד התמצאות, עוצר, ומתאושש בחזרה לנקודה מוכרת באזימוט חוזר.',
    requires: ['resection', 'route-selection'],
    status: 'assumed',
    assessedBy: 'זמן מרגע הסטייה ועד ההכרזה, ושגיאת האזימוט החוזר במעלות (06)',
    sourceRef: null,
  },
  {
    id: 'night-navigation',
    label: 'ניווט בתנאי ראות מוגבלים',
    statement: 'החניך שומר כיוון ומרחק כשהראות אינה מאפשרת לזהות פרטים מרחוק.',
    requires: ['pacing', 'route-selection'],
    status: 'assumed',
    assessedBy: 'הגעה ליעד ומעבר בנקודות האימות בראות של 40 מ׳ (04)',
    sourceRef: null,
  },
  {
    id: 'independent-navigation',
    label: 'ניווט עצמאי',
    statement: 'החניך מתכנן ומבצע ניווט מלא בלי ליווי, כולל התאוששות מסטייה.',
    requires: ['lost-procedure', 'night-navigation'],
    status: 'unimplemented',
    assessedBy: '',
    sourceRef: null,
  },
] as const satisfies readonly SkillDefinition[];

export type SkillId = (typeof SKILL_DEFINITIONS)[number]['id'];

/**
 * המיומנויות שכבר אומתו מול חומר הקורס. כרגע — אף אחת, ולכן הטיפוס הוא `never`
 * וטבלת השיוך שב־missions.ts ריקה כדין. ברגע שצומת יסומן `'verified'`, הטיפוס
 * יקבל ערך ו־`tsc -b` ייכשל עד שהמיומנות תשויך לשיעור.
 */
export type VerifiedSkillId = Extract<(typeof SKILL_DEFINITIONS)[number], { status: 'verified' }>['id'];

export const skills: readonly SkillDefinition[] = SKILL_DEFINITIONS;

export function findSkill(id: SkillId): SkillDefinition | undefined {
  return SKILL_DEFINITIONS.find((skill) => skill.id === id);
}

export function skillLabel(id: SkillId) {
  return findSkill(id)?.label ?? id;
}

/**
 * שומר הסף של עץ המיומנויות. מחזיר רשימת בעיות; ריק = תקין.
 *
 * שתי הבדיקות שאי אפשר לבטא בטיפוסים: מעגל בתלויות, וצומת `verified` בלי
 * `sourceRef` — כלומר הצהרת אימות בלי מקור, שהיא בדיוק מה שהמסמך אוסר.
 */
export function validateSkills(definitions: readonly SkillDefinition[] = SKILL_DEFINITIONS): string[] {
  const problems: string[] = [];
  const byId = new Map(definitions.map((skill) => [skill.id, skill]));

  definitions.forEach((skill) => {
    if (!skill.label.trim()) problems.push(`${skill.id}: אין שם מוצג`);
    if (!skill.statement.trim()) problems.push(`${skill.id}: אין הצהרת שליטה`);
    if (skill.status === 'verified' && !skill.sourceRef) {
      problems.push(`${skill.id}: מסומן 'verified' ללא sourceRef — אימות ללא מקור`);
    }
    if (skill.status !== 'unimplemented' && !skill.assessedBy.trim()) {
      problems.push(`${skill.id}: מיומנות ממומשת חייבת דרך מדידה (assessedBy)`);
    }
    skill.requires.forEach((requirement) => {
      if (!byId.has(requirement)) problems.push(`${skill.id}: תלות '${requirement}' אינה קיימת`);
    });
  });

  // איתור מעגלים ב־DFS עם שלושה צבעים. מעגל בעץ מיומנויות פירושו שיעור שלעולם
  // לא ייפתח, ולכן הוא כשל טעינה ולא אזהרה.
  const state = new Map<string, 'open' | 'done'>();
  const visit = (id: string, trail: string[]) => {
    const current = state.get(id);
    if (current === 'done') return;
    if (current === 'open') {
      problems.push(`מעגל בתלויות המיומנויות: ${[...trail, id].join(' → ')}`);
      return;
    }
    state.set(id, 'open');
    byId.get(id)?.requires.forEach((requirement) => visit(requirement, [...trail, id]));
    state.set(id, 'done');
  };
  definitions.forEach((skill) => visit(skill.id, []));

  return problems;
}

const skillProblems = validateSkills();
if (skillProblems.length) {
  throw new Error(`עץ המיומנויות פגום:\n- ${skillProblems.join('\n- ')}`);
}

/** סדר טופולוגי של המיומנויות — סדר ההוראה שממנו נגזרת רשימת השיעורים */
export function skillOrder(definitions: readonly SkillDefinition[] = SKILL_DEFINITIONS): string[] {
  const byId = new Map(definitions.map((skill) => [skill.id, skill]));
  const ordered: string[] = [];
  const seen = new Set<string>();
  const visit = (id: string) => {
    if (seen.has(id)) return;
    seen.add(id);
    byId.get(id)?.requires.forEach(visit);
    ordered.push(id);
  };
  definitions.forEach((skill) => visit(skill.id));
  return ordered;
}

/**
 * המיומנויות שטרם אומתו — הרשימה שמלווה התוכן צריך לעבור עליה.
 *
 * ההשוואה עוברת דרך `SkillStatus` במפורש: `as const` מצמצם את הטיפוס לערכים
 * שקיימים בפועל, וכל עוד אין אף צומת מאומת הוא היה מכריז על ההשוואה כמיותרת —
 * וזה בדיוק הרגע שבו הפונקציה תפסיק להיות נכונה כשצומת ראשון יאומת.
 */
export function unverifiedSkills(): SkillId[] {
  return SKILL_DEFINITIONS
    .filter((skill) => (skill.status as SkillStatus) !== 'verified')
    .map((skill) => skill.id);
}
