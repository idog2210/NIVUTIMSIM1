import { ArrowLeft, ArrowRight, Hand, X } from 'lucide-react';
import { useRef, useState } from 'react';
import type { WorldPoint } from '../types';
import { useModalFocus } from '../hooks/useModalFocus';

/** נקודה שהחניך יכול להצהיר שזיהה בוודאות — נבנית ממה שהוא באמת אישר בשטח */
export type KnownAnchorOption = {
  id: string;
  label: string;
  position: WorldPoint;
  /** מאיפה הנקודה הגיעה — מוצג לחניך כדי שיזכור מתי אישר אותה */
  origin: string;
};

export type OrientationStopDraft = {
  lastKnownId: string;
  lastKnownLabel: string;
  estimatedMetersSince: number;
  backAzimuth: number;
};

type OrientationStopPanelProps = {
  options: KnownAnchorOption[];
  onCancel: () => void;
  onComplete: (draft: OrientationStopDraft) => void;
};

/**
 * נוהל עצירת ההתמצאות.
 *
 * המיומנות החשובה ביותר בניווט אינה להגיע ליעד אלא לזהות שאיבדת התמצאות
 * ולהתאושש בשיטה מסודרת: לעצור מיד, לא להמשיך ללכת, לשחזר את המקטע האחרון שבו
 * היית בטוח, ולחזור אליו באזימוט חוזר. עד כה לא היה לרגע הזה שום כלי במוצר —
 * התחקיר אפילו ייעץ בדיעבד «חזרו לנקודה האחרונה שזוהתה בוודאות», עצה לנוהל
 * שהמערכת מעולם לא לימדה ולא תמכה בו.
 *
 * **המערכת אינה מתקנת את החניך כאן.** האזימוט החוזר שהוא מזין נשמר כפי שהוא;
 * ההשוואה לאזימוט הנכון מופיעה בתחקיר בלבד. שער לפני כל שלב מונע דילוג, כדי
 * שהנוהל יתורגל בסדר שבו מלמדים אותו.
 *
 * ⚠️ שלבי הנוהל, סדרם והמונח «אזימוט חוזר» לא אומתו מול חומר הקורס —
 * ראו docs/COURSE_CONTENT_MATRIX.md.
 */
export function OrientationStopPanel({ options, onCancel, onComplete }: OrientationStopPanelProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState(0);
  const [lastKnownId, setLastKnownId] = useState(options[0]?.id ?? '');
  const [metersSince, setMetersSince] = useState('');
  const [backAzimuth, setBackAzimuth] = useState('');
  useModalFocus(panelRef, true);

  const selected = options.find((option) => option.id === lastKnownId) ?? null;
  const metersValue = Number(metersSince);
  const azimuthValue = Number(backAzimuth);

  const stepReady = [
    Boolean(selected),
    metersSince.trim() !== '' && Number.isFinite(metersValue) && metersValue >= 0,
    backAzimuth.trim() !== '' && Number.isFinite(azimuthValue) && azimuthValue >= 0 && azimuthValue <= 360,
    true,
  ];

  const steps = [
    {
      title: 'מה הפרט האחרון שזיהיתם בוודאות?',
      body: 'לא «איפה אני חושב שאני» — מה הפרט האחרון שעמדתם לידו וידעתם בוודאות מה הוא. הרשימה מכילה רק נקודות שאתם עצמכם אישרתם.',
      content: options.length === 0 ? (
        <p className="field-note">
          עדיין לא אישרתם אף נקודה בשטח. הנקודה היחידה שיש לכם היא נקודת הזינוק —
          וזה בדיוק המצב שבו נוהל ההתאוששות הכי יקר.
        </p>
      ) : (
        <div className="recovery-options" role="radiogroup" aria-label="הנקודה האחרונה שזוהתה בוודאות">
          {options.map((option) => (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={option.id === lastKnownId}
              className={option.id === lastKnownId ? 'recovery-option active' : 'recovery-option'}
              onClick={() => setLastKnownId(option.id)}
            >
              <b>{option.label}</b>
              <small>{option.origin}</small>
            </button>
          ))}
        </div>
      ),
    },
    {
      title: 'כמה מטרים עברתם מאז?',
      body: 'ספרו לאחור: כמה מקטעים, כמה צעדים, כמה זמן. המספר הזה הוא רדיוס החיפוש שלכם.',
      content: (
        <label className="field-label">
          אומדן המרחק מאז אותה נקודה
          <span className="degree-input">
            <input
              inputMode="numeric"
              value={metersSince}
              onChange={(event) => setMetersSince(event.target.value.replace(/[^0-9]/g, '').slice(0, 4))}
              aria-label="אומדן המרחק במטרים מאז הנקודה האחרונה שזוהתה"
            />
            <b>מ׳</b>
          </span>
        </label>
      ),
    },
    {
      title: 'מה האזימוט החוזר אל אותה נקודה?',
      body: 'מדדו אותו על הגיליון והמירו לאזימוט מגנטי. המערכת אינה מתקנת אתכם כאן — ההפרש מהערך הנכון יופיע בתחקיר בלבד.',
      content: (
        <label className="field-label">
          אזימוט מגנטי חוזר
          <span className="degree-input">
            <input
              inputMode="numeric"
              value={backAzimuth}
              onChange={(event) => setBackAzimuth(event.target.value.replace(/[^0-9]/g, '').slice(0, 3))}
              aria-label="האזימוט המגנטי החוזר אל הנקודה האחרונה שזוהתה"
            />
            <b>°</b>
          </span>
        </label>
      ),
    },
    {
      title: 'חזרה לשטח',
      body: 'עכשיו לכו על האזימוט החוזר עד שתגיעו לנקודה. אל תתקנו כיוון באמצע הדרך — זו בדיוק הטעות שהביאה אתכם לכאן.',
      content: (
        <div className="recovery-summary">
          <div><span>הנקודה</span><strong>{selected?.label ?? '—'}</strong></div>
          <div><span>מרחק משוער</span><strong>{metersSince || '—'} מ׳</strong></div>
          <div><span>אזימוט חוזר</span><strong>{backAzimuth || '—'}°</strong></div>
        </div>
      ),
    },
  ];

  const current = steps[step];
  const isLast = step === steps.length - 1;

  return (
    <div className="guide-layer" role="presentation">
      <section
        ref={panelRef}
        className="guide-card recovery-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="recovery-title"
      >
        <div className="guide-progress" aria-label={`שלב ${step + 1} מתוך ${steps.length}`}>
          {steps.map((item, index) => <span className={index <= step ? 'active' : ''} key={item.title} />)}
        </div>
        <button className="close-button" type="button" onClick={onCancel} aria-label="ביטול נוהל העצירה"><X size={21} /></button>
        <div className="guide-heading-icon" aria-hidden="true"><Hand size={29} /></div>
        <span className="panel-kicker">עצירת התמצאות · {step + 1}/{steps.length}</span>
        <h2 id="recovery-title" data-modal-title tabIndex={-1}>{current.title}</h2>
        <p>{current.body}</p>
        {current.content}
        <p className="field-note">
          המונים קפואים כל עוד החלון פתוח: הזמן, המרחק והצעדים אינם מתקדמים, בדיוק
          כמו בשטח כשעוצרים ומתיישבים.
        </p>
        <footer className="guide-footer">
          <button className="secondary-button guide-back" type="button" disabled={step === 0} onClick={() => setStep((value) => value - 1)}>
            <ArrowRight size={18} /> חזרה
          </button>
          <button
            className="primary-button"
            type="button"
            disabled={!stepReady[step]}
            onClick={() => {
              if (!isLast) { setStep((value) => value + 1); return; }
              if (!selected) return;
              onComplete({
                lastKnownId: selected.id,
                lastKnownLabel: selected.label,
                estimatedMetersSince: metersValue,
                backAzimuth: azimuthValue,
              });
            }}
          >
            {isLast ? 'יציאה לשטח' : 'הבא'} <ArrowLeft size={18} />
          </button>
        </footer>
      </section>
    </div>
  );
}
