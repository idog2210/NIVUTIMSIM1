import type { WorldPoint } from '../types';
import {
  BRANCH_CONTROL_POINTS,
  TRAIL_CONTROL_POINTS,
  TRAIL_JUNCTION_POINT,
  TRAIL_SAMPLE_COUNT,
  sampleTrailPolyline,
} from '../engine/terrainTrail';

/**
 * תוואי שביל העפר — מקור אמת יחיד.
 *
 * שבע נקודות הבקרה היו משוכפלות מילה במילה במנוע ובמפה ובשתי צורות שונות. כאן
 * הן מוגדרות פעם אחת, ושניהם צורכים את **אותה** דגימה.
 *
 * התוואי נבחר במתכנן תוואי ייעודי (`scripts/checks/route-trail.ts`) ולא לפי
 * תחושה: השביל חייב להישאר מתחת ל־15% שיפוע לאורכו, להתרחק מהיעד, ולחצות את
 * הציר פעם אחת בלבד — אחרת הליכה עיוורת עליו פותרת את המשימה.
 *
 * ⚠️ התוואי הוא החלטת עיצוב שלא אומתה מול חומר הקורס
 * (docs/COURSE_CONTENT_MATRIX.md).
 */
export const ridgeTrail: WorldPoint[] = TRAIL_CONTROL_POINTS;

/**
 * ההסתעפות היוצאת מצומת הדרכים — פרט שטח נקודתי מובהק לאימות מיקום.
 * צומת דרכים היא נקודת ציון מדרגה ראשונה, והיא גם הפרט שמאשר לחניך שהוא באמצע
 * הדרך.
 */
export const branchTrail: WorldPoint[] = BRANCH_CONTROL_POINTS;

/** צומת ההסתעפות — פרט נקודתי מובהק, ולכן נקודת אימות מדרגה ראשונה */
export const TRAIL_JUNCTION: WorldPoint = TRAIL_JUNCTION_POINT;

export { TRAIL_SAMPLE_COUNT };

/**
 * הפוליליין המדגם של תוואי שביל.
 *
 * **מקור אמת אחד עם המנוע.** הדגימה הזו היא בדיוק זו שממנה נבנה מסדרון החפירה
 * ‏(`src/engine/terrainTrail.ts`): אילו המפה הייתה מדגמת אחרת, הקו שהחניך רואה
 * במפה לא היה יושב על הדרך שנחפרה בשטח.
 */
export function sampleTrail(points: WorldPoint[] = ridgeTrail, count = TRAIL_SAMPLE_COUNT): WorldPoint[] {
  if (points.length < 2) return [...points];
  return sampleTrailPolyline(points, count);
}

/**
 * אוצר העוגנים של העולם — מקור אמת אחד.
 *
 * העוגנים הם נתונים: המנוע בונה מהם גיאומטריה לפי `kind`, המפה מציירת מהם סמל
 * לפי `mapSymbol`, ומבחן קו־הראייה (scripts/checks/landmarks.ts) מודד מהם כיסוי.
 *
 * **חלק מהעוגנים דומים זה לזה בכוונה.** ההצעה הרווחת «לתת לכל עוגן צללית
 * ייחודית» מייצרת עולם שבו הזיהוי טריוויאלי ואימות נקודה מיותר — ואז החניך אינו
 * מתאמן בטעות הנפוצה ביותר בשטח: להגיע לפרט **דומה** ולהכריז שזו הנקודה. לכן יש
 * בגזרה שני מגדלי אבן, שני עמודי חשמל, שלושה גלי אבנים ושתי חורבות, וכל זוג
 * נבדל בפרט חזותי אחד בלבד שמתועד ב־`distinguishingFeature`.
 *
 * ⚠️ **רשימת סוגי התופעות והמינוח העברי לא אומתו מול מדריכי הקורס.** לפי
 * docs/COURSE_CONTENT_MATRIX.md חומרי הקורס אינם קיימים בפרויקט, ולכן `sourceRef`
 * הוא null בכל הרשומות.
 */

/** צורת הגוף בעולם התלת־ממדי. כל ערך = צללית שונה לחלוטין מהאחרות. */
export type LandmarkKind =
  | 'stone-tower'
  | 'lattice-pylon'
  | 'signal-mast'
  | 'water-tower'
  | 'lookout-tower'
  | 'kiln-chimney'
  | 'silo'
  | 'cairn'
  | 'survey-pillar'
  | 'marker-post'
  | 'ruin'
  | 'cistern';

/** הסמל שהמפה מציירת עבור הפרט */
export type MapSymbol =
  | 'tower' | 'pylon' | 'mast' | 'water-tower' | 'lookout' | 'chimney' | 'silo'
  | 'cairn' | 'pillar' | 'post' | 'ruin' | 'cistern';

export type Landmark = {
  id: string;
  /** השם שבו קוראים לפרט בכל המסכים */
  label: string;
  /** מה רואים בשטח — לתדריך ולסרגל המפה */
  description: string;
  position: WorldPoint;
  kind: LandmarkKind;
  /**
   * גובה הקודקוד מעל פני הקרקע המקומיים, במטרים. זהו הערך שמבחן קו־הראייה
   * מודד אליו, ולכן הוא חייב להתאים לגיאומטריה שהמנוע בונה בפועל.
   */
  apexHeight: number;
  mapSymbol: MapSymbol;
  /** מטווח זה ומטה הפרט ניתן לזיהוי חד־משמעי בעין, במטרים */
  recognitionRangeMeters: number;
  /**
   * האם הפרט נספר במבחן כיסוי קו־הראייה. פרטים נמוכים (עמוד ציון, בור מים)
   * משמשים לאימות מקומי בלבד ואינם עוגני חיתוך למרחק.
   */
  usableForResection: boolean;
  /**
   * הפרטים הדומים לו בגזרה — אלה שחניך עלול לבלבל ביניהם. ריק = פרט ייחודי.
   * מזין את שאלת האימות: המערכת מציעה את הפרט הנכון לצד הדומים לו.
   */
  similarTo: string[];
  /**
   * הפרט האחד שמבדיל אותו מהדומים לו. **חובה** כשיש `similarTo`: בלעדיו שאלת
   * האימות היא ניחוש ולא זיהוי.
   */
  distinguishingFeature: string | null;
  /** הפניה לחומר הקורס; null = המינוח לא אומת */
  sourceRef: string | null;
};

export const landmarks: Landmark[] = [
  /* ------------------------------------------- פסגות ועוגני חיתוך */
  {
    id: 'summit-pylon',
    label: 'עמוד החשמל שעל הפסגה',
    description: 'עמוד סריג משולש בגובה 27 מ׳ על הפסגה הגבוהה ביותר בגזרה.',
    position: { x: 390, z: 180 },
    kind: 'lattice-pylon',
    apexHeight: 27,
    mapSymbol: 'pylon',
    recognitionRangeMeters: 1400,
    usableForResection: true,
    similarTo: ['south-pylon'],
    distinguishingFeature: 'עומד על הפסגה הגבוהה בגזרה; קו הרכס ממשיך ממנו לשני הכיוונים.',
    sourceRef: null,
  },
  {
    id: 'signal-mast',
    label: 'תורן השידור',
    description: 'תורן מתכת דק בגובה 44 מ׳ עם פנס אדום בראשו — הגוף הגבוה בעולם.',
    position: { x: 90, z: 150 },
    kind: 'signal-mast',
    apexHeight: 44,
    mapSymbol: 'mast',
    recognitionRangeMeters: 1800,
    usableForResection: true,
    similarTo: [],
    distinguishingFeature: null,
    sourceRef: null,
  },
  {
    id: 'ridge-water-tower',
    label: 'מגדל המים',
    description: 'מכל מים גלילי על ארבע רגליים, בגובה 26 מ׳, על הגבעה שבמערב.',
    position: { x: -810, z: -390 },
    kind: 'water-tower',
    apexHeight: 26,
    mapSymbol: 'water-tower',
    recognitionRangeMeters: 1200,
    usableForResection: true,
    similarTo: [],
    distinguishingFeature: null,
    sourceRef: null,
  },
  {
    id: 'south-lookout',
    label: 'מגדל התצפית הדרומי',
    description: 'מגדל תצפית פתוח מקורות עץ עם תא סגור בראשו, בגובה 26 מ׳.',
    position: { x: -90, z: 840 },
    kind: 'lookout-tower',
    apexHeight: 26,
    mapSymbol: 'lookout',
    recognitionRangeMeters: 1100,
    usableForResection: true,
    similarTo: ['north-lookout', 'southwest-lookout'],
    distinguishingFeature: 'ניצב על מדרון פונה־דרום חשוף, בלי עצים סביבו.',
    sourceRef: null,
  },
  {
    id: 'north-lookout',
    label: 'מגדל התצפית הצפוני',
    description: 'מגדל תצפית פתוח מקורות עץ, זהה לדרומי, בגובה 26 מ׳.',
    position: { x: 510, z: -480 },
    kind: 'lookout-tower',
    apexHeight: 26,
    mapSymbol: 'lookout',
    recognitionRangeMeters: 1100,
    usableForResection: true,
    similarTo: ['south-lookout', 'southwest-lookout'],
    distinguishingFeature: 'חורש אורנים צמוד לו ממערב, וקו היער נגמר בדיוק ברגליו.',
    sourceRef: null,
  },
  {
    id: 'southwest-lookout',
    label: 'מגדל התצפית שבדרום־מערב',
    description: 'מגדל תצפית שלישי מאותו דגם, בגובה 26 מ׳.',
    position: { x: -1080, z: 270 },
    kind: 'lookout-tower',
    apexHeight: 26,
    mapSymbol: 'lookout',
    recognitionRangeMeters: 1100,
    usableForResection: true,
    similarTo: ['south-lookout', 'north-lookout'],
    distinguishingFeature: 'עומד על גדת ערוץ; האפיק עובר 30 מ׳ מצפון לו.',
    sourceRef: null,
  },
  {
    id: 'west-kiln-chimney',
    label: 'ארובת כבשן הסיד',
    description: 'ארובת לבנים דקה ומתחדדת בגובה 26 מ׳, שריד כבשן סיד ישן.',
    position: { x: -330, z: -1290 },
    kind: 'kiln-chimney',
    apexHeight: 26,
    mapSymbol: 'chimney',
    recognitionRangeMeters: 1100,
    usableForResection: true,
    similarTo: [],
    distinguishingFeature: null,
    sourceRef: null,
  },
  {
    id: 'north-silo',
    label: 'הממגורה הצפונית',
    description: 'ממגורת תבואה — גליל רחב ובהיר עם גג חרוטי, בגובה 26 מ׳.',
    position: { x: -30, z: -870 },
    kind: 'silo',
    apexHeight: 26,
    mapSymbol: 'silo',
    recognitionRangeMeters: 1100,
    usableForResection: true,
    similarTo: [],
    distinguishingFeature: null,
    sourceRef: null,
  },
  {
    id: 'south-pylon',
    label: 'עמוד החשמל הדרומי',
    description: 'עמוד סריג משולש בגובה 27 מ׳, זהה לזה שעל הפסגה.',
    position: { x: 390, z: 1110 },
    kind: 'lattice-pylon',
    apexHeight: 27,
    mapSymbol: 'pylon',
    recognitionRangeMeters: 1300,
    usableForResection: true,
    similarTo: ['summit-pylon'],
    distinguishingFeature: 'עומד בשטח נמוך ופתוח; אין מאחוריו קו רכס.',
    sourceRef: null,
  },
  {
    id: 'stone-tower',
    label: 'מגדל האבן',
    description: 'מגדל אבן עגול עם גג חרוטי וארבעה חלונות — היעד של משימה 03.',
    position: { x: -1290, z: 660 },
    kind: 'stone-tower',
    apexHeight: 27,
    mapSymbol: 'tower',
    recognitionRangeMeters: 1200,
    usableForResection: true,
    similarTo: ['east-tower'],
    distinguishingFeature: 'ארבעה חלונות בקומה העליונה, ועץ אלון בודד גבוה צמוד לו ממזרח.',
    sourceRef: null,
  },
  {
    id: 'east-tower',
    label: 'מגדל האבן המזרחי',
    description: 'מגדל אבן עגול עם גג חרוטי — כמעט זהה למגדל האבן שבמערב.',
    position: { x: 810, z: 900 },
    kind: 'stone-tower',
    apexHeight: 27,
    mapSymbol: 'tower',
    recognitionRangeMeters: 1200,
    usableForResection: true,
    similarTo: ['stone-tower'],
    distinguishingFeature: 'ללא עץ צמוד, ופתח הכניסה שלו פונה צפונה.',
    sourceRef: null,
  },
  {
    id: 'spur-ruin',
    label: 'החורבה שעל השלוחה',
    description: 'שרידי ארבעה קטעי קיר אבן בגובה 2–2.5 מ׳ עם עץ בודד גבוה לצידם.',
    position: { x: -180, z: -90 },
    kind: 'ruin',
    apexHeight: 15,
    mapSymbol: 'ruin',
    recognitionRangeMeters: 800,
    usableForResection: true,
    similarTo: ['west-ruin'],
    distinguishingFeature: 'עץ בודד גבוה עומד בתוך החורבה עצמה.',
    sourceRef: null,
  },
  {
    id: 'west-ruin',
    label: 'החורבה המערבית',
    description: 'שרידי קירות אבן מאותו גובה, בלי עץ.',
    position: { x: -1350, z: 150 },
    kind: 'ruin',
    apexHeight: 6,
    mapSymbol: 'ruin',
    recognitionRangeMeters: 500,
    usableForResection: true,
    similarTo: ['spur-ruin'],
    distinguishingFeature: 'אין בה עץ, והקיר הצפוני שלה נפרץ לרוחב שני מטרים.',
    sourceRef: null,
  },
  {
    id: 'basin-cistern',
    label: 'בור המים שבקרקעית האגן',
    description: 'טבעת אבן נמוכה בקרקעית האגן, עם עץ בודד גבוה לצידה.',
    position: { x: -600, z: 1140 },
    kind: 'cistern',
    apexHeight: 17,
    mapSymbol: 'cistern',
    recognitionRangeMeters: 500,
    usableForResection: true,
    similarTo: [],
    distinguishingFeature: null,
    sourceRef: null,
  },
  {
    id: 'west-cairn',
    label: 'גל האבנים המערבי',
    description: 'ערימת אבנים בקוטר 3 מ׳ עם מוט סימון.',
    position: { x: -960, z: 660 },
    kind: 'cairn',
    apexHeight: 5.2,
    mapSymbol: 'cairn',
    recognitionRangeMeters: 450,
    usableForResection: true,
    similarTo: ['north-cairn', 'far-cairn'],
    distinguishingFeature: 'מוט הסימון שלו נטול פס צבע.',
    sourceRef: null,
  },
  {
    id: 'far-cairn',
    label: 'גל האבנים שבצפון־מערב',
    description: 'ערימת אבנים שלישית מאותו דגם, עם מוט סימון.',
    position: { x: -870, z: 1260 },
    kind: 'cairn',
    apexHeight: 5.2,
    mapSymbol: 'cairn',
    recognitionRangeMeters: 450,
    usableForResection: true,
    similarTo: ['north-cairn', 'west-cairn'],
    distinguishingFeature: 'יושב בתוך אפיק ולא על גבעה; הערוץ עובר לידו.',
    sourceRef: null,
  },

  /* ------------------------------------------------- יעדי המשימות */
  {
    id: 'north-cairn',
    label: 'גל האבנים הצפוני',
    description: 'ערימת אבנים חרוטית עם מוט ופס אדום — היעד של משימה 01b.',
    position: { x: -1140, z: -240 },
    kind: 'cairn',
    apexHeight: 7.2,
    mapSymbol: 'cairn',
    recognitionRangeMeters: 450,
    usableForResection: true,
    similarTo: ['west-cairn', 'far-cairn'],
    distinguishingFeature: 'פס אדום צבוע על מוט הסימון שבראשו.',
    sourceRef: null,
  },
  {
    id: 'survey-pillar',
    label: 'עמוד הציון',
    description: 'עמוד בטון נמוך בגובה 1.3 מ׳ עם ראש נחושת — נקודת העמידה של 01a.',
    position: { x: -900, z: 125 },
    kind: 'survey-pillar',
    apexHeight: 1.4,
    mapSymbol: 'pillar',
    recognitionRangeMeters: 90,
    // נמוך מכדי לשמש עוגן חיתוך; תפקידו לאשר עמידה על נקודה מסומנת.
    usableForResection: false,
    similarTo: [],
    distinguishingFeature: null,
    sourceRef: null,
  },
  {
    id: 'open-marker-post',
    label: 'עמוד הסימון',
    description: 'עמוד לבן בגובה 3.2 מ׳ עם לוחית אדומה ושלוש רגליים — היעד של משימה 02.',
    position: { x: -175, z: -525 },
    kind: 'marker-post',
    apexHeight: 3.4,
    mapSymbol: 'post',
    recognitionRangeMeters: 300,
    usableForResection: false,
    similarTo: [],
    distinguishingFeature: null,
    sourceRef: null,
  },
];

export function findLandmark(id: string): Landmark | undefined {
  return landmarks.find((landmark) => landmark.id === id);
}

/** העוגנים שמבחן כיסוי קו־הראייה סופר */
export const resectionLandmarks = landmarks.filter((landmark) => landmark.usableForResection);

/**
 * הפרטים שנראים כמו הפרט הנתון — הבסיס לשאלת אימות הזיהוי.
 *
 * מוחזרים לפי סדר הרשימה כדי שהתצוגה לא תשתנה בין רינדורים.
 */
export function confusableWith(id: string): Landmark[] {
  const landmark = findLandmark(id);
  if (!landmark) return [];
  return landmarks.filter((other) => landmark.similarTo.includes(other.id));
}

/** זוגות הפרטים הדומים בגזרה — נמדדים בבדיקת הקבלה של `M11` */
export const confusablePairs = landmarks
  .filter((landmark) => landmark.similarTo.length > 0)
  .map((landmark) => ({ id: landmark.id, similarTo: landmark.similarTo, distinguishingFeature: landmark.distinguishingFeature }));
