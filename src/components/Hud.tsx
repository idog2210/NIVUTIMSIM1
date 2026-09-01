import {
  BookOpenText, Check, CircleHelp, Compass, Crosshair, Flag, Hand, Library, Map, MilestoneIcon,
  MousePointer2, Pause, PersonStanding, Target, X,
} from 'lucide-react';
import type { IdentificationResult, IdentificationTarget, LegMark, MissionConfig, Telemetry } from '../types';
import { reachRadius } from '../content/missions';
import { ROUTE, SAVE_ROUTE_AND_EXIT_LABEL } from '../content/glossary';
import { SLOPE_BLOCKED_MESSAGE } from '../content/debriefRules';
import { nizToString } from '../engine/coordinates';
import { FATIGUE_BANDS, fatigueLabel } from '../engine/fatigue';
import type { PlanCondition } from '../engine/planGate';
import { formatLocalHour } from '../engine/sun';
import { AzimuthStrip } from './AzimuthStrip';
import { Count, Duration, Meters, Ratio } from './Measure';

export type HudFeedback = { tone: 'ok' | 'error' | 'info'; text: string };

type HudProps = {
  mission: MissionConfig;
  telemetry: Telemetry;
  started: boolean;
  /** השלב שנגזר ממצב אמיתי — לא ממספר הכלים שנפתחו */
  phaseIndex: number;
  targets: IdentificationTarget[];
  identifications: IdentificationResult[];
  activeTargetId: string | null;
  feedback: HudFeedback | null;
  canLeavePlanning: boolean;
  /** הנ.צ. שנמסר בתדריך, אם היעד נמסר כנ.צ. */
  goalNiz: string | null;
  /** תנאי שער אישור התכנון, לפי הסדר שבו הם מוצגים ברשימת הבדיקה */
  planConditions: PlanCondition[];
  /** המקטע שהחניך נמצא בו כרגע, מ־0 */
  currentSegment: number;
  legMarks: LegMark[];
  sightCount: number;
  onSelectTarget: (targetId: string) => void;
  onOpenMap: () => void;
  onOpenCompass: () => void;
  onOpenStory: () => void;
  onShowHelp: () => void;
  onOpenLibrary: () => void;
  onTakeSight: () => void;
  onMarkLeg: () => void;
  onConfirmAnchor: () => void;
  onDeclareLost: () => void;
  onExitToField: () => void;
  onPause: () => void;
  onFinish: () => void;
};

export function Hud({
  mission,
  telemetry,
  started,
  phaseIndex,
  targets,
  identifications,
  activeTargetId,
  feedback,
  canLeavePlanning,
  goalNiz,
  planConditions,
  currentSegment,
  legMarks,
  sightCount,
  onSelectTarget,
  onOpenMap,
  onOpenCompass,
  onOpenStory,
  onShowHelp,
  onOpenLibrary,
  onTakeSight,
  onMarkLeg,
  onConfirmAnchor,
  onDeclareLost,
  onExitToField,
  onPause,
  onFinish,
}: HudProps) {
  const isStatic = mission.movement === 'static';
  const identifiedCount = identifications.filter((item) => item.identified).length;
  const successRadius = reachRadius(mission);
  const phase = Math.min(phaseIndex, mission.phases.length - 1);
  // באנר האימות נדלק כשהיעד בטווח כפול מרדיוס ההצלחה — אותו סף שמזין את המנוע.
  const nearGoal = telemetry.distanceToGoal !== null && successRadius > 0 && telemetry.distanceToGoal <= successRadius * 2;
  const showsPace = mission.showsPaceReadout;
  const carriesLoad = mission.load.loadKg > 0;
  // מדד העייפות מוצג כרצועה איכותית ולא כאחוזים: מספר היה מחליף תחושה במונה.
  const fatigueIndex = FATIGUE_BANDS.findIndex((band) => telemetry.fatigue < band.upTo);

  return (
    <section className="hud" aria-label="ממשק ניווט">
      {/* מסך הסימולציה קיבל כותרת יחידה: בלעדיה קורא מסך לא מקבל שום מבנה למסך
          הראשי של המוצר. */}
      <h1 className="sr-only">{mission.code} · {mission.title}</h1>
      <header className="mission-strip">
        <div>
          <span className="live-dot" /> שלב <Count value={phase + 1} /> מתוך <Count value={mission.phases.length} /> · {mission.phases[phase]}
        </div>
        <strong>{mission.code} · {mission.title}</strong>
        {successRadius > 0 && <span className="mission-strip-goal">טווח הצלחה <Meters value={successRadius} /></span>}
        {mission.draft && <span className="draft-badge">טיוטה · לא אומת מול חומר הקורס</span>}
      </header>
      <div className="telemetry-cluster">
        {isStatic ? (
          <>
            <div className="telemetry-pill"><span>זוהו</span><strong><Ratio done={identifiedCount} total={targets.length} /></strong></div>
            <div className="telemetry-pill"><span>זמן</span><strong><Duration seconds={telemetry.elapsedSeconds} /></strong></div>
          </>
        ) : (
          <>
            {/*
              שני המדים יחד או אף אחד: מונה הצעדים הוא מד המרחק כפול בקבוע, ולכן
              הסתרת אחד מהם בלבד אינה מסתירה דבר. כשהם כבויים הם נעדרים מה־DOM
              ולא מוסתרים ב־CSS.
            */}
            {showsPace && (
              <>
                <div className="telemetry-pill"><span>צעדים</span><strong><Count value={telemetry.steps} /></strong></div>
                <div className="telemetry-pill"><span>מרחק שנצבר</span><strong><Meters value={telemetry.distanceWalked} /></strong></div>
              </>
            )}
            <div className="telemetry-pill"><span>זמן</span><strong><Duration seconds={telemetry.elapsedSeconds} /></strong></div>
            {/* השעה בגזרה — בלעדיה אי אפשר ללמד ניווט לפי שמש ולא להסביר את הצללים */}
            <div className="telemetry-pill"><span>שעה</span><strong><bdi>{formatLocalHour(telemetry.localHour)}</bdi></strong></div>
          </>
        )}
        {/* נ.צ. של המיקום הנוכחי — הקריאה שהחניך מתרגל בשטח, מתעדכנת עם הטלמטריה */}
        {mission.positionAid !== 'none' && (
          <div className="telemetry-pill niz-pill">
            <span>נ.צ. נוכחי</span>
            <strong><bdi>{nizToString(telemetry.position)}</bdi></strong>
          </div>
        )}
        {carriesLoad && !isStatic && (
          <div className="telemetry-pill fatigue-pill">
            <span>מצב</span>
            <strong>{fatigueLabel(telemetry.fatigue)}</strong>
            <span className="fatigue-meter" aria-hidden="true">
              {FATIGUE_BANDS.map((band, index) => (
                <i key={band.label} className={index <= fatigueIndex ? 'on' : ''} />
              ))}
            </span>
          </div>
        )}
      </div>

      {/* רצועת האזימוט מוצגת בשטח בלבד: בשלב התכנון אין עדיין כיוון הליכה. */}
      {started && !isStatic && <AzimuthStrip heading={telemetry.heading} />}

      {targets.length > 0 && started && (
        <section className="identify-panel" aria-label="פרטי שטח לזיהוי">
          <header><Crosshair size={16} /> בחרו פרט, כוונו אליו את הרטיקל ולחצו <kbd>F</kbd></header>
          <ol>
            {targets.map((target, index) => {
              const result = identifications.find((item) => item.id === target.id);
              const done = Boolean(result?.identified);
              const active = target.id === activeTargetId;
              return (
                <li key={target.id}>
                  <button
                    type="button"
                    className={`identify-row${done ? ' done' : ''}${active ? ' active' : ''}`}
                    onClick={() => onSelectTarget(target.id)}
                    aria-pressed={active}
                    aria-label={`${target.label}${done ? ' — זוהה' : ''}`}
                  >
                    <span className="identify-key" aria-hidden="true">{done ? <Check size={14} /> : index + 1}</span>
                    <span className="identify-text">
                      <b>{target.label}</b>
                      <small>{target.mapHint}</small>
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </section>
      )}

      {/* מצב המקטע בשטח: איזה מקטע פעיל, כמה נסגרו, וכמה מדידות אזימוט נלקחו */}
      {started && !isStatic && (
        <section className="field-status" aria-label="מצב המקטע">
          <span>מקטע <Count value={currentSegment + 1} /></span>
          <span>נסגרו <Count value={legMarks.length} /></span>
          <span>מדידות אזימוט <Count value={sightCount} /></span>
        </section>
      )}

      {feedback && <div className={`hud-feedback ${feedback.tone}`} role="status">{feedback.text}</div>}
      {nearGoal && <div className="goal-banner" role="status">אתם בקרבת נקודת היעד — אמתו וסיימו</div>}
      {telemetry.slopeBlocked && <div className="slope-message" role="status">{SLOPE_BLOCKED_MESSAGE}</div>}
      {!started && (
        <div className="planning-message" role="status">
          {isStatic
            ? 'הצפינו את המפה ידנית, ואז סגרו אותה כדי לצאת לשטח'
            : goalNiz
              ? <>היעד נמסר כנ.צ. <bdi>{goalNiz}</bdi> — שרטטו אותו במפה, תכננו {ROUTE} ולחצו "{SAVE_ROUTE_AND_EXIT_LABEL}"</>
              : <>תכננו {ROUTE} במפה ולחצו "{SAVE_ROUTE_AND_EXIT_LABEL}"</>}
        </div>
      )}
      {/*
        רשימת הבדיקה של המדריך. אין כאן «נסו שוב» כללי: ליד כל תנאי שלא מולא
        מופיע X עם מספר המקטע החסר, ובלי כל ה־V אין יציאה לשטח.
      */}
      {!started && planConditions.length > 0 && (
        <section className="plan-checklist" aria-label="רשימת בדיקה לפני יציאה לשטח">
          <header>אישור תכנון</header>
          <ul>
            {planConditions.map((condition) => (
              <li key={condition.id} className={condition.met ? 'met' : 'missing'}>
                <span className="plan-mark" aria-hidden="true">{condition.met ? <Check size={15} /> : <X size={15} />}</span>
                <span className="identify-text">
                  <b>{condition.label}</b>
                  <small>{condition.detail}</small>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {!started && (
        <div className="planning-actions">
          <button className="primary-button" type="button" onClick={onExitToField} disabled={!canLeavePlanning}>
            {SAVE_ROUTE_AND_EXIT_LABEL}
          </button>
        </div>
      )}
      {started && telemetry.mouseLookActive && (
        <>
          <div className="aim-reticle" aria-hidden="true"><span /><span /></div>
          <div className="mouse-lock-status" role="status"><span className="live-dot" /> מבט עכבר פעיל · Esc לשחרור</div>
        </>
      )}
      {started && !telemetry.mouseLookActive && (
        <div className="mouse-look-prompt" role="status"><MousePointer2 size={21} /> לחצו פעם אחת בתוך השטח כדי להסתכל סביב בעזרת העכבר</div>
      )}
      <div className="controls-hint" aria-hidden="true">
        {isStatic ? (
          <>
            <span><MousePointer2 size={16} /> עכבר למבט</span>
            <span className="keyboard-hint"><kbd>↑</kbd><kbd>↓</kbd><kbd>←</kbd><kbd>→</kbd> מבט בחצים</span>
            <span className="keyboard-hint"><kbd>1</kbd>–<kbd>{targets.length}</kbd> בחירת פרט</span>
            <span className="keyboard-hint"><kbd>F</kbd> זיהוי</span>
          </>
        ) : (
          <>
            <span className="keyboard-hint"><kbd>W</kbd><kbd>S</kbd> צעידה קדימה ואחורה</span>
            <span className="keyboard-hint"><kbd>A</kbd><kbd>D</kbd> או <kbd>←</kbd><kbd>→</kbd> תזוזה הצידה</span>
            <span><PersonStanding size={16} /> Shift לקצב מהיר</span>
            <span className="keyboard-hint"><kbd>T</kbd> אזימוט לעוגן · <kbd>B</kbd> אישור עוגן · <kbd>G</kbd> סיום מקטע · <kbd>L</kbd> עצירת התמצאות</span>
            <span className="keyboard-hint"><kbd>Esc</kbd> תפריט השהיה</span>
          </>
        )}
      </div>
      {/* פעולות השדה — קיימות רק בשטח, ולכן אינן מופיעות בשלב התכנון */}
      {started && !isStatic && (
        <nav className="field-actions" aria-label="פעולות שטח">
          <button type="button" onClick={onTakeSight}><Target size={18} /><span>אזימוט לעוגן</span><kbd>T</kbd></button>
          <button type="button" onClick={onConfirmAnchor}><Check size={18} /><span>אישור מעבר</span><kbd>B</kbd></button>
          <button type="button" onClick={onMarkLeg}><MilestoneIcon size={18} /><span>סיום מקטע</span><kbd>G</kbd></button>
          <button className="lost-button" type="button" onClick={onDeclareLost}><Hand size={18} /><span>עצירת התמצאות</span><kbd>L</kbd></button>
        </nav>
      )}
      <nav className="tool-dock" aria-label="כלי משימה">
        <button type="button" onClick={onOpenMap}><Map size={20} /><span>מפה</span><kbd>M</kbd></button>
        <button type="button" onClick={onOpenCompass}><Compass size={20} /><span>מצפן</span><kbd>C</kbd></button>
        <button type="button" onClick={onOpenStory}><BookOpenText size={20} /><span>סיפור דרך</span><kbd>N</kbd></button>
        <button type="button" onClick={onOpenLibrary}><Library size={20} /><span>ידע</span><kbd>K</kbd></button>
        <button type="button" onClick={onShowHelp}><CircleHelp size={20} /><span>עזרה</span><kbd>H</kbd></button>
        <button type="button" onClick={onPause}><Pause size={20} /><span>השהיה</span><kbd>Esc</kbd></button>
        <span className="dock-divider" />
        <button className="finish-button" type="button" onClick={onFinish}>
          <Flag size={19} /><span>{isStatic ? 'סיום התרגיל' : 'סיום ניווט'}</span>
        </button>
      </nav>
    </section>
  );
}
