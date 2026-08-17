import { ArrowRight, Compass, Footprints, Ruler } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import type { ProgressState, Telemetry } from '../types';
import {
  CALIBRATION_LEG_METERS,
  CALIBRATION_RECOMMENDED_RUNS,
  DRILL_SUBTITLES,
  DRILL_TITLES,
  ESTIMATION_TIME_LIMIT_SECONDS,
  calibrationMission,
  estimationMission,
  estimationTargets,
  type DrillId,
} from '../content/drills';
import { biasLabel, estimationBiasPercent, signedErrorPercent } from '../engine/pacing';
import { calibratedStepsPer100m, estimateStepsFromHeight, MAX_CALIBRATION_RUNS } from '../hooks/useProgress';
import { STEP_UNIT_LABEL } from '../engine/locomotion';
import { TerrainViewport } from './TerrainViewport';
import { Count, Meters } from './Measure';

type DrillScreenProps = {
  drill: DrillId;
  progress: ProgressState;
  onProgressChange: (update: Partial<ProgressState>) => void;
  onBack: () => void;
};

/**
 * מסך הדריל.
 *
 * שני דרילים חולקים אותו מסך משום שהם חולקים את אותו עיקרון: מיומנות אחת,
 * חזרות קצרות, ומדד מספרי שנשמר בפרופיל. שניהם נכנסים ישירות מהתפריט הראשי —
 * בלי לפתוח משימה, בלי תכנון ובלי תחקיר.
 */
export function DrillScreen({ drill, progress, onProgressChange, onBack }: DrillScreenProps) {
  const mission = useMemo(() => (drill === 'pace-calibration' ? calibrationMission() : estimationMission()), [drill]);
  const [telemetry, setTelemetry] = useState<Telemetry | null>(null);
  const [countedSteps, setCountedSteps] = useState('');
  const [estimates, setEstimates] = useState<Record<string, string>>({});
  const [estimationDone, setEstimationDone] = useState(false);
  const startDistanceRef = useRef(0);

  const targets = useMemo(() => estimationTargets(), []);
  const runs = progress.calibrationRuns;
  const calibrated = calibratedStepsPer100m(runs);
  const formulaEstimate = estimateStepsFromHeight(progress.heightCm, progress.stepUnit);

  /** המרחק שנצעד מאז תחילת החזרה הנוכחית */
  const walkedThisRun = Math.max(0, (telemetry?.distanceWalked ?? 0) - startDistanceRef.current);
  const legComplete = walkedThisRun >= CALIBRATION_LEG_METERS;

  const saveRun = () => {
    const value = Number(countedSteps);
    if (!Number.isFinite(value) || value <= 0) return;
    const next = [...runs, Math.round(value)].slice(-MAX_CALIBRATION_RUNS);
    const average = calibratedStepsPer100m(next);
    onProgressChange({
      calibrationRuns: next,
      // הכיול המדוד מחליף את הערכת הנוסחה — זו כל הנקודה של הדריל.
      stepsPer100m: average ?? progress.stepsPer100m,
    });
    setCountedSteps('');
    startDistanceRef.current = telemetry?.distanceWalked ?? 0;
  };

  const finishEstimation = () => {
    const samples = targets
      .map((target) => ({ estimated: Number(estimates[target.id]), actual: target.rangeMeters }))
      .filter((sample) => Number.isFinite(sample.estimated) && sample.estimated > 0);
    if (!samples.length) return;
    onProgressChange({ estimationBiasPercent: estimationBiasPercent(samples) });
    setEstimationDone(true);
  };

  return (
    <main className="drill-screen">
      <div className="drill-world">
        <TerrainViewport
          mission={mission}
          mode="play"
          settings={progress}
          onTelemetry={setTelemetry}
        />
      </div>
      <header className="drill-topbar shell-width">
        <button className="quiet-button light-text" type="button" onClick={onBack}><ArrowRight size={19} /> חזרה לאקדמיה</button>
        <div className="brand-lockup compact"><span className="brand-mark"><Compass size={22} /></span><strong>{DRILL_TITLES[drill]}</strong></div>
      </header>

      <section className="drill-panel">
        <span className="panel-kicker">דריל · מיומנות אחת</span>
        <h1>{DRILL_TITLES[drill]}</h1>
        <p>{DRILL_SUBTITLES[drill]}</p>

        {drill === 'pace-calibration' ? (
          <>
            <div className="drill-progress" role="status">
              <Footprints size={19} />
              <span>
                {legComplete
                  ? 'הגעתם לשער הירוק — הקלידו כמה צעדים ספרתם'
                  : `לכו לאורך המסדרון עד השער הירוק. אין כאן מד מרחק ואין מונה צעדים — הספירה היא שלכם.`}
              </span>
              {/* פס ההתקדמות נבנה מהמרחק שנצעד, אך **אינו** מציג אותו במספרים:
                  מספר על המסך היה מבטל את הספירה. */}
              <span className="drill-bar" aria-hidden="true">
                <i style={{ width: `${Math.min(100, (walkedThisRun / CALIBRATION_LEG_METERS) * 100)}%` }} />
              </span>
            </div>
            <label className="field-label" htmlFor="counted-steps">מספר הצעדים שספרתם ({STEP_UNIT_LABEL[progress.stepUnit]})</label>
            <div className="drill-entry">
              <input
                id="counted-steps"
                inputMode="numeric"
                value={countedSteps}
                disabled={!legComplete}
                onChange={(event) => setCountedSteps(event.target.value.replace(/[^0-9]/g, '').slice(0, 3))}
              />
              <button className="primary-button" type="button" disabled={!legComplete || countedSteps === ''} onClick={saveRun}>
                שמירת החזרה
              </button>
            </div>
            <div className="drill-results">
              <div><span>חזרות</span><strong><Count value={runs.length} /> מתוך {CALIBRATION_RECOMMENDED_RUNS} מומלצות</strong></div>
              <div><span>ממוצע מדוד</span><strong>{calibrated === null ? '—' : <Count value={calibrated} />}</strong></div>
              <div><span>הערכת הנוסחה</span><strong><Count value={formulaEstimate} /></strong></div>
              <div>
                <span>ההפרש</span>
                <strong>{calibrated === null ? '—' : `${calibrated - formulaEstimate > 0 ? '+' : ''}${calibrated - formulaEstimate}`}</strong>
              </div>
            </div>
            {calibrated !== null && (
              <p className="field-note">
                הנוסחה העריכה {formulaEstimate}, מדדתם {calibrated}. הערך המדוד נשמר בפרופיל והוא זה
                שמזין את מונה הצעדים ואת כרטיס הניווט מכאן והלאה.
              </p>
            )}
            <p className="field-note">
              ⚠️ אורך המקטע ({CALIBRATION_LEG_METERS} מ׳), מספר החזרות ויחידת הספירה לא אומתו מול חומר
              הקורס — ראו docs/COURSE_CONTENT_MATRIX.md.
            </p>
          </>
        ) : (
          <>
            <div className="drill-progress" role="status">
              <Ruler size={19} />
              <span>
                חמישה פרטים מסומנים סביבכם. הסתכלו עליהם והזינו אומדן במטרים לכל אחד —
                בלי מד מרחק, בלי מפה, ובתוך {ESTIMATION_TIME_LIMIT_SECONDS} שניות.
              </span>
            </div>
            <ul className="drill-targets">
              {targets.map((target) => {
                const value = estimates[target.id] ?? '';
                const numeric = Number(value);
                const error = estimationDone && Number.isFinite(numeric) && numeric > 0
                  ? signedErrorPercent(numeric, target.rangeMeters)
                  : null;
                return (
                  <li key={target.id}>
                    <span className="identify-text">
                      <b>{target.label}</b>
                      <small>{target.kind === 'landmark' ? 'עוגן מסומן במפה' : 'עץ בולט'}</small>
                    </span>
                    <span className="degree-input">
                      <input
                        inputMode="numeric"
                        value={value}
                        disabled={estimationDone}
                        aria-label={`אומדן המרחק אל ${target.label}`}
                        onChange={(event) => setEstimates((current) => ({ ...current, [target.id]: event.target.value.replace(/[^0-9]/g, '').slice(0, 4) }))}
                      />
                      <b>מ׳</b>
                    </span>
                    {estimationDone && (
                      <span className="drill-answer">
                        בפועל <Meters value={target.rangeMeters} />
                        {error !== null && <b className={Math.abs(error) <= 20 ? 'band-good' : Math.abs(error) <= 40 ? 'band-warn' : 'band-bad'}>
                          {error > 0 ? '+' : ''}{error.toFixed(0)}%
                        </b>}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
            {!estimationDone ? (
              <button className="primary-button full-width" type="button" onClick={finishEstimation}>סיום והצגת המרחקים</button>
            ) : (
              <div className="drill-results">
                <div><span>ההטיה שלכם</span><strong>{biasLabel(progress.estimationBiasPercent)}</strong></div>
                <div>
                  <span>משמעות</span>
                  <strong>
                    {progress.estimationBiasPercent === null
                      ? '—'
                      : progress.estimationBiasPercent > 0
                        ? 'אתם רואים דברים רחוקים יותר משהם'
                        : 'אתם רואים דברים קרובים יותר משהם'}
                  </strong>
                </div>
              </div>
            )}
            <p className="field-note">
              ⚠️ סף השגיאה שמעליו האומדן נחשב כשל, ומספר החזרות הנדרש למעבר, לא אומתו מול חומר הקורס.
            </p>
          </>
        )}
      </section>
    </main>
  );
}
