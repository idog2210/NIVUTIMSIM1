import { ArrowRight, CheckCircle2, Compass, Crosshair, Download, Flag, Footprints, Hand, Image as ImageIcon, Map, MapPin, Mountain, PlayCircle, RotateCcw, Route, Ruler, Target, Timer, TriangleAlert, XCircle } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { DebriefData, MissionConfig, WorldPoint } from '../types';
import { renderMapBase, worldToView } from '../engine/mapRender';
import type { MapView } from '../engine/mapRender';
import { crossTrackSummary, segmentDeviations } from '../engine/deviation';
import { fatigueLabel } from '../engine/fatigue';
import { naismithSeconds } from '../engine/locomotion';
import { signedErrorPercent } from '../engine/pacing';
import { lateralFromAzimuthError } from '../engine/azimuthAnalysis';
import { buildRecommendations } from '../content/debriefRules';
import { EXECUTED_ROUTE, ROUTE } from '../content/glossary';
import { identificationTargets, reachRadius } from '../content/missions';
import { findLandmark } from '../content/terrainFeatures';
import { buildAttemptExport, downloadJson } from '../hooks/storage';
import { formatDegrees, formatMeters } from '../utils/format';
import { Count, Degrees, Duration, Meters, PreciseDegrees, Ratio } from './Measure';
import { ReplayPlayer } from './ReplayPlayer';

type DebriefProps = {
  data: DebriefData;
  mission: MissionConfig;
  profileName: string;
  onRetry: (keepPlan: boolean) => void;
  /** ניווט חדש באותו קושי — אותו פרופיל שטח, גזרה אחרת */
  onNewWorld: () => void;
  onMenu: () => void;
};

const attemptsLabel = (attempts: number) => (attempts === 1 ? 'ניסיון אחד' : `${attempts} ניסיונות`);

const PLANNED_COLOR = '#d2764e';
const EXECUTED_COLOR = '#17231a';
const DEVIATION_COLOR = '#a8302a';
const FIX_COLOR = '#1d3f5c';
const MAP_SIZE = 620;

/**
 * ⚠️ ספי מדריך זמניים — לא אומתו מול חומר הקורס (docs/COURSE_CONTENT_MATRIX.md).
 */
function orientationBand(error: number, passThreshold: number) {
  if (error <= passThreshold / 2) return { label: 'הצפנה מדויקת', tone: 'good' as const };
  if (error <= passThreshold) return { label: 'בטווח המותר', tone: 'good' as const };
  if (error <= passThreshold * 2) return { label: 'טעון תרגול', tone: 'warn' as const };
  return { label: 'המפה לא הוצפנה מול השטח', tone: 'bad' as const };
}

/**
 * ⚠️ ספי קוד הצבע לשגיאת אזימוט — ערכי מימוש, לא אומתו מול חומר הקורס.
 */
const GOOD_AZIMUTH_DEGREES = 3;
const FAIR_AZIMUTH_DEGREES = 8;

function azimuthBand(error: number | null) {
  if (error === null) return 'bad' as const;
  if (error <= GOOD_AZIMUTH_DEGREES) return 'good' as const;
  if (error <= FAIR_AZIMUTH_DEGREES) return 'warn' as const;
  return 'bad' as const;
}

const DEVIATION_LABEL: Record<NonNullable<DebriefData['deviation']>['classification'], string> = {
  corrected: 'סטייה מתוקנת',
  replanned: 'שינוי תכנון הגיוני',
  unnoticed: 'סטייה שלא זוהתה',
};

/** מגמת שגיאת האימות לאורך הניווט: השוואת המחצית הראשונה לשנייה */
function fixTrend(errors: number[]) {
  if (errors.length < 2) return null;
  const half = Math.floor(errors.length / 2);
  const early = errors.slice(0, half);
  const late = errors.slice(half);
  const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
  const delta = mean(late) - mean(early);
  if (Math.abs(delta) < 5) return 'ההערכות נשארו באותה רמת דיוק לאורך הניווט.';
  return delta < 0
    ? 'ההערכות השתפרו ככל שהתקדמתם — סימן שההתמצאות התהדקה.'
    : 'ההערכות התרחקו ככל שהתקדמתם — סימן שההתמצאות נשחקה בלי אימות ביניים.';
}

export function Debrief({ data, mission, profileName, onRetry, onNewWorld, onMenu }: DebriefProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const targets = identificationTargets(mission);
  const isStatic = mission.movement === 'static';
  const successRadius = reachRadius(mission);
  const [replayOpen, setReplayOpen] = useState(false);
  const [replayTime, setReplayTime] = useState(0);
  const passThreshold = mission.successCriteria.kind === 'orient-and-identify'
    ? mission.successCriteria.maxOrientationErrorDegrees
    : null;

  const deviations = useMemo(
    () => (isStatic ? [] : segmentDeviations(data.plannedRoute, data.executedPath)),
    [data.executedPath, data.plannedRoute, isStatic],
  );

  const crossTrack = useMemo(
    () => (isStatic ? null : crossTrackSummary(data.plannedRoute, data.executedPath, successRadius || 20)),
    [data.executedPath, data.plannedRoute, isStatic, successRadius],
  );

  const view: MapView = useMemo(() => ({ size: MAP_SIZE, zoom: 1, centre: { x: 0, z: 0 } }), []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    // אותה שכבת בסיס בדיוק שמפת התכנון משתמשת בה: אותה נוסחת גוון, אותם קווי גובה,
    // אותה רשת, אותו שביל ואותם עוגנים — כך שהחניך יכול לקשור בין שתי המפות.
    ctx.clearRect(0, 0, MAP_SIZE, MAP_SIZE);
    ctx.drawImage(renderMapBase(view, 'topographic'), 0, 0);

    const drawPath = (points: WorldPoint[], color: string, width: number, dash: number[] = []) => {
      if (points.length < 2) return;
      ctx.beginPath();
      points.forEach((point, index) => {
        const mapped = worldToView(point, view);
        if (index === 0) ctx.moveTo(mapped.x, mapped.y); else ctx.lineTo(mapped.x, mapped.y);
      });
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.setLineDash(dash);
      ctx.stroke();
      ctx.setLineDash([]);
    };

    /** חיצי כיוון לאורך הציר שבוצע — בלעדיהם כיוון ההליכה אינו חד־משמעי במפה */
    const drawDirectionArrows = (points: WorldPoint[], color: string) => {
      const spacing = Math.max(1, Math.floor(points.length / 7));
      for (let index = spacing; index < points.length; index += spacing) {
        const from = worldToView(points[index - 1], view);
        const to = worldToView(points[index], view);
        const angle = Math.atan2(to.y - from.y, to.x - from.x);
        ctx.save();
        ctx.translate(to.x, to.y);
        ctx.rotate(angle);
        ctx.beginPath();
        ctx.moveTo(6, 0);
        ctx.lineTo(-4, 4);
        ctx.lineTo(-4, -4);
        ctx.closePath();
        ctx.fillStyle = color;
        ctx.fill();
        ctx.restore();
      }
    };

    if (isStatic) {
      const stand = worldToView(mission.start, view);
      targets.forEach((target, index) => {
        const mapped = worldToView(target.position, view);
        const result = data.identifications?.find((item) => item.id === target.id);
        const identified = Boolean(result?.identified);
        ctx.beginPath();
        ctx.moveTo(stand.x, stand.y);
        ctx.lineTo(mapped.x, mapped.y);
        ctx.strokeStyle = identified ? 'rgba(63,107,58,.85)' : 'rgba(168,68,48,.75)';
        ctx.lineWidth = 3;
        ctx.setLineDash(identified ? [] : [9, 6]);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.arc(mapped.x, mapped.y, 12, 0, Math.PI * 2);
        ctx.fillStyle = identified ? '#3f6b3a' : '#f0e3c0';
        ctx.fill();
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#222c21';
        ctx.stroke();
        ctx.fillStyle = identified ? '#f3e5c1' : '#222c21';
        ctx.font = 'bold 13px Arial';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(index + 1), mapped.x, mapped.y + 0.5);
      });
      ctx.beginPath();
      ctx.arc(stand.x, stand.y, 9, 0, Math.PI * 2);
      ctx.fillStyle = '#17231a';
      ctx.fill();
      return;
    }

    drawPath(data.plannedRoute, PLANNED_COLOR, 5, [12, 7]);
    drawPath(data.executedPath, EXECUTED_COLOR, 5);
    drawDirectionArrows(data.executedPath, EXECUTED_COLOR);

    // מקטע הסטייה נצבע בנפרד: זו הנקודה שהתחקיר קיים בשבילה. הגבולות נגזרים
    // מהמרחק המצטבר שדווח באפיזודה, ולכן הם מתלכדים בדיוק עם המספרים בטקסט.
    if (data.deviation) {
      const episode = data.deviation;
      let travelled = 0;
      let startIndex = 0;
      let endIndex = data.executedPath.length - 1;
      for (let index = 1; index < data.executedPath.length; index += 1) {
        const previous = travelled;
        travelled += Math.hypot(
          data.executedPath[index].x - data.executedPath[index - 1].x,
          data.executedPath[index].z - data.executedPath[index - 1].z,
        );
        if (previous < episode.startDistance && travelled >= episode.startDistance) startIndex = index - 1;
        if (episode.recoveredDistance !== null && previous < episode.recoveredDistance && travelled >= episode.recoveredDistance) {
          endIndex = index;
          break;
        }
      }
      drawPath(data.executedPath.slice(startIndex, endIndex + 1), DEVIATION_COLOR, 7);
    }

    // כל אימות מיקום מצויר כזוג נקודות מחוברות: מה שהוצהר מול מה שהיה באמת.
    data.fixes.forEach((fix, index) => {
      const declared = worldToView(fix.declared, view);
      const actual = worldToView(fix.actual, view);
      ctx.beginPath();
      ctx.moveTo(declared.x, declared.y);
      ctx.lineTo(actual.x, actual.y);
      ctx.strokeStyle = FIX_COLOR;
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 3]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(declared.x, declared.y, 7, 0, Math.PI * 2);
      ctx.strokeStyle = FIX_COLOR;
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(actual.x, actual.y, 4, 0, Math.PI * 2);
      ctx.fillStyle = FIX_COLOR;
      ctx.fill();
      ctx.fillStyle = FIX_COLOR;
      ctx.font = 'bold 11px Arial';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(index + 1), declared.x, declared.y - 12);
    });

    mission.checkpoints.forEach((checkpoint, index) => {
      const mapped = worldToView(checkpoint.position, view);
      const passed = data.checkpointsPassed.includes(checkpoint.id);
      ctx.beginPath();
      ctx.arc(mapped.x, mapped.y, 9, 0, Math.PI * 2);
      ctx.fillStyle = passed ? '#3f6b3a' : '#f0e3c0';
      ctx.fill();
      ctx.strokeStyle = '#222c21';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = passed ? '#f3e5c1' : '#222c21';
      ctx.font = 'bold 11px Arial';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String.fromCharCode(1488 + index), mapped.x, mapped.y + 0.5);
    });

    const goal = worldToView(mission.goal, view);
    ctx.beginPath();
    ctx.arc(goal.x, goal.y, 11, 0, Math.PI * 2);
    ctx.strokeStyle = '#efe2bd';
    ctx.lineWidth = 4;
    ctx.stroke();
    const end = worldToView(data.executedPath[data.executedPath.length - 1] ?? mission.start, view);
    ctx.beginPath();
    ctx.arc(end.x, end.y, 7, 0, Math.PI * 2);
    ctx.fillStyle = EXECUTED_COLOR;
    ctx.fill();

    // סמן השחזור — מסונכרן עם המצלמה בתלת־ממד.
    if (replayOpen && data.executedPath.length) {
      const frame = data.executedPath.reduce((closest, sample) => (
        Math.abs(sample.t - replayTime) < Math.abs(closest.t - replayTime) ? sample : closest
      ), data.executedPath[0]);
      const cursor = worldToView(frame, view);
      ctx.beginPath();
      ctx.arc(cursor.x, cursor.y, 9, 0, Math.PI * 2);
      ctx.fillStyle = '#f2c14b';
      ctx.strokeStyle = '#241206';
      ctx.lineWidth = 3;
      ctx.fill();
      ctx.stroke();
    }
  }, [data, isStatic, mission, replayOpen, replayTime, targets, view]);

  const recommendations = useMemo(
    () => buildRecommendations({ data, mission, deviations }),
    [data, deviations, mission],
  );

  // הערכת הזמן לאותו מקטע שנעשה בפועל, כדי שהחניך ישווה קצב ולא רק מרחק.
  const naismithEstimate = useMemo(
    () => (isStatic ? null : naismithSeconds(data.executedPath)),
    [data.executedPath, isStatic],
  );

  const identifiedCount = data.identifications?.filter((item) => item.identified).length ?? 0;
  const band = data.orientationError !== null && passThreshold !== null
    ? orientationBand(data.orientationError, passThreshold)
    : null;

  const fixErrors = data.fixes.map((fix) => fix.errorMeters);
  const meanFixError = fixErrors.length ? fixErrors.reduce((sum, value) => sum + value, 0) / fixErrors.length : null;
  const trend = fixTrend(fixErrors);
  const worstDeviation = deviations.reduce((worst, segment) => Math.max(worst, segment.maxLateralMeters), 0);

  const exportAttempt = useCallback(() => {
    downloadJson(`attempt-${profileName}-${mission.code}.json`, buildAttemptExport({
      id: `${mission.id}-${data.finishedAt}`,
      profileId: '',
      profileName,
      missionId: mission.id,
      missionCode: mission.code,
      finishedAt: data.finishedAt,
      data,
    }));
  }, [data, mission.code, mission.id, profileName]);

  /**
   * שמירת התחקיר כתמונה.
   *
   * קנבס התחקיר רונדר ונזרק: אי אפשר היה לתלות תחקיר על קיר בכיתה ולא להגיש
   * אותו למדריך. הייצוא מרנדר את המפה בכפול רזולוציה יחד עם שורת סיכום, כך
   * שהתמונה קריאה גם בהדפסה.
   */
  const exportImage = useCallback(() => {
    const source = canvasRef.current;
    if (!source) return;
    const scale = 2;
    const header = 96;
    const sheet = document.createElement('canvas');
    sheet.width = MAP_SIZE * scale;
    sheet.height = MAP_SIZE * scale + header;
    const ctx = sheet.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#f3ecd8';
    ctx.fillRect(0, 0, sheet.width, sheet.height);
    ctx.drawImage(source, 0, header, sheet.width, MAP_SIZE * scale);
    ctx.fillStyle = '#1d271e';
    ctx.direction = 'rtl';
    ctx.textAlign = 'right';
    ctx.font = 'bold 34px Arial';
    ctx.fillText(`תחקיר ${mission.code} · ${mission.title} · ${profileName}`, sheet.width - 28, 44);
    ctx.font = '24px Arial';
    ctx.fillText(
      isStatic
        ? `זיהויים ${identifiedCount}/${targets.length} · שגיאת הצפנה ${data.orientationError === null ? '—' : formatDegrees(data.orientationError)}`
        : `מרחק מהיעד ${formatMeters(data.distanceToGoal)} מ׳ · נצעדו ${formatMeters(data.distanceWalked)} מ׳ · ${data.success ? 'הצלחה' : 'לא הושלם'}`,
      sheet.width - 28,
      80,
    );
    const anchor = document.createElement('a');
    anchor.href = sheet.toDataURL('image/png');
    anchor.download = `debrief-${profileName}-${mission.code}.png`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  }, [data, identifiedCount, isStatic, mission.code, mission.title, profileName, targets.length]);

  const heroText = isStatic
    ? (data.success
      ? `זיהיתם ${identifiedCount} מתוך ${targets.length} פרטים והמפה הוצפנה בטווח המותר.`
      : `זיהיתם ${identifiedCount} מתוך ${targets.length} פרטים. התחקיר מציג היכן ההצפנה או הזיהוי החמיצו.`)
    : (data.success
      ? `סיימתם במרחק ${formatMeters(data.distanceToGoal)} מטרים מהיעד ושמרתם על ציר עביר.`
      : `סיימתם במרחק ${formatMeters(data.distanceToGoal)} מטרים מהיעד. התחקיר מציג היכן אפשר לדייק.`);

  return (
    <main className="debrief-screen">
      <header className="debrief-topbar shell-width">
        <button className="quiet-button light-text" type="button" onClick={onMenu}><ArrowRight size={19} /> חזרה לאקדמיה</button>
        <div className="brand-lockup compact"><span className="brand-mark"><Compass size={22} /></span><strong>מצפן השטח</strong></div>
      </header>
      <section className="debrief-hero shell-width">
        <div className={`result-icon ${data.success ? 'success' : 'needs-practice'}`}>{data.success ? <CheckCircle2 size={32} /> : <TriangleAlert size={32} />}</div>
        <span className="section-kicker">תחקיר משימה {mission.code} · {mission.title} · {profileName}</span>
        <h1>{data.success ? (isStatic ? 'התרגיל הושלם' : 'היעד הושג') : (isStatic ? 'התרגיל טרם הושלם' : 'הניווט הסתיים מחוץ לטווח היעד')}</h1>
        <p>{heroText}</p>
        {mission.draft && <p className="draft-badge wide">משימת טיוטה — ההשלמה אינה נספרת בהתקדמות עד לאימות מול חומר הקורס.</p>}
      </section>
      <section className="debrief-grid shell-width">
        <div className="debrief-map-card">
          <div className="card-heading">
            <div>
              <span className="section-kicker">{isStatic ? 'נקודת עמידה ופרטי זיהוי' : 'תכנון מול ביצוע'}</span>
              <h2>{isStatic ? 'מפת הזיהויים' : `מפת ה${ROUTE}`}</h2>
            </div>
            <Map size={22} />
          </div>
          <canvas ref={canvasRef} width={MAP_SIZE} height={MAP_SIZE} aria-label={isStatic ? 'מפת נקודת העמידה ופרטי הזיהוי' : `השוואת ה${ROUTE} המתוכנן ו${EXECUTED_ROUTE}`} />
          <div className="map-legend">
            {isStatic
              ? <><span><i className="legend-line solid executed" /> זוהה</span><span><i className="legend-line dashed planned" /> לא זוהה</span></>
              : (
                <>
                  <span><i className="legend-line dashed planned" /> מתוכנן</span>
                  <span><i className="legend-line solid executed" /> בוצע (החיצים = כיוון ההליכה)</span>
                  {data.deviation && <span><i className="legend-line solid deviation" /> מקטע הסטייה</span>}
                  {data.fixes.length > 0 && <span><i className="legend-line dashed fix" /> הערכת מיקום מול המיקום האמיתי</span>}
                </>
              )}
          </div>
          {!isStatic && data.executedPath.length > 2 && (
            <button className="secondary-button full-width" type="button" onClick={() => setReplayOpen(true)}>
              <PlayCircle size={19} /> שחזור הניווט בתלת־ממד
            </button>
          )}
        </div>
        <div className="debrief-details">
          <div className="metric-grid">
            {isStatic ? (
              <>
                <article><Compass size={20} /><span>שגיאת הצפנה</span><strong>{data.orientationError === null ? '—' : <Degrees value={data.orientationError} />}</strong></article>
                <article><Crosshair size={20} /><span>זיהויים</span><strong><Ratio done={identifiedCount} total={targets.length} /></strong></article>
                <article><Timer size={20} /><span>משך התרגיל</span><strong><Duration seconds={data.elapsedSeconds} /></strong></article>
                <article><RotateCcw size={20} /><span>הצפנות</span><strong><Count value={data.orientationCommits} /></strong></article>
              </>
            ) : (
              <>
                <article><Route size={20} /><span>{ROUTE} מתוכנן (מפה)</span><strong><Meters value={data.plannedDistance} /></strong></article>
                <article><Mountain size={20} /><span>{ROUTE} מתוכנן (שטח)</span><strong><Meters value={data.plannedSurfaceDistance} /></strong></article>
                <article><Footprints size={20} /><span>{EXECUTED_ROUTE}</span><strong><Meters value={data.distanceWalked} /></strong></article>
                <article><Timer size={20} /><span>משך תנועה</span><strong><Duration seconds={data.movingSeconds} /></strong></article>
                <article><Timer size={20} /><span>משך תכנון</span><strong><Duration seconds={data.planningSeconds} /></strong></article>
                <article><Flag size={20} /><span>מרחק מהיעד</span><strong><Meters value={data.distanceToGoal} /></strong></article>
              </>
            )}
          </div>

          {!isStatic && (
            <section className="analysis-card">
              <div className="card-heading"><div><span className="section-kicker">מרחק מפה מול מרחק שטח</span><h2>כמה באמת הלכתם</h2></div><Mountain size={21} /></div>
              <div className="azimuth-comparison">
                <div><span>מרחק מפה</span><strong><Meters value={data.plannedDistance} /></strong></div>
                <div><span>מרחק בשטח</span><strong><Meters value={data.plannedSurfaceDistance} /></strong></div>
                <div><span>טיפוס</span><strong><Meters value={data.plannedAscent} /></strong></div>
                <div><span>ירידה</span><strong><Meters value={data.plannedDescent} /></strong></div>
              </div>
              <p className="tool-note">
                המדידה על הגיליון היא מישורית; הרגליים עוברות את המרחק המשופע. מונה הצעדים נספר על
                מרחק השטח, ולכן טיפוס «עולה» בצעדים גם כשהמרחק על המפה לא השתנה — בפועל צעדתם{' '}
                <Meters value={data.surfaceDistanceWalked} /> שטח מול <Meters value={data.distanceWalked} /> מפה.
              </p>
            </section>
          )}

          {!isStatic && data.deviation && (
            <section className="analysis-card">
              <div className="card-heading"><div><span className="section-kicker">איפה איבדתם את הציר</span><h2>ניתוח הסטייה</h2></div><TriangleAlert size={21} /></div>
              <p className="deviation-sentence">
                הסטייה החלה לאחר <Meters value={data.deviation.startDistance} />, כ־
                <bdi>{Math.floor(data.deviation.startSeconds / 60).toString().padStart(2, '0')}:{Math.round(data.deviation.startSeconds % 60).toString().padStart(2, '0')}</bdi>{' '}
                מתחילת הניווט. <strong>{DEVIATION_LABEL[data.deviation.classification]}</strong>
              </p>
              <div className="azimuth-comparison">
                <div><span>סטייה מרבית</span><strong><Meters value={data.deviation.maxLateralMeters} /></strong></div>
                <div><span>שינויי ציר</span><strong><Count value={data.routeChanges} /></strong></div>
                <div><span>עדכוני סיפור דרך</span><strong><Count value={data.storyChanges} /></strong></div>
                <div><span>חסימות מדרון</span><strong><Count value={data.impassableAttempts} /></strong></div>
              </div>
              {crossTrack && crossTrack.firstCrossDistance !== null && (
                <p className="tool-note">
                  הסטייה חצתה לראשונה את רדיוס ההצלחה ({successRadius} מ׳) אחרי{' '}
                  <Meters value={crossTrack.firstCrossDistance} /> הליכה. סטייה ממוצעת מהציר:{' '}
                  <Meters value={crossTrack.meanLateralMeters} />.
                </p>
              )}
              <p className="tool-note">
                ⚠️ ספי הסטייה (35 מ׳ לאורך 40 מ׳ רצופים) הם ברירת מחדל הנדסית שלא אומתה מול חומר הקורס.
              </p>
            </section>
          )}

          {!isStatic && data.events.length > 0 && (
            <section className="analysis-card">
              <div className="card-heading"><div><span className="section-kicker">ציר הזמן</span><h2>מה קרה ומתי</h2></div><Timer size={21} /></div>
              <ol className="event-timeline">
                {data.events.map((event, index) => (
                  <li key={`${event.kind}-${index}`} className={`event-${event.kind}`}>
                    <span className="event-time"><Duration seconds={Math.round(event.t)} /></span>
                    <span className="event-label">{event.label}</span>
                    <span className="event-distance"><Meters value={event.distance} /></span>
                  </li>
                ))}
              </ol>
            </section>
          )}

          {data.nizPlotErrorMeters !== null && (
            <section className="analysis-card">
              <div className="card-heading"><div><span className="section-kicker">שרטוט נ.צ.</span><h2>דיוק סימון היעד</h2></div><MapPin size={21} /></div>
              <div className="azimuth-comparison">
                <div><span>הנ.צ. שנמסר</span><strong><bdi>{data.goalNiz}</bdi></strong></div>
                <div><span>שגיאת שרטוט</span><strong><Meters value={data.nizPlotErrorMeters} /></strong></div>
              </div>
              <p className="tool-note">
                נ.צ. בן שש ספרות מזהה תא של 100×100 מ׳, ולכן שרטוט מדויק אמור ליפול בתוך התא —
                שגיאה של עד כ־70 מ׳ היא עדיין בתוך התא הנכון.
              </p>
            </section>
          )}

          <section className="analysis-card">
            <div className="card-heading"><div><span className="section-kicker">התאמת מפה לשטח</span><h2>הצפנה</h2></div><Compass size={21} /></div>
            <div className="azimuth-comparison">
              <div><span>שגיאת הצפנה</span><strong>{data.orientationError === null ? 'לא נמדדה' : <Degrees value={data.orientationError} />}</strong></div>
              <div><span>סף המשימה</span><strong>{passThreshold === null ? '—' : <Degrees value={passThreshold} />}</strong></div>
              <div><span>הערכה</span><strong className={band ? `band-${band.tone}` : undefined}>{band?.label ?? '—'}</strong></div>
            </div>
            <p className="tool-note">
              נמדד ברגע היציאה לשטח כזווית בין כיוון הגיליון לכיוון העמידה בפועל.
              {data.orientationCommits > 1 && ` הוצפן מחדש ${data.orientationCommits} פעמים; הערך שמוצג הוא של ההצפנה האחרונה.`}
            </p>
          </section>

          {data.identifications && (
            <section className="analysis-card">
              <div className="card-heading"><div><span className="section-kicker">קריאת שטח</span><h2>זיהוי פרטים</h2></div><Crosshair size={21} /></div>
              <ul className="identify-results">
                {data.identifications.map((item, index) => (
                  <li key={item.id} className={item.identified ? 'done' : 'missed'}>
                    <span className="identify-key">{index + 1}</span>
                    <span className="identify-text">
                      <b>{item.label}</b>
                      <small>
                        {item.identified
                          ? <>זוהה בסטייה של <Degrees value={item.errorDegrees ?? 0} /> · {attemptsLabel(item.attempts)}</>
                          : item.attempts === 0 ? 'לא נוסה' : `לא זוהה · ${attemptsLabel(item.attempts)}`}
                      </small>
                    </span>
                    {item.identified ? <CheckCircle2 size={19} /> : <XCircle size={19} />}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {!isStatic && (
            <section className="analysis-card">
              <div className="card-heading"><div><span className="section-kicker">התמצאות עצמית</span><h2>אימותי מיקום</h2></div><MapPin size={21} /></div>
              {data.fixes.length === 0 ? (
                <p className="tool-note">לא סימנתם אף הערכת מיקום. במצב «אני כאן» שבמפה אפשר להצהיר היכן אתם נמצאים, והדיוק נמדד כאן.</p>
              ) : (
                <>
                  <ul className="fix-results">
                    {data.fixes.map((fix, index) => (
                      <li key={`${fix.t}-${index}`}>
                        <span className="identify-key">{index + 1}</span>
                        <span className="identify-text">
                          <b>שגיאה <Meters value={fix.errorMeters} /></b>
                          <small>אחרי <Meters value={fix.atDistance} /> הליכה · <Duration seconds={fix.t} /> מתחילת המשימה</small>
                        </span>
                      </li>
                    ))}
                  </ul>
                  <div className="azimuth-comparison">
                    <div><span>מספר אימותים</span><strong><Count value={data.fixes.length} /></strong></div>
                    <div><span>שגיאה ממוצעת</span><strong>{meanFixError === null ? '—' : <Meters value={meanFixError} />}</strong></div>
                  </div>
                  {trend && <p className="tool-note">{trend}</p>}
                </>
              )}
              <p className="tool-note">
                פתחתם מפה <Count value={data.mapOpenCount} /> פעמים · <Duration seconds={data.mapOpenSeconds} /> דקות בסך הכול.
                זו מדידה תיאורית בלבד ואינה חלק מקריטריון ההצלחה.
              </p>
            </section>
          )}

          {!isStatic && deviations.length > 0 && (
            <section className="analysis-card">
              <div className="card-heading"><div><span className="section-kicker">שמירת כיוון</span><h2>סחיפה וסטייה רוחבית</h2></div><Route size={21} /></div>
              <div className="azimuth-comparison">
                <div><span>סחיפה שהשטח הזריק</span><strong><PreciseDegrees value={data.driftDegrees} /></strong></div>
                <div><span>סטייה רוחבית מרבית</span><strong><Meters value={worstDeviation} /></strong></div>
              </div>
              <ul className="segment-deviations">
                {deviations.map((segment) => (
                  <li key={segment.index}>
                    <span className="segment-badge">{segment.index}</span>
                    <span className="identify-text">
                      <b>סטייה רוחבית מרבית <Meters value={segment.maxLateralMeters} /></b>
                      <small>
                        מקטע של <Meters value={segment.plannedDistance} /> באזימוט <Degrees value={segment.plannedAzimuth} pad /> ·
                        בסוף המקטע <Meters value={segment.finalLateralMeters} />
                      </small>
                    </span>
                  </li>
                ))}
              </ul>
              <p className="tool-note">
                הסחיפה היא הזווית שהשטח הוסיף לציר ההליכה מבלי שנגעתם במקשי הסיבוב. היא אינה נעצרת
                מעצמה — רק אימות כיוון מול פרט שטח או מול המצפן מאפס אותה.
              </p>
            </section>
          )}

          {!isStatic && mission.checkpoints.length > 0 && (
            <section className="analysis-card">
              <div className="card-heading"><div><span className="section-kicker">נקודות אימות</span><h2>מה ראיתם בדרך</h2></div><Crosshair size={21} /></div>
              <ul className="identify-results">
                {mission.checkpoints.map((checkpoint, index) => {
                  const passed = data.checkpointsPassed.includes(checkpoint.id);
                  return (
                    <li key={checkpoint.id} className={passed ? 'done' : 'missed'}>
                      <span className="identify-key">{String.fromCharCode(1488 + index)}</span>
                      <span className="identify-text"><b>{checkpoint.label}</b><small>{passed ? 'עברתם לידה' : 'לא עברתם בטווח שלה'}</small></span>
                      {passed ? <CheckCircle2 size={19} /> : <XCircle size={19} />}
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          {!isStatic && naismithEstimate !== null && (
            <section className="analysis-card">
              <div className="card-heading"><div><span className="section-kicker">קצב תנועה</span><h2>זמן מול הערכה</h2></div><Timer size={21} /></div>
              <div className="azimuth-comparison">
                <div><span>זמן תנועה בפועל</span><strong><Duration seconds={data.movingSeconds} /></strong></div>
                <div><span>הערכת Naismith</span><strong><Duration seconds={naismithEstimate} /></strong></div>
              </div>
              <p className="tool-note">
                כלל Naismith: שעה לכל 5 ק״מ מישוריים, ועוד שעה לכל 600 מ׳ טיפוס מצטבר — מחושב על
                ה{ROUTE} שבוצע בפועל. זמן התכנון נמדד בנפרד ואינו נכלל כאן.
              </p>
            </section>
          )}

          {!isStatic && (
            <section className="analysis-card">
              <div className="card-heading"><div><span className="section-kicker">בדיקת כיוון</span><h2>אזימוט לכל מקטע</h2></div><Compass size={21} /></div>
              {data.segmentAzimuths.length === 0 ? (
                <p className="tool-note">לא סומן ציר במפה, ולכן אין מקטעים לבדוק.</p>
              ) : (
                <ul className="segment-azimuths">
                  {data.segmentAzimuths.map((segment) => {
                    const segmentBand = azimuthBand(segment.azimuthError);
                    const lateral = segment.azimuthError === null
                      ? null
                      : lateralFromAzimuthError(segment.azimuthError, segment.plannedDistance);
                    return (
                      <li key={segment.index}>
                        <span className="segment-badge">{segment.index}</span>
                        <span className="identify-text">
                          <b className={`band-${segmentBand}`}>
                            {segment.enteredAzimuth === null
                              ? 'לא הוזן אזימוט למקטע זה'
                              : <>הוזן <Degrees value={segment.enteredAzimuth} pad />, לעומת <Degrees value={segment.magneticAzimuth} pad /> למקטע; הפרש של <Degrees value={segment.azimuthError ?? 0} /></>}
                          </b>
                          <small>
                            מקטע של <Meters value={segment.plannedDistance} /> · אזימוט רשת <Degrees value={segment.gridAzimuth} pad /> ·
                            הפרש צפונים {data.declinationDegrees > 0 ? '+' : ''}<Degrees value={data.declinationDegrees} /> ·
                            אזימוט מגנטי לביצוע <Degrees value={segment.magneticAzimuth} pad />
                            {/* כלל 1־ל־60: הטעות מדווחת תמיד במטרים, ולא רק במעלות */}
                            {lateral !== null && (
                              <> · טעות של {formatDegrees(segment.azimuthError ?? 0)} על מקטע של {formatMeters(segment.plannedDistance)} מ׳ ≈ {formatMeters(lateral)} מ׳ סטייה
                                {successRadius > 0 && lateral > successRadius ? ' — מעבר לרדיוס ההצלחה' : ''}</>
                            )}
                            {segment.walkedGridAzimuth !== null && (
                              <> · בפועל נצעד אזימוט רשת <Degrees value={segment.walkedGridAzimuth} pad /></>
                            )}
                          </small>
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
              <div className="azimuth-comparison">
                <div><span>אזימוט אווירי להשוואה</span><strong><Degrees value={data.straightLineGridAzimuth} pad /></strong></div>
                <div><span>שגיאה ממוצעת</span><strong>{data.meanAzimuthError === null ? 'לא הוזן' : <Degrees value={data.meanAzimuthError} />}</strong></div>
              </div>
              <p className="tool-note">
                האזימוט האווירי מהזינוק אל היעד אינו האזימוט של אף מקטע — הוא מוצג להשוואה בלבד.
                {' '}⚠️ תחומי קוד הצבע ({formatDegrees(GOOD_AZIMUTH_DEGREES)} / {formatDegrees(FAIR_AZIMUTH_DEGREES)}) הם ספים
                פנימיים שלא אומתו מול חומר הקורס. האזהרה על סטייה רוחבית נגזרת מרדיוס ההצלחה של המשימה
                ({successRadius} מ׳) ולא מסף מעלות נפרד.
              </p>
              {mission.successCriteria.kind === 'reach-point' && mission.successCriteria.azimuthGraded && (
                <p className="tool-note">
                  במשימה זו האזימוט הוא תנאי הצלחה: רף הדיוק הוא {formatDegrees(mission.successCriteria.azimuthToleranceDegrees)},
                  והוא נבדק על ממוצע המקטעים שבהם הוזן אזימוט.
                </p>
              )}
            </section>
          )}

          {/*
            אומדן המרחק לכל מקטע. מונה הצעדים ומד המרחק כבויים במשימות שבהן
            האומדן הוא התרגיל, ולכן זו הפעם הראשונה שהחניך רואה את המספר האמיתי.
          */}
          {!isStatic && data.legMarks.length > 0 && (
            <section className="analysis-card">
              <div className="card-heading"><div><span className="section-kicker">אומדן מרחק</span><h2>מה העריכו מול מה שנצעד</h2></div><Ruler size={21} /></div>
              <table className="debrief-table">
                <thead>
                  <tr><th>מקטע</th><th>מרחק מתוכנן</th><th>אומדן החניך</th><th>מרחק אמיתי</th><th>שגיאה</th></tr>
                </thead>
                <tbody>
                  {data.legMarks.map((mark) => {
                    const error = mark.estimatedMeters === null ? null : signedErrorPercent(mark.estimatedMeters, mark.actualMeters);
                    return (
                      <tr key={mark.index}>
                        <td>{mark.index}</td>
                        <td>{mark.plannedMeters === null ? '—' : <Meters value={mark.plannedMeters} />}</td>
                        <td>{mark.estimatedMeters === null ? 'לא הוזן' : <Meters value={mark.estimatedMeters} />}</td>
                        <td><Meters value={mark.actualMeters} /></td>
                        <td className={error === null ? undefined : Math.abs(error) <= 10 ? 'band-good' : Math.abs(error) <= 20 ? 'band-warn' : 'band-bad'}>
                          {error === null ? '—' : `${error > 0 ? '+' : ''}${error.toFixed(0)}%`}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <p className="tool-note">
                שגיאת האומדן הממוצעת:{' '}
                {data.meanPacingErrorPercent === null ? 'לא הוזן אומדן' : `${data.meanPacingErrorPercent.toFixed(1)}%`}.
                {' '}⚠️ הסף שמעליו האומדן נחשב כשל טרם אומת מול חומר הקורס.
              </p>
            </section>
          )}

          {/* מדידות אזימוט וחיתוך — התשובה שהחניך נתן בעצמו לשאלה «איפה אני» */}
          {!isStatic && (data.sights.length > 0 || data.resections.length > 0) && (
            <section className="analysis-card">
              <div className="card-heading"><div><span className="section-kicker">קביעת מיקום</span><h2>חיתוך אחורי</h2></div><Target size={21} /></div>
              <ul className="identify-results">
                {data.sights.map((sight, index) => {
                  const enteredGrid = sight.magneticAzimuth + data.declinationDegrees;
                  const error = Math.abs(((enteredGrid - sight.trueGridAzimuth + 540) % 360) - 180);
                  return (
                    <li key={`${sight.landmarkId}-${sight.t}-${index}`} className={error <= 2 ? 'done' : 'missed'}>
                      <span className="identify-key">{index + 1}</span>
                      <span className="identify-text">
                        <b>{sight.landmarkLabel} · <Degrees value={sight.magneticAzimuth} pad /> מגנטי</b>
                        <small>
                          אזימוט רשת אמיתי <Degrees value={sight.trueGridAzimuth} pad /> · הפרש <Degrees value={error} /> ·
                          טווח <Meters value={sight.rangeMeters} /> · <Duration seconds={sight.t} />
                        </small>
                      </span>
                    </li>
                  );
                })}
              </ul>
              {data.resections.map((fix, index) => (
                <div className="azimuth-comparison" key={`${fix.t}-${index}`}>
                  <div><span>שגיאת קביעת מיקום</span><strong><Meters value={fix.errorMeters} /></strong></div>
                  <div><span>היקף משולש השגיאה</span><strong>{fix.landmarkIds.length > 2 ? <Meters value={fix.trianglePerimeterMeters} /> : 'שני קווים'}</strong></div>
                  <div><span>הפרדה זוויתית מזערית</span><strong><Degrees value={fix.minSeparationDegrees} /></strong></div>
                  <div><span>עוגנים</span><strong><Count value={fix.landmarkIds.length} /></strong></div>
                </div>
              ))}
              <p className="tool-note">
                חיתוך יציב דורש הפרדה זוויתית של 60°–120° בין העוגנים. מתחת ל־20° שגיאה של מעלה
                אחת מזיזה את נקודת המפגש בעשרות מטרים. ⚠️ הספים לא אומתו מול חומר הקורס.
              </p>
            </section>
          )}

          {/* נוהל איבוד ההתמצאות — כאן נמצא המדד שמדריך באמת מסתכל עליו */}
          {data.orientationStops.length > 0 && (
            <section className="analysis-card">
              <div className="card-heading"><div><span className="section-kicker">התאוששות</span><h2>איבוד התמצאות</h2></div><Hand size={21} /></div>
              {data.orientationStops.map((stop, index) => {
                const azimuthError = Math.abs(((stop.backAzimuth - stop.correctBackAzimuth + 540) % 360) - 180);
                return (
                  <div key={`${stop.t}-${index}`}>
                    <div className="azimuth-comparison">
                      <div><span>זמן מהסטייה ועד ההכרזה</span><strong>{stop.secondsFromDeviation === null ? 'לא הייתה סטייה מעל הסף' : <Duration seconds={stop.secondsFromDeviation} />}</strong></div>
                      <div><span>אזימוט חוזר שהוזן</span><strong><Degrees value={stop.backAzimuth} pad /></strong></div>
                      <div><span>האזימוט הנכון</span><strong><Degrees value={stop.correctBackAzimuth} pad /></strong></div>
                      <div><span>הפרש</span><strong className={azimuthError <= 5 ? 'band-good' : azimuthError <= 15 ? 'band-warn' : 'band-bad'}><Degrees value={azimuthError} /></strong></div>
                    </div>
                    <p className="tool-note">
                      הצהרתם על <strong>{stop.lastKnownLabel}</strong> כנקודה האחרונה שזוהתה בוודאות, והערכתם{' '}
                      <Meters value={stop.estimatedMetersSince} /> מאז. בפועל הייתם{' '}
                      <Meters value={stop.actualMetersSince} /> ממנה.
                    </p>
                  </div>
                );
              })}
              <p className="tool-note">
                מספר ההכרזות: <Count value={data.orientationStops.length} />.
                {' '}⚠️ הגדרת «איבוד התמצאות», שלבי הנוהל והמונח «אזימוט חוזר» לא אומתו מול חומר הקורס.
              </p>
            </section>
          )}

          {/* אישורי מעבר בעוגנים שהוצהרו בסיפור הדרך — תיאור בלבד, בלי ציון */}
          {!isStatic && Object.keys(data.plannedAnchors).length > 0 && (
            <section className="analysis-card">
              <div className="card-heading"><div><span className="section-kicker">סיפור הדרך</span><h2>עוגן צפוי מול אישור בשטח</h2></div><Crosshair size={21} /></div>
              <ul className="identify-results">
                {Object.entries(data.plannedAnchors).map(([segment, anchorId]) => {
                  const index = Number(segment);
                  const confirmation = data.anchorConfirmations.find((item) => item.segmentIndex === index);
                  const landmark = findLandmark(anchorId);
                  return (
                    <li key={segment} className={confirmation ? 'done' : 'missed'}>
                      <span className="identify-key">{index + 1}</span>
                      <span className="identify-text">
                        <b>{landmark?.label ?? anchorId}</b>
                        <small>
                          {confirmation
                            ? <>אישרתם אותו במרחק <Meters value={confirmation.distanceMeters} /> ממנו, אחרי <Duration seconds={confirmation.t} /></>
                            : `מקטע ${index + 1} תוכנן מולו ולא אושר כלל`}
                        </small>
                      </span>
                      {confirmation ? <CheckCircle2 size={19} /> : <XCircle size={19} />}
                    </li>
                  );
                })}
              </ul>
              <p className="tool-note">
                הטקסט החופשי של סיפור הדרך אינו מנותח ואינו מקבל ציון; מה שנבדק כאן הוא{' '}
                <strong>הצהרה מבנית</strong> — עוגן שהוכרז מראש מול אישור מעבר בשטח.
              </p>
            </section>
          )}

          {/* מצב פיזי: הטיפוס שנצבר והעייפות בסיום */}
          {!isStatic && mission.load.loadKg > 0 && (
            <section className="analysis-card">
              <div className="card-heading"><div><span className="section-kicker">מצב פיזי</span><h2>עומס, טיפוס ועייפות</h2></div><Mountain size={21} /></div>
              <div className="azimuth-comparison">
                <div><span>עומס על הגב</span><strong><Count value={mission.load.loadKg} /> ק״ג</strong></div>
                <div><span>טיפוס מצטבר</span><strong><Meters value={data.climbMeters} /></strong></div>
                <div><span>מצב בסיום</span><strong>{fatigueLabel(data.finalFatigue)}</strong></div>
              </div>
              <p className="tool-note">
                העייפות מאטה את ההליכה, מקצרת את הצעד ומגבירה את הסחיפה. ⚠️ מקדמי המודל הם ערכי
                מימוש שלא אומתו מול חומר הקורס ולא מול מקור פיזיולוגי מצוטט.
              </p>
            </section>
          )}

          <section className="analysis-card recommendations">
            <div className="card-heading"><div><span className="section-kicker">לקראת הניסיון הבא</span><h2>המלצות לפעם הבאה</h2></div></div>
            <ol>{recommendations.map((item) => <li key={item}>{item}</li>)}</ol>
          </section>
          {data.story && <section className="story-review"><span className="section-kicker">סיפור הדרך המקורי</span><p>{data.story}</p></section>}
          <div className="debrief-actions">
            <button className="primary-button" type="button" onClick={() => onRetry(true)}><RotateCcw size={19} /> ניסיון חוזר עם אותו תכנון</button>
            <button className="secondary-button" type="button" onClick={() => onRetry(false)}>תכנון חדש</button>
            {/* ניסיון חוזר משחזר את אותה גזרה בדיוק; כאן מוגרלת גזרה חדשה מאותו
                פרופיל, כדי שהחניך יתאמן בניווט ולא בשינון מפה אחת. */}
            <button className="secondary-button" type="button" onClick={onNewWorld}>ניווט חדש באותו קושי</button>
            <button className="secondary-button" type="button" onClick={exportAttempt}><Download size={19} /> ייצוא תחקיר</button>
            <button className="secondary-button" type="button" onClick={exportImage}><ImageIcon size={19} /> שמירת התחקיר כתמונה</button>
            <button className="secondary-button" type="button" onClick={onMenu}>חזרה לתפריט</button>
          </div>
        </div>
      </section>
      {replayOpen && (
        <ReplayPlayer mission={mission} data={data} onTimeChange={setReplayTime} onClose={() => setReplayOpen(false)} />
      )}
    </main>
  );
}
