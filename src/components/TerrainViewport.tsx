import { useEffect, useRef } from 'react';
import type { MissionConfig, Telemetry, WorldPoint } from '../types';
import { SimulationEngine } from '../engine/SimulationEngine';

type TerrainViewportProps = {
  mission: MissionConfig;
  mode: 'preview' | 'play';
  paused?: boolean;
  stepsPer100m?: number;
  reducedMotion?: boolean;
  onTelemetry?: (telemetry: Telemetry) => void;
  onPathUpdate?: (path: WorldPoint[]) => void;
};

export function TerrainViewport({
  mission,
  mode,
  paused = false,
  stepsPer100m = 128,
  reducedMotion = false,
  onTelemetry,
  onPathUpdate,
}: TerrainViewportProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<SimulationEngine | null>(null);
  const telemetryRef = useRef(onTelemetry);
  const pathRef = useRef(onPathUpdate);

  telemetryRef.current = onTelemetry;
  pathRef.current = onPathUpdate;

  useEffect(() => {
    if (!canvasRef.current) return;
    const engine = new SimulationEngine({
      canvas: canvasRef.current,
      mission,
      mode,
      stepsPer100m,
      reducedMotion,
      onTelemetry: (value) => telemetryRef.current?.(value),
      onPathUpdate: (value) => pathRef.current?.(value),
    });
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [mission, mode]);

  useEffect(() => engineRef.current?.setPaused(paused), [paused]);
  useEffect(() => engineRef.current?.setStepsPer100m(stepsPer100m), [stepsPer100m]);
  useEffect(() => engineRef.current?.setReducedMotion(reducedMotion), [reducedMotion]);

  return <canvas ref={canvasRef} className="terrain-canvas" tabIndex={0} aria-label="סביבת ניווט הררית תלת־ממדית — לחיצה מפעילה מבט עכבר" />;
}
