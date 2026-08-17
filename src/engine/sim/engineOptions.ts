import type { GraphicsProfile, MissionConfig, MissionEvent, PathSample, Telemetry, WorldPoint } from '../../types';
import type { QualityLevel } from '../render/QualityController';
import type { WorldQuality } from '../world';

/**
 * חוזה ההפעלה של המנוע.
 *
 * מופרד מגוף `SimulationEngine` כדי שהמתזמר יישאר מתזמר: הטיפוסים כאן הם
 * **הממשק** בין שכבת הממשק למנוע, והם גדלים עם כל יכולת חדשה (שמע, רמת איכות,
 * בקר משחק, התקדמות טעינה) בלי לנפח את המחלקה עצמה.
 */

/** ההגדרות שניתן לשנות תוך כדי משימה */
export type EngineSettings = {
  stepsPer100m?: number;
  reducedMotion?: boolean;
  mouseSensitivity?: number;
  invertY?: boolean;
  fieldOfView?: number;
  turnRate?: number;
  audioMuted?: boolean;
  audioVolume?: number;
};

export type EngineOptions = {
  canvas: HTMLCanvasElement;
  mission: MissionConfig;
  mode: 'preview' | 'play' | 'replay';
  stepsPer100m: number;
  reducedMotion: boolean;
  graphicsProfile?: GraphicsProfile;
  mouseSensitivity?: number;
  invertY?: boolean;
  fieldOfView?: number;
  turnRate?: number;
  quality?: WorldQuality;
  audioMuted?: boolean;
  audioVolume?: number;
  qualityLevel?: QualityLevel | 'auto';
  /** מסלול מוקלט להרצה במצב `replay` */
  replayPath?: PathSample[];
  plannedRoute?: WorldPoint[];
  onTelemetry?: (telemetry: Telemetry) => void;
  onEvent?: (event: MissionEvent) => void;
  onContextStateChange?: (state: 'lost' | 'restored') => void;
  /** התקדמות בניית העולם, 0–1. 1 = העולם שלם. */
  onLoadingProgress?: (fraction: number) => void;
  /** דיווח ירידת רמת איכות — ה־HUD מציג אותה למשתמש ולא משנה אותה בשקט */
  onQualityChange?: (level: QualityLevel) => void;
  /** בקר משחק התחבר או התנתק */
  onGamepadChange?: (connected: boolean) => void;
  /** פעולות ממשק שהבקר ביקש (מפה / מצפן / סיפור דרך) */
  onGamepadAction?: (action: 'map' | 'compass' | 'story') => void;
};
