import { BookOpenText, Check, X } from 'lucide-react';
import { useRef } from 'react';
import type { RouteCheckpoint, WorldPoint } from '../types';
import { azimuthBetween, distanceBetween, gridToMagnetic, smallestAngleDifference } from '../engine/coordinates';
import type { PlanCondition } from '../engine/planGate';
import { stepsForEstimate } from '../engine/pacing';
import { landmarks } from '../content/terrainFeatures';
import { useModalFocus } from '../hooks/useModalFocus';
import { Degrees, Meters } from './Measure';

type StoryPanelProps = {
  story: string;
  route: WorldPoint[];
  checkpoints: RouteCheckpoint[];
  azimuthInputs: Record<number, string>;
  /** אומדן המרחק שהחניך מסר לכל מקטע */
  distanceEstimates: Record<number, string>;
  /** העוגן הצפוי שהוצהר לכל מקטע */
  anchors: Record<number, string>;
  /** הפרש הצפונים בגזרה, כדי שהתווית תאמר במפורש איזה אזימוט מזינים */
  declinationDegrees: number;
  /** הכיול האישי — ממנו נגזר אומדן הצעדים שמוצג לצד אומדן המרחק */
  stepsPer100m: number;
  planConditions: PlanCondition[];
  /** true בשטח: הלוח מוצמד ואינו מודאלי */
  docked: boolean;
  onStoryChange: (value: string) => void;
  onAzimuthChange: (segment: number, value: string) => void;
  onDistanceEstimateChange: (segment: number, value: string) => void;
  onAnchorChange: (segment: number, value: string) => void;
  onClose: () => void;
};

export function StoryPanel({
  story,
  route,
  checkpoints,
  azimuthInputs,
  distanceEstimates,
  anchors,
  declinationDegrees,
  stepsPer100m,
  planConditions,
  docked,
  onStoryChange,
  onAzimuthChange,
  onDistanceEstimateChange,
  onAnchorChange,
  onClose,
}: StoryPanelProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  useModalFocus(panelRef, !docked);

  const segments = route.slice(1).map((point, index) => ({
    from: route[index],
    to: point,
    distance: distanceBetween(route[index], point),
    // האזימוט הנכון מחושב כאן אך **אינו מוצג** לצד שדה ריק: הצגתו הייתה מרוקנת
    // את התרגיל. הוא נחשף רק כהפרש, ורק אחרי שהחניך הזין ערך משלו.
    magneticAzimuth: gridToMagnetic(azimuthBetween(route[index], point), declinationDegrees),
  }));

  return (
    <div ref={panelRef} className={docked ? 'floating-tool story-tool docked' : 'floating-tool story-tool'} role="dialog" aria-modal={docked ? undefined : true} aria-labelledby="story-title">
      <header>
        <div><span className="panel-kicker">כרטיס ניווט</span><h2 id="story-title" data-modal-title tabIndex={-1}>סיפור הדרך</h2></div>
        <button className="close-button" type="button" onClick={onClose} aria-label="סגירת סיפור דרך"><X size={21} /></button>
      </header>
      <div className="story-intro">
        <BookOpenText size={22} />
        <p>
          סיפור דרך הוא מה שתראו בדרך, לא מה שתעשו. לכל מקטע כתבו: מה בולט מימין ומשמאל,
          מה אתם חוצים, מה מאשר שאתם על הציר, ומה יגיד לכם שעברתם את היעד.
        </p>
      </div>
      {/*
        המונח "נקודת אימות" מוגדר כאן, לפני השימוש הראשון בו — קודם לכן הוא הופיע
        לראשונה בהמלצות התחקיר, אחרי שהמשימה כבר הסתיימה.
      */}
      <p className="definition-note">
        <strong>נקודת אימות</strong> — פרט שטח שהציר עובר לידו ושחייבים לראות בדרך: אוכף, חציית ערוץ,
        פיצול שביל. אם לא ראיתם אותו — סטיתם, וזה הסימן המוקדם ביותר לכך.
      </p>
      {planConditions.length > 0 && (
        <div className="structured-segments">
          <div className="subheading"><strong>מה חסר לפני היציאה</strong><span>{planConditions.filter((item) => item.met).length}/{planConditions.length}</span></div>
          {planConditions.map((condition) => (
            <div className={condition.met ? 'plan-row met' : 'plan-row missing'} key={condition.id}>
              <span className="plan-mark" aria-hidden="true">{condition.met ? <Check size={14} /> : <X size={14} />}</span>
              <div><small>{condition.label}</small><strong>{condition.detail}</strong></div>
            </div>
          ))}
        </div>
      )}
      {checkpoints.length > 0 && (
        <div className="structured-segments">
          <div className="subheading"><strong>נקודות האימות של המשימה</strong><span>{checkpoints.length}</span></div>
          {checkpoints.map((checkpoint, index) => (
            <div className="structured-row" key={checkpoint.id}>
              <span className="segment-badge">{String.fromCharCode(1488 + index)}</span>
              <div><small>{checkpoint.label}</small><strong className="checkpoint-description">{checkpoint.description}</strong></div>
            </div>
          ))}
        </div>
      )}
      <label className="field-label" htmlFor="route-story">סיפור דרך חופשי</label>
      <textarea
        id="route-story"
        className="story-textarea"
        value={story}
        onChange={(event) => onStoryChange(event.target.value)}
        placeholder="לדוגמה: מהזינוק יורדים אל הערוץ, השלוחה נשארת משמאל, חוצים את השביל אחרי כ־250 צעדים; אם מגיעים למגדל האבן — עברנו את הנקודה."
      />
      <p className="field-note">הטקסט החופשי נשמר כמסמך אישי ואינו מקבל ציון ואינו מנותח.</p>
      <div className="structured-segments">
        <div className="subheading"><strong>כרטיס הניווט</strong><span>{segments.length} מקטעים</span></div>
        {/* מה בדיוק מזינים כאן: האזימוט המגנטי לביצוע, כלומר אזימוט המפה פחות
            הפרש הצפונים. זה גם הערך שהתחקיר משווה מולו. */}
        <p className="field-note">
          הזינו את <strong>האזימוט המגנטי לביצוע</strong>: אזימוט המפה של המקטע פחות הפרש הצפונים
          ({declinationDegrees > 0 ? '+' : ''}<Degrees value={declinationDegrees} />). אומדן המרחק הוא
          <strong> שלכם</strong> — הוא מה שיושווה למרחק שתצעדו בפועל.
        </p>
        {segments.length === 0 ? (
          <div className="empty-state">יש לסמן תחילה ציר במפה.</div>
        ) : segments.map((segment, index) => {
          const entered = azimuthInputs[index];
          const enteredValue = entered !== undefined && entered.trim() !== '' ? Number(entered) : null;
          const difference = enteredValue === null || !Number.isFinite(enteredValue)
            ? null
            : smallestAngleDifference(enteredValue, segment.magneticAzimuth);
          const estimateText = distanceEstimates[index] ?? '';
          const estimateValue = estimateText.trim() === '' ? null : Number(estimateText);
          return (
            <div className="structured-row card-row" key={`${segment.to.x}-${segment.to.z}`}>
              <span className="segment-badge">{index + 1}</span>
              <div className="card-row-body">
                <div className="card-cell"><small>מרחק מחושב על הגיליון</small><strong><Meters value={segment.distance} /></strong></div>
                <label className="card-cell">
                  <small>אזימוט מגנטי לביצוע</small>
                  <span className="degree-input">
                    <input
                      inputMode="numeric"
                      value={azimuthInputs[index] ?? ''}
                      onChange={(event) => onAzimuthChange(index, event.target.value.replace(/[^0-9]/g, '').slice(0, 3))}
                      aria-label={`אזימוט מגנטי לביצוע למקטע ${index + 1}`}
                    />
                    <b>°</b>
                  </span>
                  {/* הבדיקה נחשפת רק אחרי הזנה — ולא כהדפסת התשובה לצד שדה ריק */}
                  {difference !== null && (
                    <small className={difference <= 3 ? 'band-good' : difference <= 8 ? 'band-warn' : 'band-bad'}>
                      הפרש מהמדידה על המפה: <Degrees value={difference} />
                    </small>
                  )}
                </label>
                <label className="card-cell">
                  <small>אומדן המרחק שלכם</small>
                  <span className="degree-input">
                    <input
                      inputMode="numeric"
                      value={estimateText}
                      onChange={(event) => onDistanceEstimateChange(index, event.target.value.replace(/[^0-9]/g, '').slice(0, 4))}
                      aria-label={`אומדן המרחק למקטע ${index + 1}`}
                    />
                    <b>מ׳</b>
                  </span>
                  {estimateValue !== null && Number.isFinite(estimateValue) && (
                    <small>≈ {stepsForEstimate(estimateValue, stepsPer100m)} צעדים בכיול שלכם</small>
                  )}
                </label>
                <label className="card-cell">
                  <small>עוגן צפוי במקטע</small>
                  <select
                    value={anchors[index] ?? ''}
                    onChange={(event) => onAnchorChange(index, event.target.value)}
                    aria-label={`העוגן הצפוי במקטע ${index + 1}`}
                  >
                    <option value="">— בחרו עוגן —</option>
                    {landmarks.map((landmark) => (
                      <option key={landmark.id} value={landmark.id}>{landmark.label}</option>
                    ))}
                  </select>
                  <small>בשטח אשרו את המעבר לידו במקש <kbd>B</kbd></small>
                </label>
              </div>
            </div>
          );
        })}
      </div>
      <button className="primary-button full-width" type="button" onClick={onClose}>שמירה וחזרה לשטח</button>
    </div>
  );
}
