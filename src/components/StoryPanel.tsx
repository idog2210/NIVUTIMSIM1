import { BookOpenText, X } from 'lucide-react';
import type { WorldPoint } from '../types';
import { azimuthBetween, distanceBetween } from '../engine/coordinates';

type StoryPanelProps = {
  story: string;
  route: WorldPoint[];
  azimuthInputs: Record<number, string>;
  onStoryChange: (value: string) => void;
  onAzimuthChange: (segment: number, value: string) => void;
  onClose: () => void;
};

export function StoryPanel({ story, route, azimuthInputs, onStoryChange, onAzimuthChange, onClose }: StoryPanelProps) {
  const segments = route.slice(1).map((point, index) => ({
    from: route[index],
    to: point,
    distance: distanceBetween(route[index], point),
    correctAzimuth: azimuthBetween(route[index], point),
  }));

  return (
    <div className="floating-tool story-tool" role="dialog" aria-modal="true" aria-labelledby="story-title">
      <header>
        <div><span className="panel-kicker">מסמך אישי</span><h2 id="story-title">סיפור הדרך</h2></div>
        <button className="close-button" type="button" onClick={onClose} aria-label="סגירת סיפור דרך"><X size={21} /></button>
      </header>
      <div className="story-intro"><BookOpenText size={22} /><p>כתבו במילים שלכם מה צפוי בכל מקטע. הטקסט נשמר כפי שנכתב ואינו מקבל ציון אוטומטי.</p></div>
      <label className="field-label" htmlFor="route-story">סיפור דרך חופשי</label>
      <textarea id="route-story" className="story-textarea" value={story} onChange={(event) => onStoryChange(event.target.value)} placeholder="לדוגמה: מהפיצול אעלה על השלוחה, הערוץ יישאר מימין..." />
      <div className="structured-segments">
        <div className="subheading"><strong>נתוני המקטעים</strong><span>{segments.length} מקטעים</span></div>
        {segments.length === 0 ? (
          <div className="empty-state">יש לסמן תחילה ציר במפה.</div>
        ) : segments.map((segment, index) => (
          <div className="structured-row" key={`${segment.to.x}-${segment.to.z}`}>
            <span className="segment-badge">{index + 1}</span>
            <div><small>מרחק מחושב</small><strong>{Math.round(segment.distance)} מ׳</strong></div>
            <label>
              <small>אזימוט שהוזן</small>
              <span className="degree-input"><input inputMode="numeric" value={azimuthInputs[index] ?? ''} onChange={(event) => onAzimuthChange(index, event.target.value.replace(/[^0-9]/g, '').slice(0, 3))} aria-label={`אזימוט למקטע ${index + 1}`} /><b>°</b></span>
            </label>
          </div>
        ))}
      </div>
      <button className="primary-button full-width" type="button" onClick={onClose}>שמירה וחזרה לשטח</button>
    </div>
  );
}
