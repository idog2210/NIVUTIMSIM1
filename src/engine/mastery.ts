import type { AttemptRecord, MasteryState, MissionConfig } from '../types';

/**
 * שליטה (mastery) במקום נעילה בינארית.
 *
 * עד כה מיומנות נחשבה «נרכשה» אחרי הגעה מוצלחת אחת לרדיוס 20 מ׳ — לנצח, בלי
 * דרישת חזרתיות ובלי רף איכות. חניך שסטה מאות מטרים, ניחש והגיע בסוף נחשב זהה
 * לחניך שביצע ציר מדויק. כאן ההתקדמות נמדדת על **רצף הניסיונות האחרונים** ולפי
 * הקריטריונים שהשיעור עצמו מצהיר עליהם.
 *
 * ⚠️ ערכי הסף עצמם פנימיים — ראו docs/COURSE_CONTENT_MATRIX.md; הם מוצגים בממשק
 * כברירת מחדל לא־מאומתת.
 */

/** תקרת הניסיונות שנשמרים בפרופיל, כדי שהאחסון לא יגדל ללא גבול */
export const MAX_PROFILE_ATTEMPTS = 40;

export function attemptsFor(attempts: AttemptRecord[], missionId: string) {
  return attempts.filter((attempt) => attempt.missionId === missionId);
}

/**
 * הניסיונות שנספרים לשליטה: **לא** כוללים ניסיון שננטש.
 * פרישה נשמרת בהיסטוריה — היא חומר תחקיר — אך אינה שוברת רצף ואינה בונה אותו.
 */
export function countedAttempts(attempts: AttemptRecord[], missionId: string) {
  return attemptsFor(attempts, missionId).filter((attempt) => !attempt.abandoned);
}

const mean = (values: number[]) => (values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null);

/**
 * מצב השליטה בשיעור. מחזיר גם את פירוט הקריטריונים, כדי שכרטיס השיעור יציג
 * «N/M קריטריונים» ולא סימן וי בינארי.
 */
export function masteryFor(mission: MissionConfig, attempts: AttemptRecord[]): MasteryState {
  const relevant = countedAttempts(attempts, mission.id);
  const { consecutiveSuccesses, maxMeanAzimuthErrorDegrees, maxPacingErrorPercent } = mission.masteryCriteria;
  const window = relevant.slice(-consecutiveSuccesses);

  const criteria: MasteryState['criteria'] = [];

  const streak = window.length === consecutiveSuccesses && window.every((attempt) => attempt.success);
  criteria.push({
    label: `${consecutiveSuccesses} ניסיונות מוצלחים רצופים`,
    met: streak,
    detail: relevant.length === 0
      ? 'טרם בוצע ניסיון'
      : `${window.filter((attempt) => attempt.success).length} מתוך ${consecutiveSuccesses} האחרונים הצליחו`,
  });

  if (maxMeanAzimuthErrorDegrees !== null) {
    const errors = window.map((attempt) => attempt.meanAzimuthError).filter((value): value is number => value !== null);
    const average = mean(errors);
    criteria.push({
      label: `שגיאת אזימוט ממוצעת עד ${maxMeanAzimuthErrorDegrees}°`,
      met: average !== null && errors.length === window.length && window.length > 0 && average <= maxMeanAzimuthErrorDegrees,
      detail: average === null ? 'לא הוזן אזימוט' : `${average.toFixed(1)}°`,
    });
  }

  if (maxPacingErrorPercent !== null) {
    const errors = window.map((attempt) => attempt.pacingErrorPercent).filter((value): value is number => value !== null);
    const average = mean(errors);
    criteria.push({
      label: `שגיאת אומדן מרחק עד ${maxPacingErrorPercent}%`,
      met: average !== null && errors.length === window.length && window.length > 0 && average <= maxPacingErrorPercent,
      detail: average === null ? 'לא הוזן אומדן' : `${average.toFixed(1)}%`,
    });
  }

  const met = criteria.filter((item) => item.met).length;
  return { missionId: mission.id, met, total: criteria.length, criteria, mastered: met === criteria.length };
}

/**
 * מגמת שגיאת האזימוט על פני הניסיונות — משתפר, נשחק, או יציב.
 * מוצגת בתחקיר לצד הניסיון הנוכחי.
 */
export function errorTrend(values: (number | null)[]) {
  const numbers = values.filter((value): value is number => value !== null);
  if (numbers.length < 3) return null;
  const half = Math.floor(numbers.length / 2);
  const early = mean(numbers.slice(0, half));
  const late = mean(numbers.slice(half));
  if (early === null || late === null) return null;
  const delta = late - early;
  if (Math.abs(delta) < 0.5) return { direction: 'stable' as const, delta };
  return { direction: delta < 0 ? ('improving' as const) : ('worsening' as const), delta };
}
