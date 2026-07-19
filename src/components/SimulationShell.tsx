import { useCallback, useEffect, useMemo, useState } from 'react';
import type { DebriefData, MissionConfig, ProgressState, Telemetry, WorldPoint } from '../types';
import { azimuthBetween, distanceBetween, pathLength, smallestAngleDifference } from '../engine/coordinates';
import { CompassPanel } from './CompassPanel';
import { Hud } from './Hud';
import { MapPanel } from './MapPanel';
import { OnboardingGuide } from './OnboardingGuide';
import { StoryPanel } from './StoryPanel';
import { TerrainViewport } from './TerrainViewport';

type ToolName = 'map' | 'compass' | 'story' | null;

type SimulationShellProps = {
  mission: MissionConfig;
  progress: ProgressState;
  onFinish: (data: DebriefData) => void;
};

export function SimulationShell({ mission, progress, onFinish }: SimulationShellProps) {
  const [hasSeenGuide] = useState(() => window.localStorage.getItem('mitzpan-controls-seen-v2') === '1');
  const [guideOpen, setGuideOpen] = useState(!hasSeenGuide);
  const [activeTool, setActiveTool] = useState<ToolName>(hasSeenGuide ? 'map' : null);
  const [started, setStarted] = useState(false);
  const [route, setRoute] = useState<WorldPoint[]>([{ ...mission.start }]);
  const [executedPath, setExecutedPath] = useState<WorldPoint[]>([{ ...mission.start }]);
  const [story, setStory] = useState('');
  const [azimuthInputs, setAzimuthInputs] = useState<Record<number, string>>({});
  const [startedAt] = useState(Date.now());
  const [telemetry, setTelemetry] = useState<Telemetry>({
    position: { ...mission.start }, heading: 38, distanceWalked: 0, steps: 0,
    elapsedSeconds: 0, isRunning: false, slopeBlocked: false, mouseLookActive: false,
  });

  const paused = guideOpen || activeTool !== null || !started;

  const closeTool = () => {
    setActiveTool(null);
    setStarted(true);
  };

  const completeGuide = useCallback(() => {
    window.localStorage.setItem('mitzpan-controls-seen-v2', '1');
    setGuideOpen(false);
    if (!started) setActiveTool('map');
  }, [started]);

  const showGuide = () => {
    setActiveTool(null);
    setGuideOpen(true);
  };

  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
      if (event.code === 'KeyM') setActiveTool((current) => {
        if (current === 'map') setStarted(true);
        return current === 'map' ? null : 'map';
      });
      if (event.code === 'KeyC') setActiveTool((current) => {
        if (current === 'compass') setStarted(true);
        return current === 'compass' ? null : 'compass';
      });
      if (event.code === 'KeyN') setActiveTool((current) => {
        if (current === 'story') setStarted(true);
        return current === 'story' ? null : 'story';
      });
      if (event.code === 'KeyH') {
        event.preventDefault();
        setActiveTool(null);
        setGuideOpen(true);
      }
      if (event.code === 'Escape') {
        if (guideOpen) completeGuide();
        else setActiveTool(null);
      }
    };
    window.addEventListener('keydown', handleShortcut);
    return () => window.removeEventListener('keydown', handleShortcut);
  }, [completeGuide, guideOpen]);

  const finishMission = () => {
    const distanceToGoal = distanceBetween(telemetry.position, mission.goal);
    const idealAzimuth = azimuthBetween(mission.start, mission.goal);
    const input = azimuthInputs[0] ? Number(azimuthInputs[0]) : null;
    onFinish({
      finishedAt: Date.now(),
      success: distanceToGoal <= mission.successRadius,
      distanceToGoal,
      distanceWalked: telemetry.distanceWalked,
      plannedDistance: pathLength(route),
      elapsedSeconds: Math.floor((Date.now() - startedAt) / 1000),
      steps: telemetry.steps,
      plannedAzimuth: input,
      idealAzimuth,
      azimuthError: input === null ? null : smallestAngleDifference(input, idealAzimuth),
      executedPath,
      plannedRoute: route,
      story,
    });
  };

  const connectGoal = () => {
    setRoute((current) => distanceBetween(current[current.length - 1], mission.goal) < 1 ? current : [...current, { ...mission.goal }]);
  };

  const overlay = useMemo(() => {
    if (activeTool === 'map') return (
      <MapPanel mission={mission} route={route} playerPosition={telemetry.position} heading={telemetry.heading}
        onAddPoint={(point) => setRoute((current) => [...current, point])} onClear={() => setRoute([{ ...mission.start }])}
        onConnectGoal={connectGoal} onClose={closeTool} />
    );
    if (activeTool === 'compass') return <CompassPanel heading={telemetry.heading} magneticDeclination={mission.magneticDeclination} onClose={closeTool} />;
    if (activeTool === 'story') return (
      <StoryPanel story={story} route={route} azimuthInputs={azimuthInputs} onStoryChange={setStory}
        onAzimuthChange={(segment, value) => setAzimuthInputs((current) => ({ ...current, [segment]: value }))} onClose={closeTool} />
    );
    return null;
  }, [activeTool, azimuthInputs, mission, route, story, telemetry.heading, telemetry.position]);

  return (
    <main className="simulation-screen">
      <TerrainViewport mission={mission} mode="play" paused={paused} stepsPer100m={progress.stepsPer100m}
        reducedMotion={progress.reducedMotion} onTelemetry={setTelemetry} onPathUpdate={setExecutedPath} />
      <Hud telemetry={telemetry} started={started} onOpenMap={() => setActiveTool('map')} onOpenCompass={() => setActiveTool('compass')}
        onOpenStory={() => setActiveTool('story')} onShowHelp={showGuide} onFinish={finishMission} />
      {overlay && <div className="tool-overlay">{overlay}</div>}
      {guideOpen && <OnboardingGuide hasStarted={started} onComplete={completeGuide} />}
    </main>
  );
}
