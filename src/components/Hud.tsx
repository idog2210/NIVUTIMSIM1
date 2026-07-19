import { BookOpenText, CircleHelp, Compass, Flag, Map, MousePointer2, PersonStanding } from 'lucide-react';
import type { Telemetry } from '../types';

type HudProps = {
  telemetry: Telemetry;
  started: boolean;
  onOpenMap: () => void;
  onOpenCompass: () => void;
  onOpenStory: () => void;
  onShowHelp: () => void;
  onFinish: () => void;
};

export function Hud({ telemetry, started, onOpenMap, onOpenCompass, onOpenStory, onShowHelp, onFinish }: HudProps) {
  return (
    <div className="hud" aria-label="כלי ניווט">
      <header className="mission-strip">
        <div><span className="live-dot" /> {started ? 'שלב 2 מתוך 3 · ניווט בשטח' : 'שלב 1 מתוך 3 · תכנון ציר'}</div>
        <strong>01 · התאמת מפה לשטח</strong>
      </header>
      <div className="telemetry-cluster">
        <div className="telemetry-pill"><span>צעדים</span><strong>{telemetry.steps.toLocaleString('he-IL')}</strong></div>
        <div className="telemetry-pill"><span>מרחק</span><strong>{Math.round(telemetry.distanceWalked)} מ׳</strong></div>
      </div>
      {telemetry.slopeBlocked && <div className="slope-message" role="status">המדרון תלול מדי — חפשו נתיב עביר</div>}
      {!started && <div className="planning-message">תכננו ציר במפה, ואז לחצו “יציאה לשטח”</div>}
      {started && telemetry.mouseLookActive && (
        <>
          <div className="aim-reticle" aria-hidden="true"><span /><span /></div>
          <div className="mouse-lock-status"><span className="live-dot" /> מבט עכבר פעיל · Esc לשחרור</div>
        </>
      )}
      {started && !telemetry.mouseLookActive && (
        <div className="mouse-look-prompt"><MousePointer2 size={21} /> לחצו פעם אחת בתוך השטח כדי להביט בעכבר</div>
      )}
      <div className="controls-hint" aria-hidden="true">
        <span className="keyboard-hint"><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> או חצים</span>
        <span><PersonStanding size={16} /> Shift לריצה</span>
        <span><MousePointer2 size={16} /> עכבר למבט</span>
      </div>
      <nav className="tool-dock" aria-label="כלי משימה">
        <button type="button" onClick={onOpenMap}><Map size={20} /><span>מפה</span><kbd>M</kbd></button>
        <button type="button" onClick={onOpenCompass}><Compass size={20} /><span>מצפן</span><kbd>C</kbd></button>
        <button type="button" onClick={onOpenStory}><BookOpenText size={20} /><span>סיפור דרך</span><kbd>N</kbd></button>
        <button type="button" onClick={onShowHelp}><CircleHelp size={20} /><span>עזרה</span><kbd>H</kbd></button>
        <span className="dock-divider" />
        <button className="finish-button" type="button" onClick={onFinish}><Flag size={19} /><span>סיום ניווט</span></button>
      </nav>
    </div>
  );
}
