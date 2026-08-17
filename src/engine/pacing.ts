import type { LegMark } from '../types';

/**
 * אומדן מרחק — המדידה שהחניך עושה בעצמו.
 *
 * ספירת צעדים והערכת מרחק הן שתיים ממיומנויות הליבה של הקורס, וכל עוד ה־HUD
 * מציג במקביל גם מונה צעדים וגם מרחק מדויק במטרים, שתיהן מזויפות: החניך קורא
 * אודומטר שאין לו בשטח. כאן נשמר האומדן **שלו**, והמערכת מודדת את הפער.
 *
 * ⚠️ סף השגיאה שמעליו האומדן נחשב כישלון לא אומת מול חומר הקורס —
 * ראו docs/COURSE_CONTENT_MATRIX.md.
 */

/** שגיאת אומדן יחידה באחוזים, מסומנת: חיובי = הערכה ביתר */
export function signedErrorPercent(estimated: number, actual: number) {
  if (actual <= 0) return null;
  return ((estimated - actual) / actual) * 100;
}

/**
 * שגיאת האומדן הממוצעת בערך מוחלט, באחוזים.
 * null כשהחניך לא הזין אף אומדן — «אין נתון» ולא «אפס שגיאה».
 */
export function meanPacingErrorPercent(marks: LegMark[]) {
  const errors = marks
    .map((mark) => (mark.estimatedMeters === null ? null : signedErrorPercent(mark.estimatedMeters, mark.actualMeters)))
    .filter((value): value is number => value !== null)
    .map(Math.abs);
  if (!errors.length) return null;
  return errors.reduce((sum, value) => sum + value, 0) / errors.length;
}

/**
 * ההטיה השיטתית — האם החניך מעריך בעקביות בחסר או ביתר.
 *
 * זה המדד המעניין באמת: שגיאה מוחלטת של 12% שמתחלקת שווה בין חסר ליתר היא רעש,
 * ואילו 12% שכולם ביתר היא הטיה שאפשר לתקן בהוראה אחת.
 */
export function estimationBiasPercent(samples: { estimated: number; actual: number }[]) {
  const errors = samples
    .map((sample) => signedErrorPercent(sample.estimated, sample.actual))
    .filter((value): value is number => value !== null);
  if (!errors.length) return null;
  return errors.reduce((sum, value) => sum + value, 0) / errors.length;
}

/** ניסוח ההטיה בעברית, לתצוגה בסיום הדריל */
export function biasLabel(bias: number | null) {
  if (bias === null) return 'טרם נמדדה';
  if (Math.abs(bias) < 5) return 'ללא הטיה מובהקת';
  return bias > 0 ? `נטייה להערכה ביתר (${bias.toFixed(0)}%+)` : `נטייה להערכה בחסר (${bias.toFixed(0)}%)`;
}

/** אומדן הצעדים שנגזר מאומדן המרחק ומהכיול האישי */
export function stepsForEstimate(estimatedMeters: number, stepsPer100m: number) {
  return Math.round((estimatedMeters / 100) * stepsPer100m);
}
