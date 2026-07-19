import {
  Check,
  ChevronLeft,
  Clock3,
  Compass,
  Footprints,
  LockKeyhole,
  Map,
  Mountain,
  Route,
  Settings2,
} from 'lucide-react';
import { useState } from 'react';
import { academyMissions, activeMission } from '../content/missions';
import type { ProgressState } from '../types';
import { TerrainViewport } from './TerrainViewport';

type MainMenuProps = {
  progress: ProgressState;
  onProgressChange: (update: Partial<ProgressState>) => void;
  onStart: () => void;
};

const missionIcons = [Mountain, Compass, Route, Map, Footprints, Compass];

export function MainMenu({ progress, onProgressChange, onStart }: MainMenuProps) {
  const [settingsOpen, setSettingsOpen] = useState(false);

  const updateHeight = (heightCm: number) => {
    const safeHeight = Math.max(120, Math.min(220, heightCm || 175));
    const estimatedSteps = Math.round(10000 / (safeHeight * 0.415));
    onProgressChange({ heightCm: safeHeight, stepsPer100m: estimatedSteps });
  };

  return (
    <main className="menu-screen">
      <div className="menu-world" aria-hidden="true">
        <TerrainViewport mission={activeMission} mode="preview" reducedMotion={progress.reducedMotion} />
        <div className="menu-world-scrim" />
      </div>

      <header className="topbar shell-width">
        <div className="brand-lockup">
          <span className="brand-mark" aria-hidden="true"><Compass size={24} strokeWidth={1.8} /></span>
          <span>
            <strong>מצפן השטח</strong>
            <small>סימולטור ניווט תלת־ממדי</small>
          </span>
        </div>
        <button className="quiet-button" type="button" onClick={() => setSettingsOpen(true)}>
          <Settings2 size={19} /> הגדרות אישיות
        </button>
      </header>

      <section className="hero shell-width">
        <div className="eyebrow"><span className="live-dot" /> גרסת תרגול פעילה · שטח הררי 01</div>
        <h1>קוראים את המפה.<br /><span>מבינים את השטח.</span></h1>
        <p>סביבת אימון רצינית שמחברת תכנון דו־ממדי אל ניווט מגוף ראשון בשטח תלת־ממדי מלא.</p>
        <div className="hero-actions">
          <button className="primary-button" type="button" onClick={onStart}>
            התחלת משימת האקדמיה <ChevronLeft size={20} />
          </button>
          <div className="hero-meta" aria-label="פרטי המשימה">
            <span><Clock3 size={17} /> 7–10 דקות</span>
            <span><Mountain size={17} /> שטח הררי</span>
          </div>
        </div>
      </section>

      <section className="academy-section shell-width" aria-labelledby="academy-heading">
        <div className="section-heading">
          <div>
            <span className="section-kicker">אקדמיית ניווט</span>
            <h2 id="academy-heading">שש סיטואציות. מיומנות אחת בכל פעם.</h2>
          </div>
          <div className="progress-chip">
            <span>{progress.completedAcademy.length}/6</span>
            הושלמו
          </div>
        </div>

        <div className="mission-grid">
          {academyMissions.map((mission, index) => {
            const Icon = missionIcons[index];
            const complete = progress.completedAcademy.includes(mission.id);
            return (
              <article className={`mission-card ${mission.available ? 'is-active' : 'is-locked'}`} key={mission.id}>
                <div className="mission-card-top">
                  <span className="mission-number">0{mission.index}</span>
                  <span className={`mission-icon ${mission.available ? '' : 'muted'}`} aria-hidden="true">
                    {complete ? <Check size={21} /> : mission.available ? <Icon size={21} /> : <LockKeyhole size={19} />}
                  </span>
                </div>
                <h3>{mission.title}</h3>
                <p>{mission.subtitle}</p>
                <div className="mission-footer">
                  <span>{mission.difficulty}</span>
                  {mission.available ? (
                    <button type="button" onClick={onStart} aria-label={`התחלת ${mission.title}`}><ChevronLeft size={18} /></button>
                  ) : (
                    <small>בהמשך הפיתוח</small>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <section className="full-nav-lock shell-width" aria-label="ניווטים מלאים נעולים">
        <div className="lock-emblem"><LockKeyhole size={24} /></div>
        <div>
          <span className="section-kicker">ניווטים מלאים</span>
          <h2>ייפתחו לאחר השלמת שש משימות האקדמיה</h2>
        </div>
        <div className="lock-progress" aria-hidden="true"><span style={{ width: `${progress.completedAcademy.length / 6 * 100}%` }} /></div>
      </section>

      {settingsOpen && (
        <div className="modal-layer" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && setSettingsOpen(false)}>
          <section className="settings-card" role="dialog" aria-modal="true" aria-labelledby="settings-title">
            <div className="panel-heading">
              <div><span className="section-kicker">כיול אישי</span><h2 id="settings-title">הגדרות צעדים ונגישות</h2></div>
              <button className="close-button" type="button" onClick={() => setSettingsOpen(false)} aria-label="סגירת הגדרות">×</button>
            </div>
            <label className="field-label" htmlFor="height">גובה בסנטימטרים</label>
            <input id="height" className="text-input" type="number" min="120" max="220" value={progress.heightCm} onChange={(event) => updateHeight(Number(event.target.value))} />
            <label className="field-label" htmlFor="steps">צעדים אישיים ל־100 מטרים</label>
            <input id="steps" className="text-input" type="number" min="70" max="220" value={progress.stepsPer100m} onChange={(event) => onProgressChange({ stepsPer100m: Number(event.target.value) })} />
            <label className="toggle-row">
              <input type="checkbox" checked={progress.reducedMotion} onChange={(event) => onProgressChange({ reducedMotion: event.target.checked })} />
              <span><strong>הפחתת תנועה</strong><small>מאטה תנועות רקע ואנימציות ממשק.</small></span>
            </label>
            <button className="primary-button full-width" type="button" onClick={() => setSettingsOpen(false)}>שמירת הגדרות</button>
          </section>
        </div>
      )}
    </main>
  );
}
