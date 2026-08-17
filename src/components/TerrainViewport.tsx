import { useEffect, useRef, useState } from 'react';
import type { GraphicsProfile, MissionConfig, MissionControls, MissionEvent, PathSample, ProgressState, Telemetry, WorldPoint } from '../types';
import { SimulationEngine } from '../engine/SimulationEngine';

type TerrainViewportProps = {
  mission: MissionConfig;
  mode: 'preview' | 'play' | 'replay';
  paused?: boolean;
  /** כלי פתוח: התנועה מנוטרלת אבל העולם ממשיך לרוץ ולהיות מרונדר */
  inputBlocked?: boolean;
  settings?: ProgressState;
  plannedRoute?: WorldPoint[];
  replayPath?: PathSample[];
  onTelemetry?: (telemetry: Telemetry) => void;
  onEvent?: (event: MissionEvent) => void;
  onControlsReady?: (controls: MissionControls | null) => void;
  /** פעולת ממשק שהגיעה מבקר משחק */
  onGamepadAction?: (action: 'map' | 'compass' | 'story') => void;
};

/** בדיקה מקדימה: מכונה בלי WebGL2 מקבלת הסבר ולא קנבס שחור */
function hasWebgl2() {
  try {
    return Boolean(document.createElement('canvas').getContext('webgl2'));
  } catch {
    return false;
  }
}

export function TerrainViewport({
  mission,
  mode,
  paused = false,
  inputBlocked = false,
  settings,
  plannedRoute,
  replayPath,
  onTelemetry,
  onEvent,
  onControlsReady,
  onGamepadAction,
}: TerrainViewportProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<SimulationEngine | null>(null);
  const telemetryRef = useRef(onTelemetry);
  const eventRef = useRef(onEvent);
  const controlsRef = useRef(onControlsReady);
  const [failure, setFailure] = useState<string | null>(null);
  const [contextLost, setContextLost] = useState(false);
  /** הרמה שבקר האיכות הוריד אליה — מוצגת למשתמש ולא משתנה בשקט */
  const [qualityLevel, setQualityLevel] = useState<1 | 2 | 3>(1);
  const [gamepad, setGamepad] = useState(false);
  /** התקדמות בניית העולם, 0–1. 1 = השטח שלם ומסך הטעינה נעלם. */
  const [loading, setLoading] = useState(0);
  const gamepadActionRef = useRef(onGamepadAction);
  gamepadActionRef.current = onGamepadAction;

  telemetryRef.current = onTelemetry;
  eventRef.current = onEvent;
  controlsRef.current = onControlsReady;

  const graphicsProfile: GraphicsProfile = settings?.graphicsProfile ?? 'quality';
  const reducedMotion = settings?.reducedMotion ?? false;

  useEffect(() => {
    if (!canvasRef.current) return;
    if (!hasWebgl2()) {
      setFailure('לא ניתן להפעיל תצוגה תלת־ממדית במחשב זה. נדרש דפדפן או מנהל התקן עם תמיכה ב־WebGL2.');
      return;
    }
    let engine: SimulationEngine;
    try {
      engine = new SimulationEngine({
        canvas: canvasRef.current,
        mission,
        mode,
        stepsPer100m: settings?.stepsPer100m ?? 128,
        reducedMotion,
        graphicsProfile,
        mouseSensitivity: settings?.mouseSensitivity,
        invertY: settings?.invertY,
        fieldOfView: settings?.fieldOfView,
        turnRate: settings?.turnRate,
        audioMuted: settings?.audioMuted,
        audioVolume: settings?.audioVolume,
        qualityLevel: settings?.qualityLevel,
        plannedRoute,
        replayPath,
        onTelemetry: (value) => telemetryRef.current?.(value),
        onEvent: (value) => eventRef.current?.(value),
        onContextStateChange: (state) => setContextLost(state === 'lost'),
        onQualityChange: (level) => setQualityLevel(level),
        onGamepadChange: (connected) => setGamepad(connected),
        onGamepadAction: (action) => gamepadActionRef.current?.(action),
        onLoadingProgress: (fraction) => setLoading(fraction),
      });
    } catch (error) {
      // בניית ההקשר ובניית העולם כולה מתרחשות בבנאי; בלי המלכודת הזו כשל בכרטיס
      // גרפי היה מפרק את כל עץ ה־React ומשאיר מסך לבן בלי הסבר ובלי דרך חזרה.
      setFailure(error instanceof Error ? error.message : 'אירעה תקלה בהפעלת התצוגה.');
      return;
    }
    engineRef.current = engine;
    controlsRef.current?.({
      getAim: () => engine.getAim(),
      getLandmarkAim: () => engine.getLandmarkAim(),
      getPath: () => engine.getPath(),
      getCheckpointsPassed: () => engine.getCheckpointsPassed(),
      getKnownPointsReached: () => engine.getKnownPointsReached(),
      setPlannedRoute: (points) => engine.setPlannedRoute(points),
      getReplay: () => engine.getReplay(),
    });
    return () => {
      controlsRef.current?.(null);
      engine.dispose();
      engineRef.current = null;
    };
    // פרופיל הגרפיקה נקבע בבניית שרשרת הפוסט, ולכן שינויו בונה מנוע מחדש.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [graphicsProfile, mission, mode]);

  useEffect(() => engineRef.current?.setPaused(paused), [paused]);
  useEffect(() => engineRef.current?.setInputBlocked(inputBlocked), [inputBlocked]);
  // ההגדרות משתנות תוך כדי משימה בלי לאתחל את המנוע ובלי לאבד את הציר:
  // setMouseSensitivity / setFieldOfView / setTurnRate מוחלים דרך applySettings.
  useEffect(() => {
    engineRef.current?.applySettings({
      stepsPer100m: settings?.stepsPer100m,
      reducedMotion,
      mouseSensitivity: settings?.mouseSensitivity,
      invertY: settings?.invertY,
      fieldOfView: settings?.fieldOfView,
      turnRate: settings?.turnRate,
      audioMuted: settings?.audioMuted,
      audioVolume: settings?.audioVolume,
    });
  }, [settings?.audioMuted, settings?.audioVolume, reducedMotion, settings?.fieldOfView, settings?.invertY, settings?.mouseSensitivity, settings?.stepsPer100m, settings?.turnRate]);

  // עיצוב מספר לתצוגה נעשה מחוץ ל־JSX, כמו בכל שאר הרכיבים.
  const loadingPercent = Math.round(loading * 100);

  if (failure) {
    return (
      <div className="viewport-failure" role="alert">
        <strong>אין תצוגה תלת־ממדית</strong>
        <p>{failure}</p>
      </div>
    );
  }

  return (
    <>
      <canvas ref={canvasRef} className="terrain-canvas" tabIndex={0} aria-label="סביבת ניווט הררית תלת־ממדית — לחיצה מפעילה מבט עכבר" />
      {contextLost && <div className="viewport-recovering" role="status">משחזר תצוגה…</div>}
      {/* ירידת איכות אינה נעשית בשקט: החניך צריך לדעת שהתמונה השתנתה — ובמיוחד
          לדעת שהתבליט והעבירות **לא** השתנו. */}
      {qualityLevel > 1 && (
        <div className="viewport-quality" role="status">
          איכות תצוגה הופחתה לרמה {qualityLevel} · התבליט והעבירות לא השתנו
        </div>
      )}
      {gamepad && <div className="viewport-gamepad" role="status">בקר משחק מחובר</div>}
      {/*
        מסך טעינה אמיתי עם התקדמות. המעבר לסימולציה היה מיידי ובלי שום אינדיקציה,
        בעוד שבפועל נבנו מאות אלפי קודקודי שטח — האפליקציה נראתה תקועה או שבורה
        בשניות הראשונות ובכל ניסיון חוזר.
      */}
      {mode === 'play' && loading > 0 && loading < 1 && (
        <div className="viewport-loading" role="status" aria-live="polite">
          <strong>{mission.title}</strong>
          <div
            className="viewport-loading-bar"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={loadingPercent}
            aria-label="בניית השטח"
          >
            <span style={{ width: `${loadingPercent}%` }} />
          </div>
          <small>בונה את השטח — הצפינו את המפה לפני שאתם יוצאים.</small>
        </div>
      )}
    </>
  );
}
