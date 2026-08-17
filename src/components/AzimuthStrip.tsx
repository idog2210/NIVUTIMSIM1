import { Degrees } from './Measure';

/**
 * רצועת אזימוט קבועה ב־HUD.
 *
 * ה־heading הוא הנתון החשוב ביותר לחניך ניווט, והוא היה היחיד שאי אפשר לראות
 * תוך כדי הליכה: כדי לדעת לאן הוא פונה החניך היה חייב לעצור ולפתוח את המצפן.
 * "ללכת על אזימוט" — הפעולה הבסיסית ביותר בניווט — הייתה בלתי אפשרית בפועל.
 *
 * ⚠️ אין `aria-live` על הערך: הוא מתעדכן עשר פעמים בשנייה, והכרזה בקצב הזה היא
 * רעש ולא נגישות. הקריאה זמינה לקורא מסך דרך ה־aria-label של המכל.
 */

/** פיקסלים לכל מעלה על הסרגל */
const PX_PER_DEGREE = 2;

/** חצי רוחב החלון הנראה, במעלות */
const HALF_WINDOW_DEGREES = 60;

const WINDOW_WIDTH = HALF_WINDOW_DEGREES * 2 * PX_PER_DEGREE;

const CARDINALS: Record<number, string> = { 0: 'צ', 90: 'מז', 180: 'ד', 270: 'מע' };

/**
 * הסרגל מצויר שלוש פעמים ברצף (‎-360..0..360‎) כדי שהמעבר דרך צפון יהיה רציף
 * ולא יקפוץ מ־359° ל־0°.
 */
const ticks = (() => {
  const items: { offset: number; degrees: number; major: boolean; label: string | null }[] = [];
  for (let repeat = -1; repeat <= 1; repeat += 1) {
    for (let degrees = 0; degrees < 360; degrees += 10) {
      const cardinal = CARDINALS[degrees];
      items.push({
        offset: (repeat * 360 + degrees) * PX_PER_DEGREE,
        degrees,
        major: degrees % 30 === 0,
        label: cardinal ?? (degrees % 30 === 0 ? String(degrees) : null),
      });
    }
  }
  return items;
})();

export function AzimuthStrip({ heading }: { heading: number }) {
  const rounded = Math.round(heading) % 360;
  return (
    <div className="azimuth-strip" aria-label={`אזימוט רשת נוכחי ${rounded} מעלות`}>
      <div className="azimuth-window" style={{ width: WINDOW_WIDTH }}>
        {/* הסרגל הוא מכשיר מספרי ולכן הוא LTR מפורש, כמו חוגת המצפן: פנייה ימינה
            מזיזה את המספרים שמאלה, בדיוק כמו על סרט כיוון אמיתי. */}
        <div
          className="azimuth-scale"
          dir="ltr"
          // הטלמטריה מוגבלת ל־10Hz; המעבר הליניארי הקצר מגשר על המרווח כך שהתנועה
          // נראית רציפה בלי להעלות את קצב הרינדור של הממשק.
          style={{ transform: `translateX(${-heading * PX_PER_DEGREE}px)` }}
        >
          {ticks.map((tick) => (
            <span
              key={`${tick.offset}`}
              className={tick.major ? 'azimuth-tick major' : 'azimuth-tick'}
              style={{ left: `calc(50% + ${tick.offset}px)` }}
            >
              {tick.label && <b className={CARDINALS[tick.degrees] ? 'cardinal' : undefined}>{tick.label}</b>}
            </span>
          ))}
        </div>
        <span className="azimuth-lubber" aria-hidden="true" />
      </div>
      {/* מסומן במפורש כאזימוט **רשת**: המצפן מציג את אותו כיוון פחות הפרש
          הצפונים, ובלי התווית שני המספרים היו נראים כסתירה. */}
      <span className="azimuth-label">אזימוט<br />רשת</span>
      <strong className="azimuth-readout"><Degrees value={rounded} pad /></strong>
    </div>
  );
}
