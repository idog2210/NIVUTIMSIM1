import type { ReactNode } from 'react';
import {
  formatDegrees,
  formatDuration,
  formatInteger,
  formatMeters,
  formatPreciseDegrees,
  formatRatio,
} from '../utils/format';

/**
 * בידוד דו־כיווני לאסימון מספרי.
 *
 * המסמך כולו dir="rtl". מחרוזת כמו "038°" מורכבת מספרות (חלשות־LTR) ומסימן
 * ניטרלי, ולפי כללי N1/N2 של אלגוריתם ה־bidi הסימן הניטרלי בסוף הרצף מקבל את
 * כיוון הפסקה ומוצג משמאל למספר — כלומר "°038". `unicode-bidi: isolate` יחד עם
 * `direction: ltr` על אסימון שמכיל ספרות וסימנים בלבד מחזיר את הסדר הנכון.
 *
 * יחידות בעברית (מ׳) נשארות **מחוץ** לאסימון: הן טקסט RTL חזק, והכללתן בתוך
 * אסימון LTR הייתה הופכת את מיקומן ביחס למספר.
 */
export function Num({ children }: { children: ReactNode }) {
  return <bdi className="num">{children}</bdi>;
}

export function Meters({ value }: { value: number }) {
  return <><Num>{formatMeters(value)}</Num> מ׳</>;
}

export function Degrees({ value, pad = false }: { value: number; pad?: boolean }) {
  return <Num>{formatDegrees(value, pad)}</Num>;
}

export function PreciseDegrees({ value }: { value: number }) {
  return <Num>{formatPreciseDegrees(value)}</Num>;
}

export function Duration({ seconds }: { seconds: number }) {
  return <Num>{formatDuration(seconds)}</Num>;
}

export function Count({ value }: { value: number }) {
  return <Num>{formatInteger(value)}</Num>;
}

export function Ratio({ done, total }: { done: number; total: number }) {
  return <Num>{formatRatio(done, total)}</Num>;
}
