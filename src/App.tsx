import { useState } from 'react';
import { activeMission } from './content/missions';
import { Debrief } from './components/Debrief';
import { MainMenu } from './components/MainMenu';
import { SimulationShell } from './components/SimulationShell';
import { useProgress } from './hooks/useProgress';
import type { DebriefData } from './types';

type Screen = 'menu' | 'simulation' | 'debrief';

export default function App() {
  const { progress, setProgress } = useProgress();
  const [screen, setScreen] = useState<Screen>('menu');
  const [debrief, setDebrief] = useState<DebriefData | null>(null);
  const [attempt, setAttempt] = useState(0);

  const finish = (data: DebriefData) => {
    setDebrief(data);
    if (data.success) {
      setProgress((current) => {
        const completedAcademy = Array.from(new Set([...current.completedAcademy, activeMission.id]));
        return { ...current, completedAcademy, fullNavigationUnlocked: completedAcademy.length >= 6 };
      });
    }
    setScreen('debrief');
  };

  const retry = () => {
    setAttempt((value) => value + 1);
    setScreen('simulation');
  };

  if (screen === 'simulation') {
    return <SimulationShell key={attempt} mission={activeMission} progress={progress} onFinish={finish} />;
  }
  if (screen === 'debrief' && debrief) {
    return <Debrief data={debrief} mission={activeMission} onRetry={retry} onMenu={() => setScreen('menu')} />;
  }
  return <MainMenu progress={progress} onProgressChange={(update) => setProgress(update)} onStart={() => setScreen('simulation')} />;
}
