import { useRef } from 'react';
import { LogOut, Play, RotateCcw, SlidersHorizontal } from 'lucide-react';
import { useModalFocus } from '../hooks/useModalFocus';

type PauseMenuProps = {
  onResume: () => void;
  onRestart: () => void;
  onSettings: () => void;
  onExit: () => void;
};

/**
 * תפריט השהיה.
 *
 * עד כה החניך היה כלוא במשימה: הדרך היחידה החוצה הייתה ללחוץ «סיום ניווט» ולספוג
 * תחקיר מזויף שמכריז שהניווט נכשל. Esc בשטח פותח כאן יציאה אמיתית — אבל רק אחרי
 * ש־Esc הראשון שחרר את נעילת העכבר, כדי ששני האירועים לא יתנגשו.
 */
export function PauseMenu({ onResume, onRestart, onSettings, onExit }: PauseMenuProps) {
  const ref = useRef<HTMLDivElement>(null);
  useModalFocus(ref);

  return (
    <div className="modal-scrim" onMouseDown={(event) => { if (event.target === event.currentTarget) onResume(); }}>
      <div className="pause-menu" role="dialog" aria-modal="true" aria-labelledby="pause-title" ref={ref}>
        <h2 id="pause-title" data-modal-title tabIndex={-1}>המשימה מושהית</h2>
        <div className="pause-actions">
          <button className="primary-button" type="button" onClick={onResume} autoFocus><Play size={18} /> המשך</button>
          <button className="secondary-button" type="button" onClick={onRestart}><RotateCcw size={18} /> אתחול המשימה</button>
          <button className="secondary-button" type="button" onClick={onSettings}><SlidersHorizontal size={18} /> הגדרות</button>
          <button className="secondary-button" type="button" onClick={onExit}><LogOut size={18} /> יציאה לאקדמיה</button>
        </div>
        <p className="tool-note">F11 — מסך מלא. Esc — סגירה וחזרה לשטח.</p>
      </div>
    </div>
  );
}
