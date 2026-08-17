/**
 * פרופיל שטח — **הנתונים** שמהם נבנה שדה הגובה.
 *
 * לפני הפרדה זו התבליט היה ביטוי אריתמטי סגור בתוך `terrainHeight`: אי אפשר היה
 * לייצר גזרה שנייה, לא להחליף ביומה ולא להגריל עולם חדש בלי לכתוב קוד. כאן כל
 * מה שמגדיר שטח יושב בטיפוס אחד, `createHeightField` הופך אותו לפונקציה
 * ‎(x,z)=>number‎, ושלושת הפרופילים למטה הם הנתונים שמוזנים אליו.
 *
 * ⚠️ כל ערך כאן הוא **החלטה גיאומורפולוגית פנימית** ולא ערך שאומת מול חומר
 * הקורס או מול DTM אמיתי — ראו docs/COURSE_CONTENT_MATRIX.md.
 */

/** פסגה גאוסיאנית בודדת */
export type PeakSpec = {
  x: number;
  z: number;
  /** סטיית התקן של הגאוסיאן, במטרים */
  spread: number;
  /** גובה השיא מעל הבסיס, במטרים */
  height: number;
};

/**
 * אכף אמיתי בין שתי פסגות.
 *
 * הביטוי הוא **היפרבולי** ולא גאוסיאן שלילי: אכף מוגדר בכך ששני הערכים העצמיים
 * של ההסיאן הפוכים בסימנם — עולה לאורך הקו המחבר את הפסגות ויורד בניצב לו. קערה
 * גאוסיאנית שלילית היא שקע סגור, לא אכף, והיא נראית במפה כקו גובה סגור.
 */
export type SaddleSpec = {
  /** אינדקסים ל־`peaks` — האכף נמתח על הקו שביניהן */
  from: number;
  to: number;
  /** משרעת האכף, במטרים */
  amplitude: number;
  /** רוחב ההשפעה לאורך הקו ובניצב לו, במטרים */
  alongSpread: number;
  acrossSpread: number;
};

export type RidgeSpec = {
  /** משרעת קווי הרכס, במטרים */
  amplitude: number;
  /** תדר הבסיס (1/מטרים) */
  frequency: number;
  /** תדר שדה הסיבוב — קובע כל כמה מטרים כיוון הרכס משתנה */
  warpFrequency: number;
  /** עוצמת הסיבוב, ברדיאנים */
  warpStrength: number;
  octaves: number;
  /**
   * מתיחת הרעש **לאורך** קו הרכס.
   *
   * רעש איזוטרופי מייצר גבשושיות, לא רכסים: הקורלציה שלו נופלת באותו מרחק בכל
   * כיוון, ולכן אין בשטח קו שאפשר ללכת לאורכו. מתיחה פי `anisotropy` בכיוון
   * הרכס יוצרת מבנה שרוחבו מאות מטרים ואורכו קילומטרים — וזה מה שהופך «רכס»
   * לפרט שטח קווי שאפשר לנווט לפיו.
   */
  anisotropy: number;
};

export type CliffSpec = {
  /** גובה המדרגה, במטרים */
  amplitude: number;
  /** סף שדה החשיפה שמעליו נוצרת מדרגה */
  threshold: number;
  /** רוחב המעבר של המדרגה בשדה החשיפה — קטן = מצוק חד */
  span: number;
  frequency: number;
};

export type HydrologySpec = {
  /**
   * עומק החריטה בקו הניקוז הדק ביותר ובאפיק הגדול ביותר, במטרים.
   *
   * ‏`headDepth` נמוך במכוון: קו שמנקז שמונה תאים נחרט פחות ממטר — כמעט בלתי
   * נראה — ותפקידו היחיד לפתוח מוצא ניקוז לגומות קטנות כדי שהמפה לא תצייר שם
   * קו גובה סגור. העומק גדל לוגריתמית עם שטח הניקוז, בדיוק כמו בטבע.
   */
  headDepth: number;
  mouthDepth: number;
  /** חצי רוחב האפיק בקו הדק ובאפיק הגדול, במטרים */
  headHalfWidth: number;
  mouthHalfWidth: number;
  /** שיפוע מזערי של קו האפיק (מטר לכל מטר) — מבטיח ירידה מונוטונית */
  minGradient: number;
  /**
   * טווח שיפוע הגדה (מטר לכל מטר).
   *
   * הוא שקובע את **רוחב** האפיק: רוחב = עומק / שיפוע. גדה תלולה מרכזת את החתך
   * ברצועה צרה ומעלה את אחוזון השיפוע של כל הגזרה; גדה מתונה פורשת אותו על
   * רצועה רחבה, ואז הבדיקה «עומק ≥6 מ׳ מול שני האגפים בטווח 40 מ׳» מפסיקה
   * להתקיים כי שני האגפים כבר בתוך האפיק.
   */
  minBankSlope: number;
  maxBankSlope: number;
  /**
   * שטח הניקוז המזערי (בתאי רשת של 20 מ׳) שממנו קו זרימה נחשב לערוץ.
   *
   * זהו **מדד צפיפות הניקוז**: סף נמוך מייצר רשת צפופה שבה כל גב מופרד מהבא בו,
   * סף גבוה מייצר כמה ואדיות ראשיות ושטח חלק ביניהן.
   */
  channelThresholdCells: number;
  /**
   * חצי הרוחב המרבי של אפיק, במטרים.
   *
   * **התקרה הזו היא מה שמשאיר את הערוץ קריא.** בלעדיה אפיק עמוק מקבל רוחב
   * `עומק / שיפוע גדה` ומגיע ל־80–100 מ׳: הוא נעשה עמק רחב שאי אפשר לזהות בו
   * «ערוץ», והבדיקה «עומק ≥6 מ׳ מול שני האגפים בטווח 40 מ׳» נכשלת בו מפני ששני
   * האגפים כבר בתוכו. אפיק עמוק וצר הוא ערוץ; אפיק עמוק ורחב הוא בקעה.
   */
  maxHalfWidth: number;
};

export type VegetationSpec = {
  /** תדר מסכת היער (1/מטרים) */
  forestFrequency: number;
  /** גבולות המעבר של קו היער על מסכת הצפיפות */
  treeLineLow: number;
  treeLineHigh: number;
  /** צפיפות העצים היחסית לפרופיל, 0–1 */
  treeDensity: number;
  /** צפיפות השיחים והעשב היחסית */
  groundCoverDensity: number;
  /** צפיפות הסלעים היחסית */
  rockDensity: number;
  /** הגובה שמעליו כמעט אין עצים, במטרים */
  treeLineMeters: number;
};

export type TerrainProfile = {
  id: string;
  label: string;
  /** ה־seed שממנו נגזרים כל שדות הרעש, פריסת האפיקים והצמחייה */
  seed: number;

  /**
   * ה־seed שמולו **נסקר** התוכן: מיקומי הפסגות, האכף ונקודות הציון שבקובץ הזה.
   *
   * ‏`seed` משתנה בכל ניווט חדש, ואילו זה קבוע. כשהשניים שווים משתמשים בפריסת
   * המסות המפורשת שלמטה — זו שגל האבנים ועמוד הציון נסקרו מולה; בכל seed אחר
   * הפריסה **נדגמת מחדש** מאותם טווחים, ואיתה גם נקודות ההתחלה והיעד.
   */
  surveySeed: number;
  /** היסט אנכי גלובלי, במטרים */
  baseOffset: number;
  /**
   * כיפה רדיאלית: כמה מטרים יורד השטח מהמרכז אל שולי הגזרה.
   *
   * זהו **תנאי ניקוז** ולא קישוט. בלי מגמה כללית החוצה, שדה רעש סגור מייצר אגנים
   * עצומים ליד השוליים שאין מהם מוצא — הגזרה מתמלאת בורות, המפה מציירת שם קווי
   * גובה סגורים, וחניך שלמד «קו סגור = גבעה» קורא בור כפסגה. עם הכיפה כל מים
   * זורמים אל מחוץ לגזרה, בדיוק כמו אזור אימון אמיתי שיושב על גב טופוגרפי.
   */
  domeDropMeters: number;
  rolling: { amplitudeX: number; wavelengthX: number; amplitudeZ: number; wavelengthZ: number };
  macro: { amplitude: number; frequency: number };
  erosion: { amplitude: number; frequency: number };
  ridge: RidgeSpec;
  detail: { amplitude: number; frequency: number };
  /**
   * שכבת הביתור — עמקים רדודים בקנה מידה של 150–250 מ׳.
   *
   * ‏`ridgedNoise` **הפוך**: במקום קווי רכס חדים היא מייצרת קווי עמק חדים, ולכן
   * היא מוסיפה לשטח את המרקם שבו כל גב מופרד מהבא בו בשקע שאפשר לראות ולספור.
   * בלעדיה נמדדו רק 12.5% מהתאים בערוץ בעומק ≥6 מ׳ מול שני האגפים בטווח 40 מ׳:
   * רשת האפיקים לבדה חורצת קווים, אבל השטח **שביניהם** נשאר חלק מכדי שיהיה לו
   * מבנה, וזו בדיוק התלונה שהמשימה פותחת בה.
   */
  dissection: { amplitude: number; frequency: number };
  /**
   * מדרוג (terracing) של שכבת המאקרו.
   *
   * **זה מה שמייצר התפלגות שיפועים רחבה.** בלי מדרוג כל השטח יושב על אותה זווית
   * בערך — נמדדו חציון 22° ואחוזון 90 של 25°, כלומר מדרון אחיד שאין בו לא מדף
   * מישורי ולא מדרגת סלע. הפונקציה `v + strength·sin(2π·steps·v)/(2π·steps)`
   * שומרת על אותו טווח גבהים בדיוק, אבל **משטחת** חלק מהמדרון ו**מתלילה** את
   * החלק האחר — בדיוק כמו שכבות סלע בעלות עמידות שונה.
   */
  terrace: { strength: number; steps: number };
  peaks: PeakSpec[];
  saddles: SaddleSpec[];
  cliff: CliffSpec;
  hydrology: HydrologySpec;
  vegetation: VegetationSpec;
  /** טווח הגובה הצפוי, לנרמול מאפיין ה־splatting */
  heightRange: [number, number];
  /** ראות אופיינית לביומה, בקילומטרים — משמשת רק כברירת מחדל למשימה חדשה */
  typicalVisibilityKm: number;
};

/**
 * הגזרה הים־תיכונית — הפרופיל שכל התוכן הקיים נשען עליו.
 *
 * שתי פסגות דומיננטיות עם אכף אמיתי ביניהן, רשת ניקוז מסועפת, וקווי רכס
 * בעלי אוריינטציה משתנה כדי שאזורים שונים בגזרה ייראו שונה זה מזה.
 */
export const MEDITERRANEAN_HILLS: TerrainProfile = {
  id: 'mediterranean-hills',
  label: 'גבעות ים־תיכוניות',
  seed: 20260813,
  surveySeed: 20260813,
  baseOffset: 0,
  domeDropMeters: 58,
  rolling: { amplitudeX: 26, wavelengthX: 2100, amplitudeZ: 21, wavelengthZ: 1850 },
  macro: { amplitude: 72, frequency: 0.00072 },
  erosion: { amplitude: 2, frequency: 0.0013 },
  ridge: { amplitude: 32, frequency: 0.0052, warpFrequency: 0.00022, warpStrength: 0.55, octaves: 2, anisotropy: 12 },
  detail: { amplitude: 1.0, frequency: 0.0125 },
  dissection: { amplitude: 20, frequency: 0.0083 },
  terrace: { strength: 0.85, steps: 7 },
  peaks: [
    { x: 360, z: 276, spread: 300, height: 74 },
    { x: -690, z: -375, spread: 235, height: 58 },
    { x: 940, z: -820, spread: 190, height: 46 },
    { x: -1010, z: 720, spread: 205, height: 41 },
  ],
  saddles: [{ from: 0, to: 1, amplitude: 46, alongSpread: 360, acrossSpread: 200 }],
  cliff: { amplitude: 34, threshold: 0.71, span: 0.09, frequency: 0.0031 },
  hydrology: {
    headDepth: 10.9,
    mouthDepth: 14.7,
    headHalfWidth: 18,
    mouthHalfWidth: 34,
    minGradient: 0.012,
    minBankSlope: 0.168,
    maxBankSlope: 0.24,
    channelThresholdCells: 9,
    maxHalfWidth: 44,
  },
  vegetation: {
    forestFrequency: 0.0027,
    treeLineLow: 0.46,
    treeLineHigh: 0.54,
    treeDensity: 1,
    groundCoverDensity: 1,
    rockDensity: 1,
    treeLineMeters: 150,
  },
  heightRange: [-95, 155],
  typicalVisibilityKm: 8,
};

/**
 * רכסי מדבר — פחות צמחייה, יותר סלע חשוף, מדרונות חדים וטווח ראייה גדול.
 * מיועד למשימות אזימוט ומרחק שבהן צריך לראות רחוק.
 */
export const DESERT_RIDGES: TerrainProfile = {
  ...MEDITERRANEAN_HILLS,
  id: 'desert-ridges',
  label: 'רכסי מדבר',
  seed: 815273,
  surveySeed: 815273,
  ridge: { amplitude: 31, frequency: 0.0038, warpFrequency: 0.00048, warpStrength: 1.6, octaves: 3, anisotropy: 5 },
  cliff: { amplitude: 30, threshold: 0.52, span: 0.045, frequency: 0.0049 },
  hydrology: {
    ...MEDITERRANEAN_HILLS.hydrology,
    mouthDepth: 26,
    mouthHalfWidth: 30,
  },
  vegetation: {
    forestFrequency: 0.0031,
    treeLineLow: 0.58,
    treeLineHigh: 0.66,
    treeDensity: 0.18,
    groundCoverDensity: 0.3,
    rockDensity: 1.7,
    treeLineMeters: 90,
  },
  typicalVisibilityKm: 22,
};

/**
 * חורש אורנים — צפיפות עצים גבוהה וראות קצרה. מיועד למשימות סיפור דרך שבהן
 * הזיהוי נעשה בטווח קצר ולא במבט למרחק.
 */
export const PINE_FOREST: TerrainProfile = {
  ...MEDITERRANEAN_HILLS,
  id: 'pine-forest',
  label: 'חורש אורנים',
  seed: 4471903,
  surveySeed: 4471903,
  ridge: { amplitude: 19, frequency: 0.0029, warpFrequency: 0.0007, warpStrength: 2.8, octaves: 3, anisotropy: 4 },
  cliff: { amplitude: 14, threshold: 0.6, span: 0.07, frequency: 0.0041 },
  vegetation: {
    forestFrequency: 0.0024,
    treeLineLow: 0.36,
    treeLineHigh: 0.44,
    treeDensity: 1.75,
    groundCoverDensity: 1.3,
    rockDensity: 0.6,
    treeLineMeters: 170,
  },
  typicalVisibilityKm: 3.5,
};

export const TERRAIN_PROFILES: TerrainProfile[] = [MEDITERRANEAN_HILLS, DESERT_RIDGES, PINE_FOREST];

export function findTerrainProfile(id: string): TerrainProfile | undefined {
  return TERRAIN_PROFILES.find((profile) => profile.id === id);
}
