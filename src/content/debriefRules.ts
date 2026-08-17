import type { DebriefData, MissionConfig, SegmentDeviation } from '../types';
import { BLOCKED_SLOPE_MESSAGE_DEGREES } from '../engine/locomotion';
import { formatDegrees, formatMeters } from '../utils/format';
import { EXECUTED_ROUTE } from './glossary';
import { azimuthTolerance, reachRadius } from './missions';
import { landmarks } from './terrainFeatures';
import { channelDistance } from '../engine/terrain';
import { distanceBetween } from '../engine/coordinates';

/**
 * הודעת החסימה בשיפוע. מוסרת את המגבלה המספרית ואת הכלל — עלייה באלכסון או
 * עקיפה — במקום להצהיר על מצב ולהשאיר את החניך חסום בלי ללמוד דבר.
 *
 * הסף עצמו מיובא מ־locomotion כדי שההודעה לא תוכל להתנתק מהמימוש.
 */
export const SLOPE_BLOCKED_MESSAGE =
  `המדרון תלול מדי למעבר (מעל כ־${BLOCKED_SLOPE_MESSAGE_DEGREES}°). עלו באלכסון לאורך המדרון או עקפו דרך השקע — בשטח לא מטפסים בעלייה ישרה.`;

/** הסטייה הרוחבית שמעליה שווה להעיר עליה בתחקיר, במטרים. ערך מימוש — לא מאומת. */
export const NOTABLE_LATERAL_DEVIATION_METERS = 20;

/** שגיאת אזימוט שמעליה נורית המלצה, במעלות. ערך מימוש — לא מאומת. */
export const NOTABLE_AZIMUTH_ERROR_DEGREES = 5;

/**
 * סף שגיאת ההצפנה במשימת ניווט (להבדיל ממשימת ההצפנה עצמה, שבה הסף מוגדר
 * בקריטריון ההצלחה). ⚠️ ערך מימוש שלא אומת מול חומר הקורס.
 */
export const NOTABLE_ORIENTATION_ERROR_DEGREES = 15;

/**
 * שגיאת שרטוט נ.צ. שמעליה שווה להעיר, במטרים. נ.צ. בן שש ספרות מזהה תא של
 * 100×100 מ׳, ולכן חצי אלכסון התא (~71 מ׳) הוא הגבול שמעליו השרטוט נפל בתא אחר.
 */
export const NIZ_PLOT_TOLERANCE_METERS = 71;

/** המרחק מנקודה למקטע — משמש לאיתור העוגנים שהציר עובר לידם */
function distanceToSegment(point: { x: number; z: number }, from: { x: number; z: number }, to: { x: number; z: number }) {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const lengthSquared = dx * dx + dz * dz;
  const t = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1, ((point.x - from.x) * dx + (point.z - from.z) * dz) / lengthSquared));
  return Math.hypot(point.x - (from.x + dx * t), point.z - (from.z + dz * t));
}

/** המרחק מהזינוק שבו הציר חוצה קו ניקוז לראשונה; null אם אינו חוצה */
function firstChannelCrossing(from: { x: number; z: number }, to: { x: number; z: number }) {
  const total = distanceBetween(from, to);
  const steps = Math.max(2, Math.ceil(total / 10));
  for (let index = 1; index <= steps; index += 1) {
    const t = index / steps;
    const x = from.x + (to.x - from.x) * t;
    const z = from.z + (to.z - from.z) * t;
    if (channelDistance(x, z) < 8) return total * t;
  }
  return null;
}

type RecommendationInput = {
  data: DebriefData;
  mission: MissionConfig;
  deviations: SegmentDeviation[];
};

/**
 * המלצות התחקיר. פונקציה טהורה — היא מיוצאת מחוץ לרכיב כדי שניתן יהיה לבדוק
 * אותה מספרית (scripts/checks/debrief-rules.ts) ולא רק דרך הדפדפן.
 */
export function buildRecommendations({ data, mission, deviations }: RecommendationInput): string[] {
  const items: string[] = [];
  const isStatic = mission.movement === 'static';
  const passThreshold = mission.successCriteria.kind === 'orient-and-identify'
    ? mission.successCriteria.maxOrientationErrorDegrees
    : null;

  if (data.orientationError !== null && passThreshold !== null && data.orientationError > passThreshold) {
    items.push(
      `המפה הוצפנה בסטייה של ${formatDegrees(data.orientationError)}. חפשו פרט שטח קווי ארוך — רכס או ערוץ — וסובבו את הגיליון עד שהוא מצביע לאותו כיוון בשטח.`,
    );
  }

  const missed = data.identifications?.filter((item) => !item.identified) ?? [];
  if (missed.length) {
    items.push(
      `לא זוהו: ${missed.map((item) => item.label).join(', ')}. מדדו במפה את האזימוט מנקודת העמידה אל הפרט, ואז סובבו את המבט לאותו אזימוט.`,
    );
  }

  const wasteful = data.identifications?.filter((item) => item.identified && item.attempts > 2) ?? [];
  if (wasteful.length) {
    items.push(`נדרשו יותר משני ניסיונות עבור ${wasteful.map((item) => item.label).join(', ')} — סימן שההצפנה עדיין לא יושבת על השטח.`);
  }

  if (!isStatic) {
    if (data.plannedRoute.length < 2) items.push('בפעם הבאה סמנו ציר מלא במפה לפני היציאה לשטח.');

    /**
     * כלל ההצפנה גם במשימת ניווט. עד כה התחקיר בדק את ההצפנה רק במשימה שכולה
     * הצפנה, למרות שהצפנת מפה היא התנאי המקדים לכל השוואה בין מפה לשטח.
     * ⚠️ הסף הוא ערך מימוש שלא אומת מול חומר הקורס.
     */
    if (data.orientationError !== null && data.orientationError > NOTABLE_ORIENTATION_ERROR_DEGREES) {
      items.push(
        `יצאתם לשטח כשהמפה מוצפנת בסטייה של ${formatDegrees(data.orientationError)} מכיוון העמידה. `
        + 'המפה לא הוצפנה לכיוון העמידה — תרגלו הצפנת מפה לפני היציאה לשטח: סובבו את הגיליון עד שרכס או ערוץ ארוך על הגיליון מצביע לאותו כיוון כמו בשטח.',
      );
    }

    // סיווג הסטייה הוא ההבדל בין תחקיר שמדווח מספר לבין תחקיר שמלמד.
    if (data.deviation) {
      const { deviation } = data;
      const minutes = Math.floor(deviation.startSeconds / 60).toString().padStart(2, '0');
      const seconds = Math.round(deviation.startSeconds % 60).toString().padStart(2, '0');
      const opening = `הסטייה החלה לאחר ${formatMeters(deviation.startDistance)} מ׳, כ־${minutes}:${seconds} מתחילת הניווט`;
      if (deviation.classification === 'unnoticed') {
        items.push(`${opening}, ונמשכה עד הסוף בלי שזוהתה. זו הטעות היקרה ביותר בניווט: לא הכיוון השגוי, אלא הזמן שעובר עד שמודים בו.`);
      } else if (deviation.classification === 'corrected') {
        items.push(`${opening}, ותוקנה בהמשך. בפעם הבאה נסו לקצר את הזמן עד הזיהוי — נקודת מטרה על הציר כל 100–150 מ׳ מגלה סטייה מוקדם יותר.`);
      } else {
        items.push(`${opening}, ואחריה עדכנתם את התכנון. שינוי תכנון מודע הוא החלטה לגיטימית — ובלבד שהוא נרשם בסיפור הדרך לפני שממשיכים.`);
      }
    }

    if (data.nizPlotErrorMeters !== null && data.nizPlotErrorMeters > NIZ_PLOT_TOLERANCE_METERS) {
      items.push(
        `שרטוט הנ.צ. סטה ב־${formatMeters(data.nizPlotErrorMeters)} מ׳ — כלומר נפלתם בתא רשת אחר. `
        + 'ספרו קודם את קווי הרשת מזרחה ורק אחר כך צפונה, ומקמו את הנקודה בתוך התא ולא על הקו.',
      );
    }

    if (data.impassableAttempts > 0) {
      items.push(
        `התנועה נחסמה במדרון ${data.impassableAttempts} פעמים. מדרון חסום הוא סימן שהציר עובר במקום שלא היה נבחר בשטח — תכננו דרך אוכף או לאורך קו רכס.`,
      );
    }

    const tolerance = azimuthTolerance(mission) ?? NOTABLE_AZIMUTH_ERROR_DEGREES;
    const graded = data.segmentAzimuths.filter((segment) => segment.azimuthError !== null);

    // כלל ייעודי למי שלא הזין אזימוט כלל — קודם לכן הוא פשוט לא קיבל שום משוב.
    if (data.plannedRoute.length >= 2 && graded.length === 0) {
      items.push(
        'לא הזנתם אזימוט לאף מקטע. בפעם הבאה מדדו אזימוט לכל מקטע בסיפור הדרך — זה מה שמאפשר לשמור כיוון כשאין תצפית ליעד.',
      );
    }

    const worstSegment = graded.reduce<typeof graded[number] | null>(
      (worst, segment) => (worst === null || (segment.azimuthError ?? 0) > (worst.azimuthError ?? 0) ? segment : worst),
      null,
    );
    if (worstSegment && (worstSegment.azimuthError ?? 0) >= Math.min(tolerance, NOTABLE_AZIMUTH_ERROR_DEGREES)) {
      const drift = worstSegment.lateralAtEndMeters ?? 0;
      items.push(
        `במקטע ${worstSegment.index} הוזן ${formatDegrees(worstSegment.enteredAzimuth ?? 0)}, לעומת ${formatDegrees(worstSegment.magneticAzimuth)} למקטע; הפרש של ${formatDegrees(worstSegment.azimuthError ?? 0)}`
        + `${drift >= 1 ? ` — כ־${formatMeters(drift)} מ׳ סטייה בקצה המקטע` : ''}.`
        + ` רף הדיוק במשימה הוא ${formatDegrees(tolerance)}. זכרו להפחית את הפרש הצפונים (${formatDegrees(data.declinationDegrees)}) מאזימוט המפה לפני היציאה.`,
      );
    }

    const worstDeviation = deviations.reduce((worst, segment) => Math.max(worst, segment.maxLateralMeters), 0);
    if (worstDeviation >= NOTABLE_LATERAL_DEVIATION_METERS) {
      items.push(
        `הסטייה הרוחבית המרבית מהציר המתוכנן הייתה ${formatMeters(worstDeviation)} מ׳. קחו נקודת מטרה על הציר כל 100–150 מ׳ וצעדו אליה — כך הסטייה מתגלה תוך כדי תנועה ולא בסופה.`,
      );
    }

    if (data.fixes.length === 0) {
      items.push('לא סימנתם אף הערכת מיקום בדרך. סימון "אני כאן" באמצע הרגל הוא מה שהופך את המפה מכלי מעקב לכלי אימות.');
    }

    const missedCheckpoints = mission.checkpoints.filter((checkpoint) => !data.checkpointsPassed.includes(checkpoint.id));
    if (mission.checkpoints.length && missedCheckpoints.length) {
      items.push(
        `לא עברתם ליד: ${missedCheckpoints.map((checkpoint) => checkpoint.label).join(', ')}. נקודת אימות שלא נראתה היא הסימן המוקדם ביותר לכך שהמקטע סטה.`,
      );
    }

    /*
     * ‏M11: זיהוי שגוי הוא טעות **אחרת** מסטייה בכיוון, והיא דורשת תיקון אחר.
     * חניך שסטה צריך לשפר שמירת אזימוט; חניך שהגיע לפרט הדומה צריך לאמת נקודה.
     */
    // ‏`?? []` אינו הגנה מיותרת: ניסיון שנשמר בגרסת schema קודמת נטען לתחקיר
    // בלי השדה הזה, וקריסה כאן הייתה מוחקת למדריך את כל ההיסטוריה.
    const wrongIdentifications = (data.identificationChoices ?? []).filter((choice) => !choice.correct);
    if (wrongIdentifications.length) {
      const worst = wrongIdentifications.reduce((a, b) => (b.errorMeters > a.errorMeters ? b : a));
      items.push(
        `הכרזתם על פרט שגוי ${wrongIdentifications.length === 1 ? 'פעם אחת' : `${wrongIdentifications.length} פעמים`} — הפרט הנכון היה ${formatMeters(worst.errorMeters)} מ׳ משם. זו אינה סטייה בכיוון אלא כשל באימות נקודה: לפני שמכריזים «הגעתי», מחפשים את הפרט המבחין ולא את הצורה הכללית.`,
      );
    }

    /*
     * ‏M16: הגעה ליעד אינה הצלחה מלאה אם הציר עצמו לא בוצע. חניך שנפל על היעד
     * במקרה וחניך שעבר בכל נקודות האימות הם שני מקרים שדורשים תיקון שונה לגמרי,
     * והתחקיר חייב להבחין ביניהם.
     */
    if (mission.requiredCheckpoints > 0 && data.checkpointsPassed.length < mission.requiredCheckpoints) {
      items.push(
        `הגעתם ליעד אך עברתם ב־${data.checkpointsPassed.length} מתוך ${mission.requiredCheckpoints} נקודות האימות הנדרשות. הגעה ליעד בלי לעבור בנקודות האימות אינה ניווט מתוכנן — היא מקרה.`,
      );
    }

    if (data.distanceWalked > data.plannedDistance * 1.45 && data.plannedDistance > 0) {
      items.push(`${EXECUTED_ROUTE} ארוך משמעותית מהתכנון. היעזרו בעוגנים חזותיים כדי לזהות סטייה מוקדם יותר.`);
    }
    if (data.distanceToGoal > reachRadius(mission)) {
      items.push('סיימתם מחוץ לטווח היעד. חזרו לנקודה האחרונה שזוהתה בוודאות ובצעו הערכת כיוון מחדש.');
    }
  }

  /*
   * ‏M28: כשאין סיפור דרך, התחקיר נוקב **בשם** העוגנים שהציר עובר לידם ובמרחק
   * המחושב מנתוני המשימה. הניסוח הקודם דיבר על «השלוחה, הערוץ והמגדל» בה"א
   * הידיעה, כאילו הוצגו לחניך קודם — בעוד שאף אחד משלושתם לא נקרא בשם בשום
   * מקום בממשק.
   */
  if (!isStatic && !data.story.trim()) {
    const axisLandmarks = landmarks
      .map((landmark) => ({
        landmark,
        alongAxis: distanceToSegment(landmark.position, mission.start, mission.goal),
        fromStart: distanceBetween(mission.start, landmark.position),
      }))
      .filter((entry) => entry.alongAxis < 320)
      .sort((a, b) => a.fromStart - b.fromStart)
      .slice(0, 2);
    const channelCrossing = firstChannelCrossing(mission.start, mission.goal);
    const parts = axisLandmarks.map((entry) => `${entry.landmark.label} (כ־${formatMeters(entry.fromStart)} מ׳ מהזינוק)`);
    if (channelCrossing !== null) parts.push(`חציית הערוץ אחרי כ־${formatMeters(channelCrossing)} מ׳`);
    if (parts.length) {
      items.push(
        `לא כתבתם סיפור דרך. הציר הזה עובר ליד ${parts.join(', ')} — משפט אחד כמו «הערוץ נשאר מימין עד שרואים את ${axisLandmarks[0]?.landmark.label ?? 'הפרט'}» היה מאפשר לזהות סטייה עוד לפני שהיא גדלה.`,
      );
    }
  }

  if (items.length === 0) {
    // הענף "לא הוזן אזימוט" כבר טופל ככלל ייעודי למעלה, ולכן אם הגענו לכאן
    // האזימוט נבדק בפועל ואין משפט שמשבח על בדיקה שלא נעשתה.
    items.push(isStatic
      ? 'ההצפנה והזיהויים היו מדויקים. אתם מוכנים לרגל הקצרה על מעקה (01b).'
      : 'הציר שבוצע לא חרג מהתכנון והגעתם לטווח היעד. בתרגול הבא הוסיפו לסיפור הדרך נקודת אימות אחת לכל מקטע — פרט שטח שחייבים לעבור לידו — כדי לזהות סטייה תוך כדי תנועה ולא רק בסוף.');
  }

  return items;
}
