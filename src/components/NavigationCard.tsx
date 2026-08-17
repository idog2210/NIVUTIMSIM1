import type { MissionConfig } from '../types';
import type { PlanCondition } from '../engine/planGate';
import type { SegmentPlan } from '../engine/segmentPlan';
import { formatDuration } from '../utils/format';

type NavigationCardProps = {
  mission: MissionConfig;
  /** תמונת הגיליון בהצפנת צפון־למעלה, מיוצאת מהקנבס */
  mapImage: string;
  segments: SegmentPlan[];
  story: string;
  declinationDegrees: number;
  planConditions: PlanCondition[];
};

/**
 * כרטיס ניווט להדפסה — גיליון A4 יחיד.
 *
 * בניווט אמיתי החניך יוצא לשטח עם כרטיס ביד ורושם עליו תוך כדי תנועה. הסימולטור
 * מייצר בדיוק את הנתונים האלה — מקטעים עם מרחק ואזימוט, סיפור הדרך ומפת התכנון —
 * ואף פריט מהם לא יכול היה לצאת מהמסך: לא היה בקוד `canvas.toDataURL`, לא
 * `window.print`, ואף כלל `@media print` אחד.
 *
 * הרכיב מרונדר תמיד לתוך ה־DOM (מוסתר במסך, גלוי בהדפסה), כדי שההדפסה לא תדרוש
 * חלון חדש — מה שהיה נחסם בבנייה הארוזה של Electron.
 *
 * ⚠️ שמות העמודות והמינוח בכרטיס לא אומתו מול פורמט כרטיס הניווט של הקורס —
 * ראו docs/COURSE_CONTENT_MATRIX.md.
 */
export function NavigationCard({
  mission,
  mapImage,
  segments,
  story,
  declinationDegrees,
  planConditions,
}: NavigationCardProps) {
  const pad = (value: number) => String(Math.round(value)).padStart(3, '0');
  const anchorFor = (index: number) => mission.checkpoints[index]?.label ?? '';

  return (
    <div className="print-card" aria-hidden="true">
      <header className="print-card-head">
        <div>
          <h1>כרטיס ניווט · {mission.code} — {mission.title}</h1>
          <p>{mission.learningObjective}</p>
        </div>
        <dl>
          <div><dt>גזרה</dt><dd>{mission.lighting.preset}</dd></div>
          <div><dt>הפרש צפונים</dt><dd>{declinationDegrees > 0 ? '+' : ''}{declinationDegrees}°</dd></div>
          <div><dt>כיול צעדים</dt><dd>אישי</dd></div>
        </dl>
      </header>

      <p className="print-declaration">
        האזימוטים בטבלה הם <strong>אזימוט מגנטי לביצוע</strong> — אזימוט המפה פחות הפרש הצפונים
        ({declinationDegrees > 0 ? '+' : ''}{declinationDegrees}°). הפרש הצפונים נלקח ממודל IGRF ולא נקבע פנימית;
        שאר הערכים בכרטיס טרם אומתו מול חומר הקורס.
      </p>

      <img className="print-map" src={mapImage} alt="" />

      <table className="print-table">
        <thead>
          <tr>
            <th>מקטע</th>
            <th>אזימוט מגנטי</th>
            <th>מרחק</th>
            <th>צעדים</th>
            <th>טיפוס</th>
            <th>זמן משוער</th>
            <th>נקודת זיהוי צפויה</th>
            <th className="print-notes-column">הערות שטח</th>
          </tr>
        </thead>
        <tbody>
          {segments.map((segment, index) => (
            <tr key={`${index}-${segment.distance}`}>
              <td>{index + 1}</td>
              <td>{pad(segment.magneticAzimuth)}°</td>
              <td>{Math.round(segment.distance)} מ׳</td>
              <td>{Math.round(segment.steps)}</td>
              <td>{Math.round(segment.ascent)} מ׳</td>
              <td>{formatDuration(segment.seconds)}</td>
              <td>{anchorFor(index)}</td>
              <td className="print-notes-column" />
            </tr>
          ))}
          {segments.length === 0 && (
            <tr><td colSpan={8}>לא סומן ציר.</td></tr>
          )}
        </tbody>
      </table>

      <section className="print-story">
        <h2>סיפור הדרך</h2>
        <p>{story.trim() || '—'}</p>
      </section>

      {planConditions.length > 0 && (
        <section className="print-checklist">
          <h2>אישור תכנון</h2>
          <ul>
            {planConditions.map((condition) => (
              <li key={condition.id}>{condition.met ? '✓' : '✗'} {condition.label} — {condition.detail}</li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
