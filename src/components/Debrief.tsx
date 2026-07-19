import { ArrowRight, CheckCircle2, Compass, Flag, Footprints, Map, RotateCcw, Route, Timer, TriangleAlert } from 'lucide-react';
import { useEffect, useMemo, useRef } from 'react';
import type { DebriefData, MissionConfig } from '../types';
import { mapToWorld, worldToMap } from '../engine/coordinates';
import { terrainHeight } from '../engine/terrain';

type DebriefProps = {
  data: DebriefData;
  mission: MissionConfig;
  onRetry: () => void;
  onMenu: () => void;
};

const formatDuration = (seconds: number) => {
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`;
};

export function Debrief({ data, mission, onRetry, onMenu }: DebriefProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const size = canvas.width;
    const cell = 4;
    for (let y = 0; y < size; y += cell) {
      for (let x = 0; x < size; x += cell) {
        const world = mapToWorld(x, y, size, size);
        const height = terrainHeight(world.x, world.z);
        const tone = Math.max(0, Math.min(1, (height + 35) / 130));
        ctx.fillStyle = `rgb(${Math.round(192 - tone * 50)},${Math.round(184 - tone * 43)},${Math.round(148 - tone * 31)})`;
        ctx.fillRect(x, y, cell, cell);
      }
    }
    const drawPath = (points: typeof data.executedPath, color: string, width: number, dash: number[] = []) => {
      if (points.length < 2) return;
      ctx.beginPath();
      points.forEach((point, index) => {
        const mapped = worldToMap(point, size, size);
        if (index === 0) ctx.moveTo(mapped.x, mapped.y); else ctx.lineTo(mapped.x, mapped.y);
      });
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.setLineDash(dash);
      ctx.stroke();
      ctx.setLineDash([]);
    };
    drawPath(data.plannedRoute, '#d2764e', 5, [12, 7]);
    drawPath(data.executedPath, '#17231a', 5);

    const goal = worldToMap(mission.goal, size, size);
    ctx.beginPath();
    ctx.arc(goal.x, goal.y, 11, 0, Math.PI * 2);
    ctx.strokeStyle = '#efe2bd';
    ctx.lineWidth = 4;
    ctx.stroke();
    const end = worldToMap(data.executedPath[data.executedPath.length - 1] ?? mission.start, size, size);
    ctx.beginPath();
    ctx.arc(end.x, end.y, 7, 0, Math.PI * 2);
    ctx.fillStyle = '#17231a';
    ctx.fill();
  }, [data, mission]);

  const recommendations = useMemo(() => {
    const items: string[] = [];
    if (data.plannedRoute.length < 2) items.push('בפעם הבאה סמנו ציר מלא במפה לפני היציאה לשטח.');
    if (data.azimuthError !== null && data.azimuthError >= 5) items.push(`טעות של ${Math.round(data.azimuthError)}° משמעותית לאורך המקטע; בדקו שוב את הצפון המגנטי לפני היציאה.`);
    if (data.distanceWalked > data.plannedDistance * 1.45 && data.plannedDistance > 0) items.push('המסלול שבוצע ארוך משמעותית מהתכנון. היעזרו בעוגנים חזותיים כדי לזהות סטייה מוקדם יותר.');
    if (!data.story.trim()) items.push('סיפור דרך קצר היה יכול לעזור לזהות את השלוחה, הערוץ והמגדל לאורך הציר.');
    if (data.distanceToGoal > mission.successRadius) items.push('סיימתם מחוץ לטווח היעד. חזרו לנקודה האחרונה שזוהתה בוודאות ובצעו הערכת כיוון מחדש.');
    if (items.length === 0) items.push('התכנון והביצוע היו עקביים. בתרגול הבא נסו לצמצם עצירות בלי לוותר על נקודות האימות.');
    return items;
  }, [data, mission.successRadius]);

  return (
    <main className="debrief-screen">
      <header className="debrief-topbar shell-width">
        <button className="quiet-button light-text" type="button" onClick={onMenu}><ArrowRight size={19} /> חזרה לאקדמיה</button>
        <div className="brand-lockup compact"><span className="brand-mark"><Compass size={22} /></span><strong>מצפן השטח</strong></div>
      </header>
      <section className="debrief-hero shell-width">
        <div className={`result-icon ${data.success ? 'success' : 'needs-practice'}`}>{data.success ? <CheckCircle2 size={32} /> : <TriangleAlert size={32} />}</div>
        <span className="section-kicker">תחקיר משימה 01</span>
        <h1>{data.success ? 'היעד הושג' : 'הניווט הסתיים מחוץ לטווח היעד'}</h1>
        <p>{data.success ? `סיימתם במרחק ${Math.round(data.distanceToGoal)} מטרים מהיעד ושמרתם על ציר עביר.` : `סיימתם במרחק ${Math.round(data.distanceToGoal)} מטרים מהיעד. התחקיר מציג היכן אפשר לדייק.`}</p>
      </section>
      <section className="debrief-grid shell-width">
        <div className="debrief-map-card">
          <div className="card-heading"><div><span className="section-kicker">תכנון מול ביצוע</span><h2>מפת המסלולים</h2></div><Map size={22} /></div>
          <canvas ref={canvasRef} width="620" height="620" aria-label="השוואת המסלול המתוכנן והמסלול שבוצע" />
          <div className="map-legend"><span><i className="planned" /> מתוכנן</span><span><i className="executed" /> בוצע</span></div>
        </div>
        <div className="debrief-details">
          <div className="metric-grid">
            <article><Route size={20} /><span>מסלול מתוכנן</span><strong>{Math.round(data.plannedDistance)} מ׳</strong></article>
            <article><Footprints size={20} /><span>מסלול שבוצע</span><strong>{Math.round(data.distanceWalked)} מ׳</strong></article>
            <article><Timer size={20} /><span>משך הניווט</span><strong>{formatDuration(data.elapsedSeconds)}</strong></article>
            <article><Flag size={20} /><span>מרחק מהיעד</span><strong>{Math.round(data.distanceToGoal)} מ׳</strong></article>
          </div>
          <section className="analysis-card">
            <div className="card-heading"><div><span className="section-kicker">בדיקת כיוון</span><h2>אזימוט</h2></div><Compass size={21} /></div>
            <div className="azimuth-comparison">
              <div><span>הוזן</span><strong>{data.plannedAzimuth === null ? 'לא הוזן' : `${Math.round(data.plannedAzimuth)}°`}</strong></div>
              <div><span>נכון למקטע</span><strong>{Math.round(data.idealAzimuth)}°</strong></div>
              <div><span>גודל הטעות</span><strong>{data.azimuthError === null ? '—' : `${Math.round(data.azimuthError)}°`}</strong></div>
            </div>
          </section>
          <section className="analysis-card recommendations">
            <div className="card-heading"><div><span className="section-kicker">מבוסס כללים</span><h2>המלצות לפעם הבאה</h2></div></div>
            <ol>{recommendations.map((item) => <li key={item}>{item}</li>)}</ol>
          </section>
          {data.story && <section className="story-review"><span className="section-kicker">סיפור הדרך המקורי</span><p>{data.story}</p></section>}
          <div className="debrief-actions">
            <button className="primary-button" type="button" onClick={onRetry}><RotateCcw size={19} /> ניסיון נוסף</button>
            <button className="secondary-button" type="button" onClick={onMenu}>חזרה לתפריט</button>
          </div>
        </div>
      </section>
    </main>
  );
}
