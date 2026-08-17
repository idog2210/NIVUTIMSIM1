/**
 * מקור אמת יחיד לעיצוב מספרים לתצוגה.
 *
 * קודם לכן כל רכיב עיצב לעצמו: ה־HUD השתמש ב־toLocaleString('he-IL') בשורה אחת
 * וב־Math.round גולמי בשורה שאחריה, והתחקיר והמפה עיגלו ישירות בתוך JSX. התוצאה
 * הייתה פורמט לא אחיד לאותו סוג ערך בין מסכים.
 *
 * העיצוב מחזיר את **החלק המספרי בלבד**. יחידות בעברית (מ׳) נשארות מחוץ לאסימון
 * המבודד, כדי שהבידוד הדו־כיווני יחול רק על ספרות וסימנים ניטרליים — ראו
 * src/components/Measure.tsx.
 */

const INTEGER_FORMAT = new Intl.NumberFormat('he-IL', { maximumFractionDigits: 0 });

export function formatInteger(value: number) {
  return INTEGER_FORMAT.format(Math.round(value));
}

/** מטרים כמספר שלם, ללא היחידה */
export function formatMeters(value: number) {
  return formatInteger(value);
}

/** מעלות עם סימן המעלה. `pad` מרפד ל־three ספרות, כמקובל בכתיבת אזימוט */
export function formatDegrees(value: number, pad = false) {
  const rounded = Math.round(value);
  const digits = pad ? String(Math.abs(rounded) % 360).padStart(3, '0') : String(Math.abs(rounded));
  return `${rounded < 0 ? '−' : ''}${digits}°`;
}

/** מעלות עם ספרה אחת אחרי הנקודה, לערכים שבהם עיגול לשלם מסתיר את המדידה */
export function formatPreciseDegrees(value: number) {
  return `${value.toFixed(1)}°`;
}

/** מ״מ:שנ, לשימוש בטלמטריה ובתחקיר כאחד */
export function formatDuration(seconds: number) {
  const safe = Math.max(0, Math.floor(seconds));
  return `${String(Math.floor(safe / 60)).padStart(2, '0')}:${String(safe % 60).padStart(2, '0')}`;
}

/** יחס מהצורה 3/4 */
export function formatRatio(done: number, total: number) {
  return `${formatInteger(done)}/${formatInteger(total)}`;
}

/** אחוזים כמספר שלם */
export function formatPercent(fraction: number) {
  return `${formatInteger(fraction * 100)}%`;
}
