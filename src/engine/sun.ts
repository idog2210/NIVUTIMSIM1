import type { MissionLighting } from '../types';

/**
 * מיקום השמש — **מקור אמת יחיד** לצל, לדיסק שבשמיים ולניווט לפי שמש.
 *
 * קודם לכן כיוון השמש הוגדר פעמיים כמספרי קסם שאינם מסונכרנים: מה־DirectionalLight
 * התקבל אזימוט 238.80° וגובה 48.55°, ואילו שיידר השמיים קידד
 * ‎normalize(-0.55, 0.62, 0.35)‎ שהוא 237.53°/43.56° — פער של 5.25°, כלומר הצללים
 * בסצנה לא תאמו לשמש הנראית. כאן שני הצרכנים נגזרים מאותו חישוב.
 *
 * האלגוריתם הוא ה־Solar Calculator של NOAA (NOAA ESRL Global Monitoring
 * Laboratory, "General Solar Position Calculations"), שמדויק לכ־0.1° בטווח
 * 1950–2050 — כלומר מקור חיצוני נקוב ולא הערכה פנימית. **מה שלא אומת** הוא
 * הצד הקורסי: אילו שעות יום ותנאי ראות מלמדים ובאיזה שלב (COURSE_CONTENT_MATRIX).
 */

const RAD = Math.PI / 180;
const DEG = 180 / Math.PI;

export type SunPosition = {
  /** אזימוט השמש, מעלות מצפון בכיוון השעון */
  azimuthDegrees: number;
  /** גובה השמש מעל האופק, במעלות. שלילי = מתחת לאופק */
  elevationDegrees: number;
  /** נטיית השמש באותו יום, במעלות */
  declinationDegrees: number;
  /** משוואת הזמן, בדקות */
  equationOfTimeMinutes: number;
};

/**
 * הרדיוס הזוויתי של דיסק השמש כפי שהוא נראה מכדור הארץ, במעלות.
 * הערך האמיתי הוא 0.266°; הקוד הקודם צייר חצי־עוצמה ב־2.36°, פי 8.9 מהאמיתי,
 * ולכן הדיסק נקרא כערפילית ולא כגוף שאפשר לכוון אליו.
 */
export const SUN_ANGULAR_RADIUS_DEGREES = 0.266;

/** אותו רדיוס ברדיאנים — הערך שהשיידר מקבל */
export const SUN_ANGULAR_RADIUS_RADIANS = SUN_ANGULAR_RADIUS_DEGREES * RAD;

/**
 * מיקום השמש לפי מקום, יום בשנה ושעה מקומית.
 *
 * `utcOffsetHours` הוא אזור הזמן ולא קו האורך: ההפרש ביניהם הוא בדיוק מה שיוצר
 * את ההסטה של שעת הצהריים האמיתית מ־12:00 (בישראל כ־39 דקות בקיץ).
 */
export function solarPosition(lighting: MissionLighting): SunPosition {
  const { latitude, longitude, dayOfYear, localHour, utcOffsetHours } = lighting;

  // γ — «השנה השברירית»: הזווית סביב המסלול, ברדיאנים.
  const gamma = ((2 * Math.PI) / 365) * (dayOfYear - 1 + (localHour - 12) / 24);

  const equationOfTimeMinutes = 229.18 * (
    0.000075
    + 0.001868 * Math.cos(gamma)
    - 0.032077 * Math.sin(gamma)
    - 0.014615 * Math.cos(2 * gamma)
    - 0.040849 * Math.sin(2 * gamma)
  );

  const declination = 0.006918
    - 0.399912 * Math.cos(gamma)
    + 0.070257 * Math.sin(gamma)
    - 0.006758 * Math.cos(2 * gamma)
    + 0.000907 * Math.sin(2 * gamma)
    - 0.002697 * Math.cos(3 * gamma)
    + 0.00148 * Math.sin(3 * gamma);

  const timeOffsetMinutes = equationOfTimeMinutes + 4 * longitude - 60 * utcOffsetHours;
  const trueSolarTime = localHour * 60 + timeOffsetMinutes;
  // זווית השעה: 0 בצהריים השמשיים, שלילית לפניהם.
  const hourAngle = trueSolarTime / 4 - 180;

  const latRad = latitude * RAD;
  const haRad = hourAngle * RAD;
  const cosZenith = Math.max(-1, Math.min(1,
    Math.sin(latRad) * Math.sin(declination) + Math.cos(latRad) * Math.cos(declination) * Math.cos(haRad),
  ));
  const zenith = Math.acos(cosZenith);
  const sinZenith = Math.sin(zenith);

  let azimuthDegrees: number;
  if (sinZenith < 1e-6) {
    azimuthDegrees = 180;
  } else {
    const cosAzimuth = Math.max(-1, Math.min(1,
      (Math.sin(declination) - Math.sin(latRad) * cosZenith) / (Math.cos(latRad) * sinZenith),
    ));
    const fromNorth = Math.acos(cosAzimuth) * DEG;
    azimuthDegrees = hourAngle > 0 ? 360 - fromNorth : fromNorth;
  }

  return {
    azimuthDegrees: ((azimuthDegrees % 360) + 360) % 360,
    elevationDegrees: 90 - zenith * DEG,
    declinationDegrees: declination * DEG,
    equationOfTimeMinutes,
  };
}

/**
 * וקטור היחידה **אל** השמש בקואורדינטות העולם.
 *
 * מוסכמת הצירים של הפרויקט: ‎+X‎ מזרחה, ‎-Z‎ צפונה, ‎+Y‎ למעלה — אותה מוסכמה שממנה
 * נגזר `azimuthBetween`. מיקום ה־DirectionalLight וגם ה־uniform של השמיים
 * מחושבים מכאן, ולכן אי אפשר שייפרדו.
 */
export function sunDirection(position: SunPosition) {
  const elevation = position.elevationDegrees * RAD;
  const azimuth = position.azimuthDegrees * RAD;
  const horizontal = Math.cos(elevation);
  return {
    x: horizontal * Math.sin(azimuth),
    y: Math.sin(elevation),
    z: -horizontal * Math.cos(azimuth),
  };
}

/** האם השמש מתחת לאופק — המצב שבו הסצנה עוברת לתאורת לילה */
export function isNight(position: SunPosition) {
  return position.elevationDegrees <= 0;
}

/** השעה המקומית כמחרוזת HH:MM, לתצוגה ב־HUD */
export function formatLocalHour(localHour: number) {
  const total = Math.round(((localHour % 24) + 24) % 24 * 60);
  const hours = Math.floor(total / 60) % 24;
  const minutes = total % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}
