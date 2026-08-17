/**
 * דגל מצב סקירת השטח.
 *
 * **אינו נגיש בגרסה הארוזה.** `import.meta.env.DEV` נחתך בזמן ה־build, ולכן
 * הענף כולו נעלם מחבילת ההפצה: חניך שיקליד ‎?review=1‎ ב־EXE לא יקבל דבר, וזה
 * חשוב — מצב הסקירה חושף את השיפועים ואת רשת הניקוז, כלומר את התשובות.
 */
export function reviewModeEnabled() {
  if (!import.meta.env.DEV) return false;
  if (typeof window === 'undefined') return false;
  return new URLSearchParams(window.location.search).get('review') === '1';
}

/** מהירות מצלמת התעופה, מטרים לשנייה */
export const REVIEW_FLY_SPEED = 114;
