import { ArrowRight, Compass, Upload } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { DebriefData } from '../types';
import { renderMapBase, worldToView } from '../engine/mapRender';
import type { MapView } from '../engine/mapRender';
import { buildAttemptExport, downloadJson, parseAttemptExport, readAttempts } from '../hooks/storage';
import { formatDuration, formatMeters } from '../utils/format';
import { Degrees, Meters } from './Measure';

const MAP_SIZE = 620;

/** גוונים מובחנים לנתיבי הכיתה. שמונה גוונים חוזרים במחזור. */
const TRACK_COLORS = ['#8f2f12', '#1d3f5c', '#3f6b3a', '#7a2f8a', '#a5761b', '#2b6b6b', '#7d1f3a', '#42562a'];

type ClassRow = {
  key: string;
  profileName: string;
  missionCode: string;
  finishedAt: number;
  data: DebriefData;
};

/**
 * מסך המדריך.
 *
 * המוצר מיועד לאקדמיית ניווט, אבל עד כה לא הייתה בו שום נוכחות של מדריך: מסלול
 * של חניך חי ב־state של המסך ונמחק בסגירת התחקיר, ולא הייתה שום דרך להבחין שכל
 * הכיתה טועה באותה נקודה. כאן כל הנתיבים מצוירים על אותה מפה, מאותו מודול ציור
 * שממנו מצוירת מפת התכנון.
 */
export function InstructorView({ onBack }: { onBack: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [rows, setRows] = useState<ClassRow[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [loadMs, setLoadMs] = useState<number | null>(null);

  useEffect(() => {
    // הניסיונות שנשמרו במכונה הזו נטענים אוטומטית; קבצים חיצוניים נגררים פנימה.
    setRows(readAttempts().map((attempt) => ({
      key: attempt.id,
      profileName: attempt.profileName,
      missionCode: attempt.missionCode,
      finishedAt: attempt.finishedAt,
      data: attempt.data,
    })));
  }, []);

  const view: MapView = useMemo(() => ({ size: MAP_SIZE, zoom: 1, centre: { x: 0, z: 0 } }), []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, MAP_SIZE, MAP_SIZE);
    ctx.drawImage(renderMapBase(view, 'topographic'), 0, 0);
    rows.forEach((row, index) => {
      const points = row.data.executedPath;
      if (points.length < 2) return;
      ctx.beginPath();
      points.forEach((point, pointIndex) => {
        const mapped = worldToView(point, view);
        if (pointIndex === 0) ctx.moveTo(mapped.x, mapped.y); else ctx.lineTo(mapped.x, mapped.y);
      });
      ctx.strokeStyle = TRACK_COLORS[index % TRACK_COLORS.length];
      ctx.lineWidth = 2.5;
      ctx.globalAlpha = 0.85;
      ctx.stroke();
      ctx.globalAlpha = 1;
    });
  }, [rows, view]);

  const ingest = useCallback(async (files: File[]) => {
    const started = performance.now();
    const parsed: ClassRow[] = [];
    let rejected = 0;
    await Promise.all(files.map(async (file) => {
      try {
        const record = parseAttemptExport(JSON.parse(await file.text()));
        if (!record) { rejected += 1; return; }
        parsed.push({
          key: `${file.name}-${record.finishedAt}`,
          profileName: record.profileName,
          missionCode: record.missionCode,
          finishedAt: record.finishedAt,
          data: record.data,
        });
      } catch {
        rejected += 1;
      }
    }));
    setRows((current) => {
      const seen = new Set(current.map((row) => row.key));
      return [...current, ...parsed.filter((row) => !seen.has(row.key))];
    });
    setLoadMs(Math.round(performance.now() - started));
    setMessage(rejected ? `${parsed.length} קבצים נטענו · ${rejected} נדחו (פורמט לא מזוהה)` : `${parsed.length} קבצים נטענו`);
  }, []);

  const summary = useMemo(() => rows.map((row) => {
    const azimuthError = row.data.meanAzimuthError;
    const distanceRatio = row.data.plannedDistance > 0
      ? (row.data.distanceWalked / row.data.plannedDistance - 1) * 100
      : null;
    return { row, azimuthError, distanceRatio };
  }), [rows]);

  return (
    <main className="instructor-screen">
      <header className="debrief-topbar shell-width">
        <button className="quiet-button light-text" type="button" onClick={onBack}><ArrowRight size={19} /> חזרה לאקדמיה</button>
        <div className="brand-lockup compact"><span className="brand-mark"><Compass size={22} /></span><strong>מצב מדריך</strong></div>
      </header>

      <section className="shell-width instructor-body">
        <div
          className="instructor-drop"
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            event.preventDefault();
            void ingest(Array.from(event.dataTransfer.files));
          }}
        >
          <Upload size={22} />
          <div>
            <strong>גררו לכאן קובצי תחקיר</strong>
            <p>כל קובץ הוא ניסיון אחד שיוצא ממסך התחקיר. הנתיבים מצטיירים על אותה מפה.</p>
          </div>
          <button className="secondary-button" type="button" onClick={() => fileRef.current?.click()}>בחירת קבצים</button>
          <input
            ref={fileRef} className="sr-only" type="file" accept="application/json" multiple
            onChange={(event) => { void ingest(Array.from(event.target.files ?? [])); event.target.value = ''; }}
          />
        </div>
        {message && <p className="field-note" role="status">{message}{loadMs !== null && ` · ${loadMs} מ״ש`}</p>}

        <div className="instructor-grid">
          <div className="debrief-map-card">
            <div className="card-heading">
              <div><span className="section-kicker">נתיבי הכיתה</span><h2>כל הניסיונות על מפה אחת</h2></div>
            </div>
            <canvas ref={canvasRef} width={MAP_SIZE} height={MAP_SIZE} aria-label="מפת נתיבי הכיתה" />
          </div>

          <div className="analysis-card">
            <div className="card-heading"><div><span className="section-kicker">טבלת שגיאות</span><h2>לפי חניך</h2></div></div>
            {rows.length === 0 ? (
              <p className="tool-note">אין עדיין ניסיונות. גררו קובצי תחקיר, או שחקו משימה במכונה הזו.</p>
            ) : (
              <table className="instructor-table">
                <thead>
                  <tr><th>חניך</th><th>משימה</th><th>שגיאת אזימוט</th><th>סטיית מרחק</th><th>מרחק מהיעד</th><th>משך</th><th /></tr>
                </thead>
                <tbody>
                  {summary.map(({ row, azimuthError, distanceRatio }) => (
                    <tr key={row.key}>
                      <td>{row.profileName}</td>
                      <td>{row.missionCode}</td>
                      <td>{azimuthError === null ? '—' : <Degrees value={azimuthError} />}</td>
                      <td>{distanceRatio === null ? '—' : <bdi>{distanceRatio > 0 ? '+' : ''}{distanceRatio.toFixed(0)}%</bdi>}</td>
                      <td><Meters value={row.data.distanceToGoal} /></td>
                      <td>{formatDuration(row.data.movingSeconds ?? row.data.elapsedSeconds)}</td>
                      <td>
                        <button
                          className="quiet-button"
                          type="button"
                          onClick={() => downloadJson(`attempt-${row.profileName}-${row.missionCode}.json`, buildAttemptExport({
                            id: row.key, profileId: '', profileName: row.profileName, missionId: '',
                            missionCode: row.missionCode, finishedAt: row.finishedAt, data: row.data,
                          }))}
                        >
                          ייצוא
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <p className="tool-note">
              ⚠️ מדדי השגיאה כאן אינם ספי הוראה: מה שנחשב חריגה לא אומת מול חומר הקורס
              (docs/COURSE_CONTENT_MATRIX.md). הטבלה מציגה מדידות, לא ציונים.
            </p>
            {rows.length > 1 && (
              <p className="tool-note">
                שגיאת אזימוט ממוצעת בכיתה:{' '}
                {(() => {
                  const values = summary.map((item) => item.azimuthError).filter((value): value is number => value !== null);
                  return values.length ? formatMeters(values.reduce((sum, value) => sum + value, 0) / values.length) : '—';
                })()}°
              </p>
            )}
          </div>
        </div>
      </section>
    </main>
  );
}
