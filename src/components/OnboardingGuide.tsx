import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Compass,
  Footprints,
  Map,
  MousePointer2,
  Route,
  ShieldCheck,
} from 'lucide-react';
import type { MissionConfig, Telemetry } from '../types';
import { ROUTE, ROUTE_POINT } from '../content/glossary';
import { smallestAngleDifference } from '../engine/coordinates';

/**
 * `briefing` — שכבה חוסמת לפני היציאה: מה המשימה ומה הכלים.
 * `coaching` — שכבה **לא חוסמת** מעל השטח החי, שמתקדמת רק לפי ביצוע נמדד.
 */
export type GuideMode = 'briefing' | 'coaching';

type OnboardingGuideProps = {
  mission: MissionConfig;
  mode: GuideMode;
  hasStarted: boolean;
  telemetry: Telemetry;
  /** מספר הנקודות בציר — שלב «מפה» מתקדם כשנוספה הראשונה */
  routePoints: number;
  onComplete: () => void;
};

const stepIcons = [Map, Footprints, ShieldCheck];

/**
 * ארבעת הכלים, כמקור אמת אחד. כותרת השלב נגזרת מאורך המערך ולא מוקלדת: קודם לכן
 * הכותרת הכריזה על "שלושה כלים" ומיד מתחתיה הוצגו ארבעה.
 */
const GUIDE_TOOLS = [
  { shortcut: 'M', icon: Map, label: 'מפה', detail: 'תכנון והצפנה' },
  { shortcut: 'C', icon: Compass, label: 'מצפן', detail: 'נפתח גם יחד עם המפה' },
  { shortcut: 'N', icon: Route, label: 'סיפור דרך', detail: 'כרטיס הניווט' },
  { shortcut: 'K', icon: ShieldCheck, label: 'ידע', detail: 'מילון מונחים חי' },
];

const COUNT_WORDS: Record<number, string> = {
  1: 'כלי אחד', 2: 'שני כלים', 3: 'שלושה כלים', 4: 'ארבעה כלים', 5: 'חמישה כלים', 6: 'שישה כלים',
};

function toolCountLabel(count: number) {
  return COUNT_WORDS[count] ?? `${count} כלים`;
}

/** המרחק שיש לצעוד בשלב התנועה, במטרים */
export const GUIDE_WALK_METERS = 20;

/**
 * סף הדיוק בשלב האזימוט, במעלות.
 * ⚠️ ערך מימוש שלא אומת מול חומר הקורס — ראו docs/COURSE_CONTENT_MATRIX.md.
 */
export const GUIDE_AZIMUTH_TOLERANCE_DEGREES = 5;

/** האזימוט שהחניך מתבקש להתייצב עליו בשלב האזימוט */
export const GUIDE_TARGET_AZIMUTH = 90;

type GuideStep = {
  id: string;
  kicker: string;
  title: string;
  body: string;
  icon: typeof Map;
  /** שלב מגודר־פעולה: הכפתור נעול עד שהביצוע נמדד */
  gated: boolean;
  done: boolean;
  requirement: string;
  content: React.ReactNode;
};

/**
 * התדריך נגזר מ־objective של המשימה, כך שמשימה סטטית אינה מבטיחה לחניך
 * תכנון ציר והליכה אל יעד שאינם קיימים בה.
 */
function objectiveStep(mission: MissionConfig): GuideStep {
  return {
    id: 'objective',
    kicker: 'תדריך משימה',
    title: mission.objective.skill,
    body: mission.objective.summary,
    icon: Route,
    gated: false,
    done: true,
    requirement: '',
    content: (
      <div className="guide-objective">
        {mission.objective.steps.map((step, index) => {
          const Icon = stepIcons[index] ?? ShieldCheck;
          return (
            <Fragment key={step}>
              {index > 0 && <ArrowLeft size={18} aria-hidden="true" />}
              <div><Icon size={23} /><span><b>{index + 1}.</b><small>{step}</small></span></div>
            </Fragment>
          );
        })}
      </div>
    ),
  };
}

const toolsStep: GuideStep = {
  id: 'tools',
  kicker: 'מוכנים לשטח',
  title: `${toolCountLabel(GUIDE_TOOLS.length)} — תמיד בהישג יד`,
  body: 'בשלב התכנון המפה תופסת את המסך והעולם קפוא. בשטח הכלים נפתחים כלוחות מוצמדים, השטח נשאר גלוי מאחוריהם, וההליכה נעצרת כל עוד כלי פתוח. המצפן מציג את ציר ההליכה, לא את הכיוון שאליו אתם מביטים.',
  icon: Compass,
  gated: false,
  done: true,
  requirement: '',
  content: (
    <div className="guide-tools">
      {GUIDE_TOOLS.map((tool) => {
        const ToolIcon = tool.icon;
        return (
          <div key={tool.shortcut}>
            <kbd>{tool.shortcut}</kbd>
            <ToolIcon size={22} />
            <span><b>{tool.label}</b><small>{tool.detail}</small></span>
          </div>
        );
      })}
    </div>
  ),
};

/**
 * ההדרכה כתרגול מודרך.
 *
 * שלושת מסכי הטקסט הקודמים נפרשו לפני שהחניך שיחק ולו שנייה אחת, חסמו את כל
 * המסך והשביתו את המנוע — «tutorial dump» קלאסי, שבקהל שאינו גיימרי הוא הפער
 * שקובע אם המשתמש ישלוט בכלי בכלל. כאן הטקסט מצטמצם לתדריך ולכלים, וכל השאר
 * הפך לשלבים **מגודרי־פעולה** מעל השטח החי: הם מתקדמים רק כשהמנוע מדווח שהפעולה
 * בוצעה, השכבה אינה חוסמת קלט, והעולם ממשיך לרוץ מאחוריה.
 */
export function OnboardingGuide({ mission, mode, hasStarted, telemetry, routePoints, onComplete }: OnboardingGuideProps) {
  const [step, setStep] = useState(0);
  const nextButtonRef = useRef<HTMLButtonElement>(null);
  const headingError = smallestAngleDifference(telemetry.heading, GUIDE_TARGET_AZIMUTH);

  const steps = useMemo<GuideStep[]>(() => {
    if (mode === 'briefing') return [objectiveStep(mission), toolsStep];
    return [
      {
        id: 'move',
        kicker: 'תרגול · תנועה',
        title: `לחצו W והתקדמו ${GUIDE_WALK_METERS} מטר`,
        body: 'הגוף הולך על האזימוט. W ו־S מזיזים אותו קדימה ואחורה; A ו־D מזיזים אותו הצידה בלי לשנות את הכיוון — בדיוק כמו הליכה אמיתית עם מבט קבוע.',
        icon: Footprints,
        gated: true,
        done: telemetry.distanceWalked >= GUIDE_WALK_METERS,
        requirement: `${Math.min(GUIDE_WALK_METERS, Math.floor(telemetry.distanceWalked))} מתוך ${GUIDE_WALK_METERS} מ׳`,
        content: (
          <div className="guide-controls">
            <div className="guide-control-row">
              <div className="key-cluster" dir="ltr"><kbd>W</kbd><span><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd></span></div>
              <span><b>צעידה ותזוזה לצדדים</b><small>W/S קדימה ואחורה · A/D הצידה</small></span>
            </div>
          </div>
        ),
      },
      {
        id: 'look',
        kicker: 'תרגול · מבט',
        title: 'לחצו פעם אחת בתוך השטח והסתכלו סביב',
        body: 'לחיצה נועלת את העכבר. מכאן העכבר מסובב את ציר ההליכה עצמו — בדיוק כמו בשטח האמיתי, שם הסתובבות להביט לכיוון גם מפנה את הגוף לשם. Esc משחרר.',
        icon: MousePointer2,
        gated: true,
        done: telemetry.mouseLookActive,
        requirement: telemetry.mouseLookActive ? 'מבט עכבר פעיל' : 'העכבר עדיין לא ננעל',
        content: (
          <div className="guide-controls">
            <div className="guide-control-row compact"><MousePointer2 size={27} /><span><b>העכבר מוביל</b><small>המצפן תמיד מראה את כיוון המבט — כי זה גם כיוון ההליכה</small></span></div>
          </div>
        ),
      },
      {
        id: 'azimuth',
        kicker: 'תרגול · אזימוט',
        title: `הסתובבו עד שציר ההליכה יהיה ${GUIDE_TARGET_AZIMUTH}°`,
        body: 'רצועת האזימוט שבראש המסך היא הקריאה של הגוף. סובבו עם העכבר עד שהמספר יתייצב.',
        icon: Compass,
        gated: true,
        done: headingError <= GUIDE_AZIMUTH_TOLERANCE_DEGREES,
        requirement: `כרגע ${Math.round(telemetry.heading)}° · סטייה ${Math.round(headingError)}°`,
        content: (
          <p className="field-note">
            ⚠️ סף הדיוק של {GUIDE_AZIMUTH_TOLERANCE_DEGREES}° וסדר ארבעת השלבים הם ערכי מימוש שלא אומתו מול חומר הקורס.
          </p>
        ),
      },
      {
        id: 'map',
        kicker: 'תרגול · מפה',
        title: `סמנו ${ROUTE_POINT} אחת ב${ROUTE}`,
        body: 'פתחו את המפה ב־M ולחצו על הגיליון. כל לחיצה מוסיפה נקודה בסוף הציר.',
        icon: Map,
        gated: true,
        done: routePoints > 1,
        requirement: routePoints > 1 ? `${routePoints - 1} מקטעים מסומנים` : 'עדיין לא סומנה נקודה',
        content: (
          <p className="field-note">
            אפשר לפתוח את המפה, לסמן, ולחזור לכאן בלי לסגור את השכבה.
          </p>
        ),
      },
    ];
  }, [headingError, mission, mode, routePoints, telemetry.distanceWalked, telemetry.heading, telemetry.mouseLookActive]);

  const current = steps[Math.min(step, steps.length - 1)];
  const Icon = current.icon;
  const closingLabel = mode === 'coaching'
    ? 'סיום ההדרכה'
    : hasStarted
      ? 'חזרה לשטח'
      : mission.movement === 'static' ? 'פתיחת המפה ותחילת ההצפנה' : `פתיחת המפה ותחילת תכנון ה${ROUTE}`;

  useEffect(() => nextButtonRef.current?.focus(), [step]);

  const isLast = step === steps.length - 1;
  const blocked = current.gated && !current.done;
  const coaching = mode === 'coaching';

  return (
    // שלב מגודר אינו חוסם: אין scrim אטום, אין backdrop-filter ואין pointer-events —
    // אחרת המנוע קפוא והחניך לא יכול לבצע את מה שמבקשים ממנו.
    <div className={coaching ? 'guide-layer coaching' : 'guide-layer'} role="presentation">
      <section
        className={coaching ? 'guide-card coaching' : 'guide-card'}
        role="dialog"
        aria-modal={coaching ? undefined : true}
        aria-labelledby="guide-title"
      >
        <div className="guide-progress" aria-label={`שלב ${step + 1} מתוך ${steps.length}`}>
          {steps.map((item, index) => <span className={index <= step ? 'active' : ''} key={item.id} />)}
        </div>
        {/* כל כפתורי ההדרכה בצורת שם פעולה אחידה — לא ציווי יחיד ולא גוף ראשון */}
        <button className="guide-skip" type="button" onClick={onComplete}>דילוג על ההדרכה</button>
        <div className="guide-heading-icon" aria-hidden="true"><Icon size={29} /></div>
        <span className="panel-kicker">{current.kicker} · {step + 1}/{steps.length}</span>
        <h2 id="guide-title">{current.title}</h2>
        <p>{current.body}</p>
        {current.content}
        {current.gated && (
          <div className={current.done ? 'guide-requirement done' : 'guide-requirement'} role="status">
            {current.done ? <Check size={17} /> : <span className="live-dot" />}
            <span>{current.requirement}</span>
          </div>
        )}
        <footer className="guide-footer">
          <button className="secondary-button guide-back" type="button" disabled={step === 0} onClick={() => setStep((value) => value - 1)}>
            <ArrowRight size={18} /> חזרה
          </button>
          {!isLast ? (
            <button ref={nextButtonRef} className="primary-button" type="button" disabled={blocked} onClick={() => setStep((value) => value + 1)}>
              הבא <ArrowLeft size={18} />
            </button>
          ) : (
            // הכפתור מתאר את מה שהוא עצמו עושה. קודם לכן הוא הורה «פתחו את המפה»
            // בעוד completeGuide פותח אותה בקוד — הוראה לפעולה שכבר בוצעה עבור החניך.
            <button ref={nextButtonRef} className="primary-button" type="button" disabled={blocked} onClick={onComplete}>
              {closingLabel} <ArrowLeft size={18} />
            </button>
          )}
        </footer>
      </section>
    </div>
  );
}
