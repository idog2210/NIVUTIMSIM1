import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Compass,
  Footprints,
  Map,
  MousePointer2,
  Route,
  ShieldCheck,
} from 'lucide-react';

type OnboardingGuideProps = {
  hasStarted: boolean;
  onComplete: () => void;
};

const steps = [
  {
    kicker: 'תדריך משימה',
    title: 'מה המטרה שלכם?',
    body: 'לתכנן ציר על המפה, לצאת לשטח מגוף ראשון ולהגיע אל נקודת היעד. המפה, המצפן וסיפור הדרך נשארים זמינים לאורך כל המשימה.',
    icon: Route,
    content: (
      <div className="guide-objective">
        <div><Map size={23} /><span><b>1. מתכננים</b><small>מסמנים ציר ומחברים ליעד</small></span></div>
        <ArrowLeft size={18} aria-hidden="true" />
        <div><Footprints size={23} /><span><b>2. מנווטים</b><small>קוראים שטח ושומרים כיוון</small></span></div>
        <ArrowLeft size={18} aria-hidden="true" />
        <div><ShieldCheck size={23} /><span><b>3. מסיימים</b><small>מקבלים תחקיר והשוואה</small></span></div>
      </div>
    ),
  },
  {
    kicker: 'שליטה מגוף ראשון',
    title: 'כך זזים ומביטים',
    body: 'אפשר להשתמש בפריסת משחק רגילה או בחצים. לחיצה אחת בתוך השטח נועלת את העכבר למבט חופשי; Esc משחרר אותו.',
    icon: MousePointer2,
    content: (
      <div className="guide-controls">
        <div className="guide-control-row">
          <div className="key-cluster" dir="ltr"><kbd>W</kbd><span><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd></span></div>
          <span><b>תנועה חופשית</b><small>W/S קדימה ואחורה · A/D לצדדים</small></span>
        </div>
        <div className="guide-control-row">
          <div className="key-cluster arrows" dir="ltr"><kbd>↑</kbd><span><kbd>←</kbd><kbd>↓</kbd><kbd>→</kbd></span></div>
          <span><b>חצים</b><small>קדימה, אחורה וסיבוב המבט</small></span>
        </div>
        <div className="guide-control-row compact"><kbd className="wide-key">Shift</kbd><span><b>ריצה</b><small>החזיקו תוך כדי תנועה</small></span></div>
        <div className="guide-control-row compact"><MousePointer2 size={27} /><span><b>מבט בעכבר</b><small>לחיצה בשטח ואז הזזת העכבר</small></span></div>
      </div>
    ),
  },
  {
    kicker: 'מוכנים לשטח',
    title: 'שלושה כלים — תמיד בהישג יד',
    body: 'כשתסגרו כלי תחזרו בדיוק לנקודה שבה עצרתם. המשחק נעצר אוטומטית בזמן קריאת מפה או כתיבת סיפור דרך.',
    icon: Compass,
    content: (
      <div className="guide-tools">
        <div><kbd>M</kbd><Map size={22} /><span><b>מפה</b><small>תכנון ומעקב</small></span></div>
        <div><kbd>C</kbd><Compass size={22} /><span><b>מצפן</b><small>כיוון ואזימוט</small></span></div>
        <div><kbd>N</kbd><Route size={22} /><span><b>סיפור דרך</b><small>תיעוד מקטעים</small></span></div>
        <div><kbd>H</kbd><ShieldCheck size={22} /><span><b>עזרה</b><small>פתיחת ההדרכה שוב</small></span></div>
      </div>
    ),
  },
];

export function OnboardingGuide({ hasStarted, onComplete }: OnboardingGuideProps) {
  const [step, setStep] = useState(0);
  const nextButtonRef = useRef<HTMLButtonElement>(null);
  const current = steps[step];
  const Icon = current.icon;

  useEffect(() => nextButtonRef.current?.focus(), [step]);

  return (
    <div className="guide-layer" role="presentation">
      <section className="guide-card" role="dialog" aria-modal="true" aria-labelledby="guide-title">
        <div className="guide-progress" aria-label={`שלב ${step + 1} מתוך ${steps.length}`}>
          {steps.map((item, index) => <span className={index <= step ? 'active' : ''} key={item.title} />)}
        </div>
        <button className="guide-skip" type="button" onClick={onComplete}>דלגו על ההדרכה</button>
        <div className="guide-heading-icon" aria-hidden="true"><Icon size={29} /></div>
        <span className="panel-kicker">{current.kicker} · {step + 1}/{steps.length}</span>
        <h2 id="guide-title">{current.title}</h2>
        <p>{current.body}</p>
        {current.content}
        <footer className="guide-footer">
          <button className="secondary-button guide-back" type="button" disabled={step === 0} onClick={() => setStep((value) => value - 1)}>
            <ArrowRight size={18} /> חזרה
          </button>
          {step < steps.length - 1 ? (
            <button ref={nextButtonRef} className="primary-button" type="button" onClick={() => setStep((value) => value + 1)}>
              המשך <ArrowLeft size={18} />
            </button>
          ) : (
            <button ref={nextButtonRef} className="primary-button" type="button" onClick={onComplete}>
              {hasStarted ? 'חזרה לשטח' : 'הבנתי — פתחו את המפה'} <ArrowLeft size={18} />
            </button>
          )}
        </footer>
      </section>
    </div>
  );
}
