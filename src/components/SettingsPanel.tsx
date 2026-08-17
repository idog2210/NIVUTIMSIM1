import { useRef, useState } from 'react';
import { Download, Upload, X } from 'lucide-react';
import type { ProgressState } from '../types';
import {
  FOV_MAX,
  FOV_MIN,
  MOUSE_SENSITIVITY_MAX,
  MOUSE_SENSITIVITY_MIN,
  TURN_RATE_MAX,
  TURN_RATE_MIN,
} from '../engine/movement.config';
import { STEP_UNIT_LABEL } from '../engine/locomotion';
import {
  HEIGHT_CM_MAX,
  HEIGHT_CM_MIN,
  STEPS_PER_100M_MAX,
  STEPS_PER_100M_MIN,
  estimateStepsFromHeight,
} from '../hooks/useProgress';
import { downloadJson, parseProfileExport } from '../hooks/storage';
import { useModalFocus } from '../hooks/useModalFocus';
import { Count, Degrees } from './Measure';

export type ProfileControls = {
  profiles: { id: string; name: string }[];
  activeProfileId: string;
  activeProfileName: string;
  onSelect: (id: string) => void;
  onCreate: (name: string, seed?: ProgressState) => void;
  onDelete: (id: string) => void;
  onReset: () => void;
  onRename: (id: string, name: string) => void;
};

type SettingsPanelProps = {
  progress: ProgressState;
  onChange: (update: Partial<ProgressState>) => void;
  onClose: () => void;
  profiles?: ProfileControls;
};

/**
 * מסך ההגדרות היחיד של המוצר — נפתח גם מהתפריט הראשי וגם מתפריט ההשהיה שבתוך
 * המשימה, ומשנה את התנהגות המנוע מיידית בלי לאתחל אותו ובלי לאבד את הציר.
 *
 * ⚠️ כל הערכים כאן הם ברירות מחדל של מימוש ולא ערכי הוראה
 * (docs/COURSE_CONTENT_MATRIX.md).
 */
export function SettingsPanel({ progress, onChange, onClose, profiles }: SettingsPanelProps) {
  const ref = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [newProfileName, setNewProfileName] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  useModalFocus(ref);

  const updateHeight = (heightCm: number) => {
    // שינוי הגובה מחשב מחדש את הכיול — ולכן הוא מוסבר במפורש מתחת לשדה.
    onChange({ heightCm, stepsPer100m: estimateStepsFromHeight(heightCm, progress.stepUnit) });
  };

  const updateStepUnit = (stepUnit: ProgressState['stepUnit']) => {
    onChange({ stepUnit, stepsPer100m: estimateStepsFromHeight(progress.heightCm, stepUnit) });
  };

  const importProfile = async (file: File) => {
    try {
      const parsed = parseProfileExport(JSON.parse(await file.text()));
      if (!parsed) throw new Error('קובץ שאינו פרופיל של מצפן השטח');
      profiles?.onCreate(parsed.name, parsed.progress);
      setImportError(null);
    } catch (error) {
      setImportError(error instanceof Error ? error.message : 'לא ניתן לקרוא את הקובץ');
    }
  };

  return (
    <div className="modal-scrim" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="settings-panel" role="dialog" aria-modal="true" aria-labelledby="settings-title" ref={ref}>
        <header>
          <h2 id="settings-title" data-modal-title tabIndex={-1}>הגדרות</h2>
          <button className="close-button" type="button" onClick={onClose} aria-label="סגירת הגדרות"><X size={20} /></button>
        </header>

        <section>
          <h3>כיול צעד</h3>
          <label className="field-label" htmlFor="settings-height">גובה החניך (ס״מ)</label>
          <input
            id="settings-height" className="number-input" type="number" min={HEIGHT_CM_MIN} max={HEIGHT_CM_MAX}
            value={progress.heightCm} onChange={(event) => updateHeight(Number(event.target.value))}
          />
          <p className="field-note">שינוי הגובה מחשב מחדש את מספר הצעדים; אם הזנתם ערך מדוד — הזינו אותו שוב אחריו.</p>

          <div className="segmented-control" role="radiogroup" aria-label="יחידת ספירת הצעדים">
            {(['single', 'double'] as const).map((unit) => (
              <button
                key={unit} type="button" role="radio" aria-checked={progress.stepUnit === unit}
                className={progress.stepUnit === unit ? 'active' : ''} onClick={() => updateStepUnit(unit)}
              >
                {STEP_UNIT_LABEL[unit]}
              </button>
            ))}
          </div>

          <label className="field-label" htmlFor="settings-steps">{STEP_UNIT_LABEL[progress.stepUnit]} ל־100 מטרים</label>
          <input
            id="settings-steps" className="number-input" type="number" min={STEPS_PER_100M_MIN} max={STEPS_PER_100M_MAX}
            value={progress.stepsPer100m} onChange={(event) => onChange({ stepsPer100m: Number(event.target.value) })}
          />
          <p className="field-note">
            כמה צעדים אתם עושים ב־100 מ׳ בקצב הליכה רגיל. בשטח מודדים זאת פעם אחת על מקטע מדוד וסופרים;
            כאן אפשר להתחיל מההערכה לפי הגובה ולעדכן אחרי התרגול.
          </p>
        </section>

        <section>
          <h3>שליטה ומבט</h3>
          <label className="field-label" htmlFor="settings-sensitivity">רגישות עכבר: <Count value={Math.round(progress.mouseSensitivity * 1000)} /></label>
          <input
            id="settings-sensitivity" className="range-input" type="range"
            min={MOUSE_SENSITIVITY_MIN * 1000} max={MOUSE_SENSITIVITY_MAX * 1000} step={5}
            value={Math.round(progress.mouseSensitivity * 1000)}
            onChange={(event) => onChange({ mouseSensitivity: Number(event.target.value) / 1000 })}
          />
          <label className="toggle-row compact">
            <input type="checkbox" checked={progress.invertY} onChange={(event) => onChange({ invertY: event.target.checked })} />
            <span><strong>היפוך ציר Y</strong><small>הזזת העכבר למעלה מורידה את המבט.</small></span>
          </label>
          <label className="field-label" htmlFor="settings-fov">שדה ראייה: <Degrees value={progress.fieldOfView} /></label>
          <input
            id="settings-fov" className="range-input" type="range" min={FOV_MIN} max={FOV_MAX}
            value={progress.fieldOfView} onChange={(event) => onChange({ fieldOfView: Number(event.target.value) })}
          />
          <label className="field-label" htmlFor="settings-turn">קצב סיבוב במקלדת: <Degrees value={progress.turnRate} />/ש׳</label>
          <input
            id="settings-turn" className="range-input" type="range" min={TURN_RATE_MIN} max={TURN_RATE_MAX}
            value={progress.turnRate} onChange={(event) => onChange({ turnRate: Number(event.target.value) })}
          />
        </section>

        <section>
          <h3>נגישות ותצוגה</h3>
          <label className="toggle-row compact">
            <input type="checkbox" checked={progress.reducedMotion} onChange={(event) => onChange({ reducedMotion: event.target.checked })} />
            <span><strong>הפחתת תנועה</strong><small>מבטל נדנוד הליכה ושינוי שדה ראייה בריצה.</small></span>
          </label>
          <label className="toggle-row compact">
            <input type="checkbox" checked={progress.largeInterface} onChange={(event) => onChange({ largeInterface: event.target.checked })} />
            <span><strong>ממשק גדול</strong><small>מגדיל את טיפוגרפיית ה־HUD — נדרש בהקרנה לכיתה.</small></span>
          </label>
          <div className="segmented-control" role="radiogroup" aria-label="פרופיל גרפיקה">
            {(['quality', 'performance'] as const).map((option) => (
              <button
                key={option} type="button" role="radio" aria-checked={progress.graphicsProfile === option}
                className={progress.graphicsProfile === option ? 'active' : ''}
                onClick={() => onChange({ graphicsProfile: option })}
              >
                {option === 'quality' ? 'איכות' : 'ביצועים'}
              </button>
            ))}
          </div>
          {/*
            רמת האיכות ניתנת גם לבחירה ידנית: בכיתה עם חומרה חלשה עדיף לקבע רמה
            מראש מאשר לחכות חמש שניות של 20FPS בכל כניסה למשימה. הרמה **אינה**
            משנה תבליט, עבירות או מידע ניווטי.
          */}
          <label className="field-label" htmlFor="settings-quality">רמת איכות תצוגה</label>
          <div className="segmented-control" role="radiogroup" aria-label="רמת איכות תצוגה" id="settings-quality">
            {(['auto', 1, 2, 3] as const).map((option) => (
              <button
                key={String(option)} type="button" role="radio" aria-checked={progress.qualityLevel === option}
                className={progress.qualityLevel === option ? 'active' : ''}
                onClick={() => onChange({ qualityLevel: option })}
              >
                {option === 'auto' ? 'אוטומטי' : `רמה ${option}`}
              </button>
            ))}
          </div>
        </section>

        <section>
          <h3>שמע</h3>
          {/*
            הצליל אינו קישוט: קצב הצעד השמיעתי נגזר מאותו כיול אישי שממנו נגזרים
            נדנוד המצלמה ומונה הצעדים, ולכן הוא מה שהופך ספירת פסיעות לתרגול
            קצבי אמיתי במקום מספר על המסך.
          */}
          <label className="toggle-row compact">
            <input type="checkbox" checked={progress.audioMuted} onChange={(event) => onChange({ audioMuted: event.target.checked })} />
            <span><strong>שקט מלא</strong><small>מכבה את כל ערוצי השמע — צעדים, רוח וצלילי ממשק.</small></span>
          </label>
          <label className="field-label" htmlFor="settings-volume">עוצמת שמע: <Count value={Math.round(progress.audioVolume * 100)} />%</label>
          <input
            id="settings-volume" type="range" min={0} max={100} step={5}
            value={Math.round(progress.audioVolume * 100)}
            disabled={progress.audioMuted}
            onChange={(event) => onChange({ audioVolume: Number(event.target.value) / 100 })}
          />
        </section>

        {profiles && (
          <section>
            <h3>חניך</h3>
            <label className="field-label" htmlFor="settings-profile">הפרופיל הפעיל</label>
            <select
              id="settings-profile" className="number-input" value={profiles.activeProfileId}
              onChange={(event) => profiles.onSelect(event.target.value)}
            >
              {profiles.profiles.map((profile) => <option key={profile.id} value={profile.id}>{profile.name}</option>)}
            </select>
            <label className="field-label" htmlFor="settings-profile-name">שם הפרופיל</label>
            <input
              id="settings-profile-name" className="number-input" type="text" value={profiles.activeProfileName}
              onChange={(event) => profiles.onRename(profiles.activeProfileId, event.target.value)}
            />
            <div className="map-action-grid">
              <input
                className="number-input" type="text" value={newProfileName} placeholder="שם חניך חדש"
                aria-label="שם חניך חדש" onChange={(event) => setNewProfileName(event.target.value)}
              />
              <button type="button" onClick={() => { if (newProfileName.trim()) { profiles.onCreate(newProfileName); setNewProfileName(''); } }}>
                הוספת חניך
              </button>
              <button type="button" onClick={profiles.onReset}>איפוס נתוני חניך</button>
              <button type="button" onClick={() => profiles.onDelete(profiles.activeProfileId)}>מחיקת פרופיל</button>
              <button type="button" onClick={() => downloadJson(`profile-${profiles.activeProfileName}.json`, { format: 'mitzpan-profile', version: 1, name: profiles.activeProfileName, progress })}>
                <Download size={16} /> ייצוא פרופיל
              </button>
              <button type="button" onClick={() => fileRef.current?.click()}><Upload size={16} /> ייבוא פרופיל</button>
            </div>
            <input
              ref={fileRef} type="file" accept="application/json" className="sr-only" aria-hidden="true" tabIndex={-1}
              onChange={(event) => { const file = event.target.files?.[0]; if (file) void importProfile(file); event.target.value = ''; }}
            />
            {importError && <p className="field-note error" role="alert">{importError}</p>}
            <p className="field-note">
              כיול הצעדים הוא מדד אישי. בעמדה משותפת פתחו פרופיל לכל חניך — כך ההתקדמות והכיול אינם נדרסים.
            </p>
          </section>
        )}
      </div>
    </div>
  );
}
