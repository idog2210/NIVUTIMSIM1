/// <reference types="vite/client" />

/**
 * גיבוב קוד המקור של התבליט, נקבע ב־`vite.config.ts`.
 *
 * מפתח התוקף של הגזרה השמורה. אינו קיים כשהמודולים נטענים מחוץ ל־Vite (תסריטי
 * הסקר), ולכן כל שימוש בו עובר דרך בדיקת `typeof`.
 */
declare const __TERRAIN_BUILD_ID__: string;
