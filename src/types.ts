import type { SkillId } from './content/skills';

export type WorldPoint = {
  x: number;
  z: number;
};

/**
 * דגימת מסלול מתועדת.
 *
 * בלי חותמת זמן וכיוון מבט אי אפשר לענות על השאלה שהתחקיר קיים בשבילה — «מתי
 * ולאן הסתכלתי כשאיבדתי את הציר» — ולכן הדגימה נושאת גם ‎t‎, ‎heading‎ ו־‎pitch‎
 * ולא רק מיקום.
 */
export type PathSample = WorldPoint & {
  /** שניות מתחילת התנועה (שעון המנוע, לא שעון הקיר) */
  t: number;
  /** אזימוט ציר ההליכה ברגע הדגימה */
  heading: number;
  /** זווית המבט האנכית ברגע הדגימה */
  pitch: number;
};

/** סוגי האירועים שהמנוע ושכבת הממשק רושמים לאורך הניסיון */
export type MissionEventKind =
  | 'waypoint'
  | 'checkpoint'
  | 'goal-near'
  | 'slope-blocked'
  | 'route-change'
  | 'story-change'
  | 'orientation-commit'
  | 'position-fix'
  | 'orientation-lost'
  /** החניך הכריז «איבדתי התמצאות» ופתח את נוהל העצירה */
  | 'lost-declared'
  /** החניך סיים את ארבעת שלבי נוהל העצירה ויצא חזרה לשטח */
  | 'lost-resolved'
  /** החניך חזר לנקודה מוכרת */
  | 'known-point'
  /** החניך מדד אזימוט אל עוגן מזוהה */
  | 'azimuth-sight'
  /** החניך סימן סיום מקטע ומסר אומדן מרחק */
  | 'leg-mark'
  /** החניך אישר מעבר ליד העוגן שהצהיר עליו בסיפור הדרך */
  | 'anchor-confirm'
  /** החניך הכריז על פרט שטח שגוי בנקודת זיהוי */
  | 'misidentification';

export type MissionEvent = {
  kind: MissionEventKind;
  /** שניות משעון המנוע */
  t: number;
  /** המרחק המצטבר ברגע האירוע, במטרים */
  distance: number;
  label: string;
  id?: string;
  /** סטייה במטרים, כשהיא רלוונטית לאירוע */
  offsetMeters?: number;
};

/**
 * אפיזודת סטייה מהציר, לפי docs/NAVIGATION_DEBRIEF_RULES.md.
 *
 * `corrected` — החניך חזר לציר בעצמו; `replanned` — הוא עדכן את התכנון או את
 * סיפור הדרך אחרי הסטייה, כלומר שינוי מודע; `unnoticed` — הסטייה נמשכה עד הסוף.
 */
export type DeviationEpisode = {
  startDistance: number;
  startSeconds: number;
  maxLateralMeters: number;
  classification: 'corrected' | 'replanned' | 'unnoticed';
  /** המרחק המצטבר שבו החניך חזר אל תוך הסף; null אם לא חזר */
  recoveredDistance: number | null;
};

/**
 * פרט שטח שהחניך מתבקש לזהות: מסומן במפה, קיים בעולם התלת־ממדי,
 * והזיהוי נמדד בזווית בין כיוון המבט לבין הכיוון האמיתי אל הפרט.
 */
export type IdentificationTarget = {
  id: string;
  label: string;
  /** מה החניך אמור לחפש בגיליון המפה */
  mapHint: string;
  position: WorldPoint;
  /** גובה נקודת הכוונון מעל פני הקרקע המקומיים, במטרים */
  aimHeight: number;
  /** רוחב חרוט הכוונון סביב הפרט, במעלות */
  toleranceDegrees: number;
};

/**
 * נקודת אימות: פרט שטח שהציר תוכנן לעבור לידו, כך שמעבר לידו מאשר לחניך
 * שהוא על הציר — ואי־מעבר לידו הוא הסימן המוקדם לסטייה.
 */
export type RouteCheckpoint = {
  id: string;
  label: string;
  /** מה נראה בשטח בנקודה הזו */
  description: string;
  position: WorldPoint;
  /** המרחק שבתוכו נחשב שהחניך עבר ליד הנקודה, במטרים */
  radius: number;
  /**
   * ‏`identification` — פרט שצריך **לזהות** בדרך; `verification` — פרט שמעבר
   * לידו **מאשר** שהחניך על הציר, ואי־מעבר לידו הוא הסימן המוקדם לסטייה.
   * ⚠️ ההבחנה בין השניים לא אומתה מול חומר הקורס.
   */
  kind: 'identification' | 'verification';
  /** מקומה ברצף הציר, החל מ־1 */
  order: number;
  /**
   * מזהה העוגן שהנקודה נשענת עליו, כשהיא נשענת על אחד. כשלעוגן יש פרטים דומים
   * בגזרה, ההגעה אליה פותחת שאלת אימות: «איזה פרט זה?» מבין המועמדים הדומים.
   */
  landmarkId?: string;
};

/** צורת היעד של מקטע — קובעת איזו שיטת ניווט מתאימה לו */
export type LegTargetKind = 'linear' | 'point' | 'area';

/**
 * מקטע מתוכנן במודל המשימה.
 *
 * מנווט מנוסה כמעט לעולם אינו מכוון ישירות לנקודה קטנה: הוא מכוון **בכוונה** לצד
 * אחד של פרט שטח קווי (פגיעה מכוונת), פוגע בו ואז יודע לאיזה כיוון לפנות; הוא
 * מכוון לפרט גדול סמוך ליעד (נקודת התקפה) וממנו עושה מקטע קצר ומדויק; והוא מוודא
 * שמאחורי היעד יש פרט עוצר שיאמר לו «עברת מדי». שלושת המושגים האלה לא היו קיימים
 * במודל המשימה כלל, ולכן החניך התאמן רק בשיטה הפחות אמינה.
 *
 * ⚠️ המונחים «פגיעה מכוונת», «נקודת התקפה» ו«פרט עוצר», וכן זווית ההסטה, לא
 * אומתו מול חומר הקורס — ראו docs/COURSE_CONTENT_MATRIX.md.
 */
export type MissionLeg = {
  id: string;
  label: string;
  target: WorldPoint;
  targetKind: LegTargetKind;
  /** פרט גדול וקל לזיהוי סמוך ליעד, שממנו עושים מקטע קצר ומדויק */
  attackPoint: WorldPoint | null;
  /** מזהה הפרט הקווי שמאחורי היעד — «עברת מדי» */
  catchingFeature: string | null;
  /** לאיזה צד להסיט את האזימוט בכוונה */
  aimOffSide: 'left' | 'right' | null;
  /** בכמה מעלות */
  aimOffDegrees: number | null;
};

/**
 * הפרש הצפונים בגזרת המשימה — ההפרש בין הצפון המגנטי לצפון הרשת.
 *
 * לא מספר בודד: ההצהרה נודדת בכל שנה, ולכן הערך נשמר יחד עם עידן הייחוס ועם
 * הנדידה השנתית, ומחושב לשנה הנוכחית. `sourceRef` הוא המקור החיצוני שממנו נלקח
 * הערך; null פירושו שהערך נקבע פנימית ואינו ערך הוראה.
 */
export type MagneticDeclination = {
  /** מעלות בעידן הייחוס. חיובי = הצפון המגנטי ממזרח לצפון הרשת */
  declinationDeg: number;
  epochYear: number;
  /** נדידה שנתית במעלות (חיובי = מזרחה) */
  annualDriftDeg: number;
  /** מקור חיצוני נקוב, למשל דגם IGRF; null = לא אומת */
  sourceRef: string | null;
};

export type MissionObjective = {
  /** המיומנות שהמשימה מאמנת — שם אחד, לא רשימה */
  skill: string;
  summary: string;
  steps: string[];
};

/**
 * נקודה שהחניך מכיר ויכול לחזור אליה — הבסיס לנוהל ההתאוששות.
 *
 * בניגוד ל־`RouteCheckpoint`, שמאשרת שהחניך על הציר, נקודה מוכרת היא **יעד
 * חלופי**: הגעה אליה סוגרת את תרגיל ההתאוששות בהצלחה גם בלי להגיע ליעד המקורי.
 */
export type KnownPoint = {
  id: string;
  label: string;
  /** מה החניך רואה כשהוא מגיע אליה */
  description: string;
  position: WorldPoint;
  /** המרחק שבתוכו נחשב שהחניך חזר אליה, במטרים */
  radius: number;
};

/**
 * מה סוגר את המשימה בהצלחה, לפי docs/NAVIGATION_DEBRIEF_RULES.md:
 * `goal` — הגעה ליעד; `knownPoint` — חזרה לנקודה מוכרת; `startReturn` — חזרה
 * לנקודת הזינוק. תרגיל התאוששות מסתיים בהצלחה גם בשתי האחרונות.
 */
export type SuccessCondition = 'goal' | 'knownPoint' | 'startReturn';

/**
 * כלל הערכה יחיד. `metric` הוא המדד שהתחקיר כבר מחשב, ולכן כלל חדש אינו דורש
 * חישוב חדש — רק סף. סף ללא `sourceRef` מוצג בממשק כלא־מאומת.
 */
export type AssessmentMetric =
  | 'orientation-error-degrees'
  | 'identifications'
  | 'distance-to-goal-meters'
  | 'mean-azimuth-error-degrees'
  | 'checkpoints-passed'
  | 'pacing-error-percent'
  | 'position-fix-error-meters'
  | 'lost-declaration-seconds';

export type AssessmentRule = {
  id: string;
  label: string;
  metric: AssessmentMetric;
  /** הסף שמעליו (או מתחתיו, ב־`atLeast`) הכלל נכשל */
  threshold: number;
  /** `atMost` — ערך גדול מהסף הוא כישלון; `atLeast` — ערך קטן ממנו הוא כישלון */
  direction: 'atMost' | 'atLeast';
  unit: string;
  /** הפניה לחומר הקורס; null = סף פנימי שאינו ערך הוראה */
  sourceRef: string | null;
};

/**
 * מה נדרש כדי לומר שהחניך **שולט** בשיעור, בניגוד ל«סיים אותו פעם אחת».
 * ⚠️ כל הערכים כאן פנימיים — ראו docs/COURSE_CONTENT_MATRIX.md.
 */
export type MasteryCriteria = {
  /** כמה ניסיונות מוצלחים **רצופים** נדרשים */
  consecutiveSuccesses: number;
  /** תקרת שגיאת האזימוט הממוצעת על פני אותם ניסיונות; null = לא נמדד בשיעור */
  maxMeanAzimuthErrorDegrees: number | null;
  /** תקרת שגיאת אומדן המרחק באחוזים; null = לא נמדד בשיעור */
  maxPacingErrorPercent: number | null;
  sourceRef: string | null;
};

/**
 * תנאי התאורה של המשימה — מקור אמת יחיד לשמש, לצל ולשמיים.
 *
 * מיקום השמש **אינו** נשמר כאזימוט וגובה, מפני שצירוף שרירותי של השניים אינו
 * אפשרי בקו רוחב נתון (למשל אזימוט 312° בגובה 36° בקו רוחב 32°צ). במקום זה
 * נשמרים מקום, תאריך ושעה, והזוויות מחושבות מהם באלגוריתם NOAA.
 */
export type MissionLighting = {
  /** מעלות; חיובי = צפון */
  latitude: number;
  /** מעלות; חיובי = מזרח */
  longitude: number;
  /** היום בשנה, 1–365 */
  dayOfYear: number;
  /** שעה מקומית עשרונית, 0–24 */
  localHour: number;
  /** אזור זמן במעלות שעה מ־UTC (ישראל: +2 בחורף, +3 בקיץ) */
  utcOffsetHours: number;
  /** מכפיל האור הסביבתי — יורד בלילה */
  ambientScale: number;
  /** שם הפריסט כפי שהוא מוצג בממשק */
  preset: string;
};

/**
 * שער אישור התכנון — מה חייב להיות בכרטיס הניווט לפני היציאה לשטח.
 *
 * מדריך אינו משחרר חניך לשטח לפני שהוא בודק את הכרטיס: מקטעים, אזימוטים,
 * מרחקים ופרט מאמת לכל מקטע. עד כה סגירת המפה פשוט הדליקה `started`, וחניך יכול
 * היה לצאת עם ציר של שתי נקודות שנוצר בלחיצה אחת, בלי אזימוט אחד שהוזן.
 *
 * `null` = משימה ללא תכנון ציר (משימה סטטית).
 * ⚠️ מספר המקטעים המינימלי והדרישה לפרט מאמת לא אומתו מול חומר הקורס.
 */
export type PlanningGate = {
  minSegments: number;
  requireAzimuth: boolean;
  /** אומדן מרחק וצעדים לכל מקטע */
  requirePacing: boolean;
  /** פרט שטח מאמת לכל מקטע, מתוך עוגני הגזרה */
  requireAnchor: boolean;
};

/**
 * העומס הפיזי שהמשימה מטילה. מזין את מודל העייפות: מהירות, אורך צעד ואמפליטודת
 * הסחיפה כולם נגזרים ממנו.
 * ⚠️ ערכים פנימיים — ראו docs/COURSE_CONTENT_MATRIX.md.
 */
export type MissionLoad = {
  /** משקל הציוד על הגב, בק״ג */
  loadKg: number;
  /** מגבלת הזמן למשימה בשניות; null = ללא לחץ זמן */
  timeLimitSeconds: number | null;
};

/**
 * מה המפה מוסרת לחניך על מיקומו:
 * `live` — חץ מיקום־וכיוון חי (מצב אימון מפורש בלבד; הופך את המפה ל־GPS),
 * `lastConfirmed` — רק נקודת האימות האחרונה שהחניך עצמו הצהיר עליה,
 * `none` — המפה אינה מוסרת מיקום כלל.
 */
export type PositionAid = 'live' | 'lastConfirmed' | 'none';

/**
 * מה נדרש כדי לסגור את המשימה. משימה סטטית אינה נמדדת בהגעה לנקודה,
 * ולכן קריטריון ההצלחה הוא טיפוס נפרד ולא רדיוס סביב היעד.
 */
export type SuccessCriteria =
  | {
      kind: 'reach-point';
      /** מרחק מרבי מהיעד בסיום, במטרים */
      successRadius: number;
      /** רף הדיוק באזימוט שמוצג בתדריך, במעלות. ערך זמני — ראו docs/COURSE_CONTENT_MATRIX.md */
      azimuthToleranceDegrees: number;
      /**
       * כשהוא true, האזימוט שהחניך הזין נבדק מול האזימוט האמיתי של הרגל והוא
       * תנאי הצלחה — ולא רק נתון בתחקיר.
       */
      azimuthGraded: boolean;
    }
  | {
      kind: 'orient-and-identify';
      targets: IdentificationTarget[];
      requiredIdentifications: number;
      /** סף שגיאת ההצפנה, במעלות. ערך זמני — ראו docs/COURSE_CONTENT_MATRIX.md */
      maxOrientationErrorDegrees: number;
    };

export type MissionConfig = {
  id: string;
  /** מספר סידורי לסידור הרשימה בלבד */
  index: number;
  /** הקוד המוצג לחניך, למשל '01a' */
  code: string;
  title: string;
  subtitle: string;
  description: string;
  duration: string;
  biome: 'mountain' | 'desert' | 'forest' | 'night';
  /**
   * פרופיל השטח שהמשימה רצה עליו, מתוך `src/engine/terrainProfile.ts`.
   * `biome` נשאר כתווית תצוגה בלבד; זה השדה שבאמת בוחר את העולם.
   */
  terrainId: string;
  /**
   * ה־seed של הגזרה. אותו seed מייצר עולם זהה ביט־לביט; seed אחר מייצר גזרה
   * שונה באותו קושי — כך ניסיון חוזר יכול להיות «אותו עולם בדיוק» או «ניווט חדש».
   */
  seed: number;
  difficulty: 'בסיסי' | 'בינוני' | 'מתקדם';
  available: boolean;
  /**
   * תוכן שטרם אומת מול חומרי הקורס. משימת טיוטה ניתנת לשחקן ומסומנת ככזו
   * בממשק, אך אינה נספרת בהתקדמות — ראו docs/COURSE_CONTENT_MATRIX.md.
   */
  draft: boolean;
  /** 'static' מקבע את החניך בנקודת ההתחלה; המבט נשאר חופשי */
  movement: 'static' | 'free';
  start: WorldPoint;
  goal: WorldPoint;
  /**
   * מזהה הפרט שעומד ביעד, מתוך src/content/terrainFeatures.ts. בלעדיו היעד הוא
   * זוג קואורדינטות בלבד והחניך מגלה שהגיע רק מהודעת מערכת — היפוך של הלוגיקה
   * הנלמדת. null במשימה שאין בה יעד להגיע אליו.
   */
  goalFeatureId: string | null;
  /** מה המפה מוסרת על מיקום החניך */
  positionAid: PositionAid;
  /**
   * כשהוא true היעד נמסר בתדריך כ**נ.צ. בלבד**, והחניך משרטט אותו בעצמו על
   * הגיליון. המפה אינה מציירת את היעד עד שהוא סימן אותו, והתחקיר מדווח את שגיאת
   * השרטוט במטרים — מיומנות שער הכניסה לכל ניווט.
   */
  goalDeliveredAsNiz: boolean;
  magneticDeclination: MagneticDeclination;
  /** ראות מטאורולוגית בק״מ; ממנה נגזרת צפיפות הערפל האטמוספרי */
  visibilityKm: number;
  /** שמות שלבי המשימה, לפי הסדר. ה־HUD גוזר מהם את מונה השלבים */
  phases: string[];
  objective: MissionObjective;
  /** נקודות האימות והזיהוי שתוכננו לאורך הציר; ריק במשימה שאין בה ציר מתוכנן */
  checkpoints: RouteCheckpoint[];
  /**
   * כמה נקודות אימות חייב החניך לעבור כדי שהריצה תיחשב הצלחה **מלאה**. ריצה
   * שהגיעה ליעד אך דילגה עליהן מוצגת בנפרד.
   * ⚠️ הרף לא אומת מול חומר הקורס.
   */
  requiredCheckpoints: number;
  /** המקטעים המתוכננים, עם נקודת התקפה, פרט עוצר והסטה מכוונת; ריק כשאין */
  legs: MissionLeg[];
  /**
   * הפרט העוצר שמעבר ליעד — כשהחניך חוצה אותו הוא **עבר** את היעד.
   * null במשימה שאין בה פרט כזה.
   */
  catchingFeature: { label: string; position: WorldPoint; radius: number } | null;
  successCriteria: SuccessCriteria;

  /* ------------------------------- מודל השיעור (LessonConfig) ------------------------------- */

  /**
   * משפט אחד מדיד שמצהיר מה החניך ידע לעשות בסוף השיעור. **חובה** ולא ריק:
   * שומר הסף שב־missions.ts פוסל שיעור זמין בלעדיו.
   */
  learningObjective: string;
  /** המיומנויות שחייבות להיות בידי החניך לפני הכניסה לשיעור */
  prerequisiteSkills: SkillId[];
  /** המיומנויות שהשיעור עצמו מאמן */
  teachesSkills: SkillId[];
  /** כללי ההערכה שהשיעור נמדד בהם */
  assessment: AssessmentRule[];
  masteryCriteria: MasteryCriteria;

  /* --------------------------------- תנאי שטח ותאורה --------------------------------- */

  lighting: MissionLighting;
  load: MissionLoad;
  /** תנאי המעבר לשטח; null במשימה שאין בה תכנון ציר */
  planningGate: PlanningGate | null;
  /**
   * מסדרון מדוד ומסומן בשטח. קיים בדרילים בלבד: מקטע של 100 מ׳ עם עמודי סימון
   * כל 10 מ׳, שעליו החניך מודד את כיול הצעדים האישי שלו במקום לקבל אותו מנוסחה.
   */
  corridor: { from: WorldPoint; to: WorldPoint; markerSpacingMeters: number } | null;
  /**
   * האם ה־HUD מציג את מוני המרחק והצעדים.
   *
   * **שניהם יחד או אף אחד**: מונה הצעדים הוא אותו מד מרחק כפול בקבוע, ולכן
   * הסתרת אחד מהם בלבד אינה מסתירה דבר. כשהם כבויים, אומדן המרחק עובר לחניך
   * והמערכת מודדת את הפער — זה כל התרגיל.
   */
  showsPaceReadout: boolean;

  /* ----------------------------- נוהל איבוד התמצאות (L6) ----------------------------- */

  /**
   * הנקודה שהמפה והתדריך מציגים כנקודת ההתחלה. במשימת התאוששות היא **אינה**
   * המיקום האמיתי: החניך מתחיל בהיסט ממנה ואינו יודע היכן הוא. null = המפה
   * מציגה את נקודת ההתחלה האמיתית.
   */
  declaredStart: WorldPoint | null;
  /** הנקודות המוכרות שאפשר לחזור אליהן; ריק במשימה שאין בה נוהל התאוששות */
  knownPoints: KnownPoint[];
  /** מה סוגר את המשימה בהצלחה. `['goal']` הוא ברירת המחדל ההיסטורית. */
  successConditions: SuccessCondition[];
};

export type AimState = {
  targetId: string;
  /** הזווית בין ציר המבט לבין הכיוון אל הפרט, במעלות */
  offsetDegrees: number;
};

/** הממשק שהמנוע חושף לשכבת הממשק לצורך פעולות נקודתיות בזמן אמת */
export type MissionControls = {
  getAim: () => AimState | null;
  /** העוגן שהרטיקל מכוון אליו כרגע, לצורך מדידת אזימוט */
  getLandmarkAim: () => AimState | null;
  /** המסלול המוקלט במלואו — נקרא ברגע סיום המשימה */
  getPath: () => PathSample[];
  getCheckpointsPassed: () => string[];
  /** הנקודות המוכרות שהחניך הגיע אליהן — תנאי הצלחה בתרגיל ההתאוששות */
  getKnownPointsReached: () => string[];
  setPlannedRoute: (points: WorldPoint[]) => void;
  /** נגן השחזור; קיים במצב `replay` בלבד */
  getReplay: () => ReplayHandle | null;
};

/** מה שמסך התחקיר צריך כדי לשלוט בשחזור התלת־ממדי */
export type ReplayHandle = {
  time: number;
  speed: 1 | 4 | 16;
  playing: boolean;
  readonly duration: number;
  readonly sampleCount: number;
  seek: (time: number) => void;
};

export type Telemetry = {
  position: WorldPoint;
  /**
   * כיוון הגוף — ציר ההליכה. זה גם הערך שהמצפן מציג, מפני שמצפן מוצמד לגוף
   * ואינו מסתובב עם הראש.
   */
  heading: number;
  /** זווית המבט ביחס לציר הגוף, במעלות. חיובי = מבט ימינה מהציר */
  lookYaw: number;
  /** הסחיפה המצטברת שהשטח הזריק לציר ההליכה מאז תחילת המשימה, במעלות (מסומן) */
  driftDegrees: number;
  /** מרחק מפה מצטבר (מישורי) */
  distanceWalked: number;
  /** מרחק שטח מצטבר (משופע) — זה מה שהרגליים עברו */
  surfaceWalked: number;
  steps: number;
  elapsedSeconds: number;
  /** המרחק האווירי אל היעד; null במשימה שאינה נמדדת בהגעה לנקודה */
  distanceToGoal: number | null;
  isRunning: boolean;
  slopeBlocked: boolean;
  mouseLookActive: boolean;
  /**
   * העייפות המצטברת, 0–1. נגזרת ממרחק השטח, מהעומס על הגב ומהטיפוס המצטבר,
   * ומזינה שלושה מקומות: מהירות ההליכה, אורך הצעד ואמפליטודת הסחיפה.
   */
  fatigue: number;
  /** הטיפוס האנכי המצטבר בפועל, במטרים */
  climbMeters: number;
  /** השעה המקומית בגזרה, בשעות עשרוניות — נדרשת לניווט לפי שמש */
  localHour: number;
};

/** בחירה בשאלת אימות הזיהוי — הפרט שנבחר מול הפרט הנכון */
export type IdentificationChoice = {
  checkpointId: string;
  chosenId: string;
  correctId: string;
  correct: boolean;
  /** המרחק בין הפרט שנבחר לפרט הנכון, במטרים */
  errorMeters: number;
};

export type IdentificationResult = {
  id: string;
  label: string;
  identified: boolean;
  attempts: number;
  /** סטיית הכוונון ברגע הזיהוי המוצלח, במעלות */
  errorDegrees: number | null;
};

/**
 * אימות מיקום עצמי: החניך הצהיר על מיקומו במפה, והמערכת שמרה לצידו את המיקום
 * האמיתי. שגיאת ההערכה אינה נחשפת לחניך עד התחקיר.
 */
export type PositionFix = {
  declared: WorldPoint;
  actual: WorldPoint;
  errorMeters: number;
  /** המרחק שנצבר עד לרגע האימות, במטרים */
  atDistance: number;
  /** שניות מתחילת המשימה */
  t: number;
};

/**
 * מדידת אזימוט אל עוגן מזוהה — הפעולה שממנה נבנה חיתוך אחורי.
 *
 * `magneticAzimuth` הוא מה שהחניך קורא במצפן; `trueGridAzimuth` הוא הערך הנכון,
 * ואינו נחשף לו עד התחקיר.
 */
export type AzimuthSight = {
  landmarkId: string;
  landmarkLabel: string;
  /** האזימוט המגנטי שנמדד אל הפרט, במעלות */
  magneticAzimuth: number;
  /** אזימוט הרשת האמיתי מהמיקום בפועל אל הפרט */
  trueGridAzimuth: number;
  /** מאיפה נמדד — נשמר כדי לחשב את שגיאת החיתוך */
  from: WorldPoint;
  /** המרחק לפרט ברגע המדידה, במטרים */
  rangeMeters: number;
  t: number;
};

/**
 * תוצאת חיתוך: הצטלבות שני קווי אזימוט או יותר, ומשולש השגיאה שנוצר ביניהם.
 */
export type ResectionFix = {
  /** מזהי הפרטים שהשתתפו בחיתוך */
  landmarkIds: string[];
  /** מרכז משולש השגיאה — התשובה שהחניך מקבל */
  estimate: WorldPoint;
  actual: WorldPoint;
  /** המרחק בין ההערכה למיקום האמיתי, במטרים */
  errorMeters: number;
  /** היקף משולש השגיאה, במטרים; 0 בחיתוך של שני קווים */
  trianglePerimeterMeters: number;
  /** ההפרש הזוויתי הקטן ביותר בין זוג קווים שהשתתפו, במעלות */
  minSeparationDegrees: number;
  t: number;
};

/**
 * הכרזת איבוד התמצאות ונוהל העצירה שנפתח בעקבותיה.
 *
 * `secondsFromDeviation` הוא המדד שמדריך באמת מסתכל עליו — כמה זמן לקח לחניך
 * להודות שהוא לא יודע איפה הוא. null כשהחניך כלל לא סטה מעל הסף.
 */
export type OrientationStop = {
  /** שניות משעון המנוע ברגע ההכרזה */
  t: number;
  /** המרחק המצטבר ברגע ההכרזה */
  distance: number;
  position: WorldPoint;
  /** הנקודה האחרונה שהחניך הצהיר שזיהה בוודאות */
  lastKnownId: string;
  lastKnownLabel: string;
  /** אומדן החניך למרחק שעבר מאז אותה נקודה, במטרים */
  estimatedMetersSince: number;
  /** המרחק האמיתי מאותה נקודה אל מקום ההכרזה */
  actualMetersSince: number;
  /** האזימוט החוזר שהחניך הזין, מגנטי */
  backAzimuth: number;
  /** האזימוט המגנטי הנכון אל אותה נקודה */
  correctBackAzimuth: number;
  /** שניות מרגע שהסטייה חצתה את הסף ועד ההכרזה; null אם לא הייתה סטייה כזו */
  secondsFromDeviation: number | null;
};

/** סימון סיום מקטע: מה החניך העריך שעבר מול מה שעבר באמת */
export type LegMark = {
  /** מספר המקטע כפי שהוא מוצג, החל מ־1 */
  index: number;
  position: WorldPoint;
  /** אומדן החניך למרחק המקטע, במטרים; null אם לא הזין */
  estimatedMeters: number | null;
  /** אומדן החניך למספר הצעדים; null אם לא הזין */
  estimatedSteps: number | null;
  /** המרחק שנצעד בפועל במקטע, במטרים */
  actualMeters: number;
  /** המרחק שתוכנן למקטע על הגיליון */
  plannedMeters: number | null;
  t: number;
};

/** אישור מעבר ליד העוגן שהוצהר לאותו מקטע בסיפור הדרך */
export type AnchorConfirmation = {
  segmentIndex: number;
  anchorId: string;
  anchorLabel: string;
  position: WorldPoint;
  /** המרחק בפועל בין נקודת האישור לעוגן, במטרים */
  distanceMeters: number;
  t: number;
};

/**
 * ניתוח האזימוט של מקטע מתוכנן אחד. שדה נפרד לאזימוט הרשת ולאזימוט המגנטי, כדי
 * שהתחקיר יוכל להראות את שרשרת ההמרה במלואה ולא רק את התוצאה.
 */
export type SegmentAzimuth = {
  /** מספר המקטע כפי שהוא מוצג לחניך, החל מ־1 */
  index: number;
  plannedDistance: number;
  /** האזימוט הנמדד על גיליון המפה */
  gridAzimuth: number;
  /** אותו מקטע אחרי החלת הפרש הצפונים — זה מה שמבצעים במצפן */
  magneticAzimuth: number;
  /** מה שהחניך הזין בסיפור הדרך; null אם לא הזין למקטע הזה */
  enteredAzimuth: number | null;
  /** ההפרש בין ההזנה לאזימוט המגנטי, במעלות */
  azimuthError: number | null;
  /** לכמה מטרים בקצה המקטע מתרגם ההפרש */
  lateralAtEndMeters: number | null;
  /** אזימוט הרשת שנצעד בפועל במקטע; null אם אין מספיק דגימות */
  walkedGridAzimuth: number | null;
};

/** סטייה רוחבית של הביצוע מציר מקטע מתוכנן אחד */
export type SegmentDeviation = {
  index: number;
  plannedDistance: number;
  plannedAzimuth: number;
  /** הסטייה הרוחבית המרבית מציר המקטע, במטרים */
  maxLateralMeters: number;
  /** הסטייה הרוחבית בסוף המקטע, במטרים */
  finalLateralMeters: number;
};

export type DebriefData = {
  finishedAt: number;
  success: boolean;
  distanceToGoal: number;
  distanceWalked: number;
  plannedDistance: number;
  elapsedSeconds: number;
  steps: number;
  /** ניתוח אזימוט לכל מקטע בציר המתוכנן */
  segmentAzimuths: SegmentAzimuth[];
  /** ממוצע שגיאות האזימוט על המקטעים שבהם הוזן אזימוט; null אם לא הוזן אף אחד */
  meanAzimuthError: number | null;
  /**
   * אזימוט הרשת של הקו האווירי מהזינוק אל היעד. שורת השוואה בלבד — הוא **אינו**
   * האזימוט של אף מקטע, ולכן אינו הבסיס לחישוב הטעות.
   */
  straightLineGridAzimuth: number;
  /** הפרש הצפונים שהיה בתוקף בזמן הניסיון, במעלות */
  declinationDegrees: number;
  /** שגיאת ההצפנה שנמדדה ברגע היציאה לשטח, במעלות */
  orientationError: number | null;
  /** כמה פעמים החניך יצא לשטח אחרי הצפנה מחדש */
  orientationCommits: number;
  identifications: IdentificationResult[] | null;
  /** אימותי המיקום העצמי שהחניך ביצע במהלך הניווט */
  fixes: PositionFix[];
  /** כמה פעמים נפתחה המפה, וכמה זמן היא הייתה פתוחה */
  mapOpenCount: number;
  mapOpenSeconds: number;
  /** הסחיפה המצטברת שהשטח הזריק לציר ההליכה, במעלות (מסומן) */
  driftDegrees: number;
  /** מזהי נקודות האימות שהחניך אכן עבר לידן */
  checkpointsPassed: string[];
  executedPath: PathSample[];
  plannedRoute: WorldPoint[];
  story: string;

  /* ---------------- תיעוד מלא של הניסיון (AttemptSnapshot) ---------------- */

  /** משך התנועה בפועל, משעון המנוע — אינו כולל את זמן התכנון וההצפנה */
  movingSeconds: number;
  /** משך שלב התכנון, מרגע פתיחת המסך ועד היציאה לשטח */
  planningSeconds: number;
  /** מרחק השטח (המשופע) שנצעד בפועל */
  surfaceDistanceWalked: number;
  /** מרחק השטח של הציר המתוכנן, לצד המרחק המישורי */
  plannedSurfaceDistance: number;
  plannedAscent: number;
  plannedDescent: number;
  /** ציר הזמן של הניסיון */
  events: MissionEvent[];
  /** אפיזודת הסטייה הראשונה שחצתה את הסף; null אם לא הייתה */
  deviation: DeviationEpisode | null;
  routeChanges: number;
  storyChanges: number;
  /** כמה פעמים התנועה נחסמה במדרון */
  impassableAttempts: number;
  /** שגיאת שרטוט הנ.צ. של היעד, במטרים; null במשימה שלא דורשת שרטוט */
  nizPlotErrorMeters: number | null;
  /** הנ.צ. שהחניך קיבל בתדריך; null כשהיעד נמסר במפה */
  goalNiz: string | null;

  /* ------------------------- מדידות שנוספו בגל הרביעי ------------------------- */

  /** מדידות האזימוט אל עוגנים מזוהים */
  sights: AzimuthSight[];
  /** תוצאות החיתוך שהחניך ביצע במפה */
  resections: ResectionFix[];
  /** הכרזות איבוד ההתמצאות ונוהל העצירה שנפתח בעקבותיהן */
  orientationStops: OrientationStop[];
  /** אומדני המרחק לכל מקטע שסומן */
  legMarks: LegMark[];
  /** אישורי המעבר ליד העוגנים שהוצהרו בסיפור הדרך */
  anchorConfirmations: AnchorConfirmation[];
  /**
   * בחירות אימות הזיהוי בנקודות הזיהוי.
   *
   * **זיהוי שגוי הוא אירוע נפרד לחלוטין מסטייה בכיוון**, והוא דורש תיקון אחר:
   * חניך שסטה צריך לשפר שמירת אזימוט, וחניך שהגיע לפרט הדומה צריך לאמת נקודה.
   * המדריך חייב לראות את ההבדל.
   */
  identificationChoices: IdentificationChoice[];
  /** העוגן שהוצהר לכל מקטע בסיפור הדרך; מפתח = אינדקס המקטע מ־0 */
  plannedAnchors: Record<number, string>;
  /** שגיאת אומדן המרחק הממוצעת באחוזים; null אם לא הוזן אף אומדן */
  meanPacingErrorPercent: number | null;
  /** הטיפוס האנכי המצטבר שנצבר בפועל, במטרים */
  climbMeters: number;
  /** העייפות בסיום, 0–1 */
  finalFatigue: number;
  /** באיזה תנאי הצלחה נסגרה המשימה; null אם לא נסגרה בהצלחה */
  metCondition: SuccessCondition | null;
};

/**
 * רשומת ניסיון תמציתית שנשמרת בתוך הפרופיל.
 *
 * `StoredAttempt` שומר את התחקיר המלא לצורך ייצוא למדריך; הרשומה כאן היא מה
 * שכרטיס השיעור והחישוב של השליטה קוראים, ולכן היא חייבת להישאר קטנה מספיק
 * כדי לחיות בתוך ה־ProgressState בלי לנפח את האחסון.
 */
export type AttemptRecord = {
  missionId: string;
  /** חותמת זמן מקומית של סיום הניסיון */
  finishedAt: number;
  success: boolean;
  /** ניסיון שננטש לפני הסיום — נספר בהיסטוריה ואינו נספר לשליטה */
  abandoned: boolean;
  distanceToGoal: number;
  meanAzimuthError: number | null;
  pacingErrorPercent: number | null;
  deviationEvents: number;
  checkpointsPassed: number;
  checkpointsTotal: number;
};

/** מצב השליטה בשיעור: כמה קריטריונים מתקיימים מתוך כמה */
export type MasteryState = {
  missionId: string;
  met: number;
  total: number;
  /** תיאור כל קריטריון והאם הוא מתקיים — זה מה שמוצג בכרטיס השיעור */
  criteria: { label: string; met: boolean; detail: string }[];
  mastered: boolean;
};

/**
 * פרופיל האנטי־אליאסינג. 'quality' = MSAA ×4 על ה־render target של הפוסט;
 * 'performance' = ללא MSAA, עם SMAAPass בסוף השרשרת.
 */
export type GraphicsProfile = 'quality' | 'performance';

export type ProgressState = {
  /** גרסת מבנה השמירה. שינוי מבנה מחייב העלאת המספר וטיפול ב־migrate */
  schemaVersion: number;
  completedAcademy: string[];
  fullNavigationUnlocked: boolean;
  heightCm: number;
  stepsPer100m: number;
  /** יחידת ספירת הצעדים שהחניך מדד בה את הכיול שלו */
  stepUnit: 'single' | 'double';
  reducedMotion: boolean;
  /** מגדיל את טיפוגרפיית ה־HUD פי 1.25 — נדרש בהקרנה לכיתה */
  largeInterface: boolean;
  graphicsProfile: GraphicsProfile;
  /** מעלות לכל יחידת תנועת עכבר */
  mouseSensitivity: number;
  invertY: boolean;
  fieldOfView: number;
  /** קצב סיבוב הגוף במקלדת, מעלות לשנייה */
  turnRate: number;
  /** דגל ההדרכה — יושב בתוך הפרופיל ולא במפתח localStorage נפרד */
  guideSeen: boolean;
  /**
   * מצב «שקט» מלא. ספירת פסיעות היא מיומנות קצבית, ולכן השמע אינו קישוט — אבל
   * בכיתה משותפת חייבת להיות דרך לכבות אותו לגמרי.
   */
  audioMuted: boolean;
  /** עוצמת השמע הכללית, 0–1 */
  audioVolume: number;
  /**
   * רמת האיכות: 1 גבוהה, 2 מאוזנת, 3 ביצועים. `auto` = בקר האיכות מוריד רמה
   * אחרי חמש שניות רצופות מתחת ל־30FPS.
   */
  qualityLevel: 1 | 2 | 3 | 'auto';
  /**
   * היסטוריית הניסיונות בפרופיל, כולל כישלונות ופרישות. זהו החומר החינוכי
   * החשוב ביותר בניווט, וקודם לכן הוא נמחק ברגע החזרה לתפריט.
   */
  attempts: AttemptRecord[];
  /**
   * תוצאות דריל כיול הצעדים ל־100 מ׳ — מספר הצעדים שנספר בכל חזרה.
   * `stepsPer100m` נגזר מהממוצע שלהן כשהן קיימות, במקום מנוסחת הגובה.
   */
  calibrationRuns: number[];
  /**
   * ההטיה השיטתית באומדן מרחק בעין, באחוזים (חיובי = מעריך ביתר).
   * null = הדריל טרם הורץ.
   */
  estimationBiasPercent: number | null;
};

/**
 * שכבת הפרופילים. בעמדת כיתה משותפת כמה חניכים עובדים על אותו מחשב, וכיול
 * הצעדים הוא מדד פיזיולוגי אישי שאסור לשתף. `activeProfileId` מצביע על הפרופיל
 * שנטען, וכל פרופיל מחזיק ProgressState משלו.
 */
export type ProfileStore = {
  schemaVersion: number;
  activeProfileId: string;
  profiles: Record<string, { name: string; progress: ProgressState }>;
};

/** ניסיון שנשמר להיסטוריה ולייצוא למדריך */
export type StoredAttempt = {
  id: string;
  profileId: string;
  profileName: string;
  missionId: string;
  missionCode: string;
  /** חותמת זמן מקומית של סיום הניסיון */
  finishedAt: number;
  data: DebriefData;
};
