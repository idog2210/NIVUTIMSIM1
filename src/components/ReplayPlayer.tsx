import { useCallback, useEffect, useRef, useState } from 'react';
import { Gauge, Pause, Play, Rewind } from 'lucide-react';
import type { DebriefData, MissionConfig, MissionControls, ReplayHandle } from '../types';
import { REPLAY_SPEEDS } from '../engine/sim/ReplayController';
import { formatDuration } from '../utils/format';
import { TerrainViewport } from './TerrainViewport';

type ReplayPlayerProps = {
  mission: MissionConfig;
  data: DebriefData;
  /** נקרא בכל פריים עם הזמן הנוכחי, כדי לסנכרן את הסמן במפת התחקיר */
  onTimeChange: (time: number) => void;
  onClose: () => void;
};

/**
 * שחזור תלת־ממדי של הניסיון.
 *
 * התחקיר היה עד כה קו שחור על מפה סטטית: חניך שסטה מהציר לא יכול היה לראות מה
 * ראה ברגע הסטייה ואיזה פרט שטח הטעה אותו. כאן המצלמה רצה על אותן דגימות שנרשמו
 * ב־5Hz, עם הציר המתוכנן צף מעל השטח כרוח רפאים.
 */
export function ReplayPlayer({ mission, data, onTimeChange, onClose }: ReplayPlayerProps) {
  const controlsRef = useRef<MissionControls | null>(null);
  const replayRef = useRef<ReplayHandle | null>(null);
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState<(typeof REPLAY_SPEEDS)[number]>(1);
  const [time, setTime] = useState(0);
  const duration = data.executedPath.length ? data.executedPath[data.executedPath.length - 1].t : 0;

  useEffect(() => {
    let frame = 0;
    const tick = () => {
      frame = requestAnimationFrame(tick);
      const replay = replayRef.current;
      if (!replay) return;
      setTime(replay.time);
      onTimeChange(replay.time);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [onTimeChange]);

  useEffect(() => {
    const replay = replayRef.current;
    if (replay) { replay.playing = playing; replay.speed = speed; }
  }, [playing, speed]);

  const seek = useCallback((value: number) => {
    replayRef.current?.seek(value);
    setTime(value);
    onTimeChange(value);
  }, [onTimeChange]);

  /** קפיצה מהירה אל הרגע שבו הסטייה חצתה את הסף */
  const jumpToDeviation = () => {
    if (data.deviation) seek(data.deviation.startSeconds);
  };

  return (
    <div className="replay-layer" role="dialog" aria-modal="true" aria-label="שחזור הניווט">
      <div className="replay-viewport">
        <TerrainViewport
          mission={mission}
          mode="replay"
          settings={undefined}
          plannedRoute={data.plannedRoute}
          replayPath={data.executedPath}
          onControlsReady={(controls) => {
            controlsRef.current = controls;
            replayRef.current = controls?.getReplay() ?? null;
            if (replayRef.current) { replayRef.current.playing = true; replayRef.current.speed = 1; }
          }}
        />
      </div>
      <div className="replay-controls">
        <button className="secondary-button" type="button" onClick={() => setPlaying((value) => !value)}>
          {playing ? <Pause size={18} /> : <Play size={18} />} {playing ? 'השהיה' : 'הרצה'}
        </button>
        <input
          className="range-input replay-scrub"
          type="range"
          min={0}
          max={Math.max(1, Math.round(duration))}
          step={0.2}
          value={time}
          aria-label="סרגל זמן השחזור"
          onChange={(event) => seek(Number(event.target.value))}
        />
        <span className="replay-time"><bdi>{formatDuration(Math.round(time))} / {formatDuration(Math.round(duration))}</bdi></span>
        <div className="segmented-control compact" role="radiogroup" aria-label="מהירות השחזור">
          {REPLAY_SPEEDS.map((option) => (
            <button
              key={option} type="button" role="radio" aria-checked={speed === option}
              className={speed === option ? 'active' : ''} onClick={() => setSpeed(option)}
            >
              <Gauge size={14} /> ×{option}
            </button>
          ))}
        </div>
        {data.deviation && (
          <button className="secondary-button" type="button" onClick={jumpToDeviation}>
            <Rewind size={18} /> לרגע הסטייה (ערך משוער)
          </button>
        )}
        <button className="primary-button" type="button" onClick={onClose}>סגירת השחזור</button>
      </div>
    </div>
  );
}
