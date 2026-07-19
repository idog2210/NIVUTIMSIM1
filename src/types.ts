export type WorldPoint = {
  x: number;
  z: number;
};

export type MissionConfig = {
  id: string;
  index: number;
  title: string;
  subtitle: string;
  description: string;
  duration: string;
  biome: 'mountain' | 'desert' | 'forest' | 'night';
  difficulty: 'בסיסי' | 'בינוני' | 'מתקדם';
  available: boolean;
  start: WorldPoint;
  goal: WorldPoint;
  successRadius: number;
  magneticDeclination: number;
};

export type Telemetry = {
  position: WorldPoint;
  heading: number;
  distanceWalked: number;
  steps: number;
  elapsedSeconds: number;
  isRunning: boolean;
  slopeBlocked: boolean;
  mouseLookActive: boolean;
};

export type DebriefData = {
  finishedAt: number;
  success: boolean;
  distanceToGoal: number;
  distanceWalked: number;
  plannedDistance: number;
  elapsedSeconds: number;
  steps: number;
  plannedAzimuth: number | null;
  idealAzimuth: number;
  azimuthError: number | null;
  executedPath: WorldPoint[];
  plannedRoute: WorldPoint[];
  story: string;
};

export type ProgressState = {
  completedAcademy: string[];
  fullNavigationUnlocked: boolean;
  heightCm: number;
  stepsPer100m: number;
  reducedMotion: boolean;
};
