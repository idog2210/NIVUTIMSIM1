import { useCallback, useState } from 'react';
import type { ProgressState } from '../types';

const STORAGE_KEY = 'mitzpan-hashetach-progress-v1';
const defaults: ProgressState = {
  completedAcademy: [],
  fullNavigationUnlocked: false,
  heightCm: 175,
  stepsPer100m: 128,
  reducedMotion: false,
};

function loadProgress(): ProgressState {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored ? { ...defaults, ...JSON.parse(stored) as Partial<ProgressState> } : defaults;
  } catch {
    return defaults;
  }
}

export function useProgress() {
  const [progress, setProgressState] = useState<ProgressState>(loadProgress);

  const setProgress = useCallback((update: Partial<ProgressState> | ((current: ProgressState) => ProgressState)) => {
    setProgressState((current) => {
      const next = typeof update === 'function' ? update(current) : { ...current, ...update };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      return next;
    });
  }, []);

  return { progress, setProgress };
}
