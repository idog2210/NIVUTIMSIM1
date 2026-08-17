import { useCallback, useEffect, useMemo, useState } from 'react';
import { academyMissions } from '../content/missions';
import {
  BASE_FOV_DEGREES,
  FOV_MAX,
  FOV_MIN,
  MOUSE_SENSITIVITY,
  MOUSE_SENSITIVITY_MAX,
  MOUSE_SENSITIVITY_MIN,
  TURN_RATE_DEG_PER_SECOND,
  TURN_RATE_MAX,
  TURN_RATE_MIN,
} from '../engine/movement.config';
import { MAX_PROFILE_ATTEMPTS } from '../engine/mastery';
import type { AttemptRecord, ProfileStore, ProgressState } from '../types';
import {
  DEFAULT_PROFILE_ID,
  DEFAULT_PROFILE_NAME,
  PROFILE_SCHEMA_VERSION,
  clearAttemptsForProfile,
  clearLegacyKeys,
  readLegacyGuideSeen,
  readLegacyProgress,
  readProfiles,
  writeProfiles,
} from './storage';

/** גרסת ה־schema של ההתקדמות. כל שינוי מבנה מחייב העלאת המספר וטיפול ב־migrate. */
export const PROGRESS_SCHEMA_VERSION = 5;

/**
 * ⚠️ ערכים זמניים — לא אומתו מול חומר הקורס (docs/COURSE_CONTENT_MATRIX.md).
 * הטווח המותר לצעדים ל־100 מ׳ ונוסחת הגזירה מהגובה הם אומדן פנימי בלבד.
 */
export const HEIGHT_CM_MIN = 120;
export const HEIGHT_CM_MAX = 220;
/**
 * הרף התחתון ירד מ־70 ל־50 כדי לאפשר הזנת כיול ב**צעד כפול**: חניך בגובה 175
 * ס״מ עושה כ־69 צעדים כפולים ל־100 מ׳, ערך שהשדה הקודם פשוט לא קיבל.
 */
export const STEPS_PER_100M_MIN = 50;
export const STEPS_PER_100M_MAX = 220;

const DEFAULT_HEIGHT_CM = 175;

/** כמה חזרות של דריל הכיול נשמרות ונכנסות לממוצע */
export const MAX_CALIBRATION_RUNS = 10;

/**
 * הכיול שנגזר מדריך ה־100 מ׳ — ממוצע החזרות, מעוגל.
 * null כשעדיין לא בוצעה אף חזרה, ואז נשארת הערכת הגובה.
 */
export function calibratedStepsPer100m(runs: number[]) {
  if (!runs.length) return null;
  return Math.round(runs.reduce((sum, value) => sum + value, 0) / runs.length);
}

/** אומדן צעדים ל־100 מ׳ מתוך גובה החניך: אורך צעד ≈ 0.415 × גובה. */
export function estimateStepsFromHeight(heightCm: number, stepUnit: ProgressState['stepUnit'] = 'single') {
  const safeHeight = clampNumber(heightCm, HEIGHT_CM_MIN, HEIGHT_CM_MAX, DEFAULT_HEIGHT_CM);
  const singles = 10000 / (safeHeight * 0.415);
  return Math.round(stepUnit === 'double' ? singles / 2 : singles);
}

export function clampNumber(value: unknown, min: number, max: number, fallback: number) {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(min, Math.min(max, value))
    : fallback;
}

function inRange(value: unknown, min: number, max: number) {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}

/**
 * העדפת «הפחתת תנועה» של מערכת ההפעלה. משתמש שכבר הצהיר שהוא רגיש לבחילת תנועה
 * אינו אמור לגלות לבד הגדרה קבורה בתפריט.
 */
export function prefersReducedMotion() {
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * ברירות המחדל נבנות בכל קריאה ולא נשמרות כקבוע: `reducedMotion` נגזר משאילתת
 * מדיה, וקבוע היה מקפיא את ערכה לרגע טעינת המודול.
 */
export function makeDefaults(): ProgressState {
  return {
    schemaVersion: PROGRESS_SCHEMA_VERSION,
    completedAcademy: [],
    fullNavigationUnlocked: false,
    heightCm: DEFAULT_HEIGHT_CM,
    stepsPer100m: estimateStepsFromHeight(DEFAULT_HEIGHT_CM),
    stepUnit: 'single',
    reducedMotion: prefersReducedMotion(),
    largeInterface: false,
    graphicsProfile: 'quality',
    mouseSensitivity: MOUSE_SENSITIVITY,
    invertY: false,
    fieldOfView: BASE_FOV_DEGREES,
    turnRate: TURN_RATE_DEG_PER_SECOND,
    guideSeen: false,
    audioMuted: false,
    audioVolume: 0.7,
    qualityLevel: 'auto',
    attempts: [],
    calibrationRuns: [],
    estimationBiasPercent: null,
  };
}

/**
 * ניקוי היסטוריית הניסיונות שנקראה מהאחסון.
 *
 * הרשומות נכתבות על ידי המוצר עצמו, אבל קובץ פרופיל מיובא או שמירה שנערכה ידנית
 * יכולים להכיל כל דבר; רשומה פגומה שמגיעה לחישוב השליטה הייתה נועלת שיעור בלי
 * שום דרך למשתמש להבין למה.
 */
export function sanitizeAttempts(raw: unknown, knownMissionIds: Set<string>): AttemptRecord[] {
  if (!Array.isArray(raw)) return [];
  const numberOrNull = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : null);
  return raw
    .filter((item): item is Record<string, unknown> => typeof item === 'object' && item !== null)
    .filter((item) => typeof item.missionId === 'string' && knownMissionIds.has(item.missionId))
    .map((item) => ({
      missionId: item.missionId as string,
      finishedAt: typeof item.finishedAt === 'number' ? item.finishedAt : 0,
      success: Boolean(item.success),
      abandoned: Boolean(item.abandoned),
      distanceToGoal: typeof item.distanceToGoal === 'number' ? item.distanceToGoal : 0,
      meanAzimuthError: numberOrNull(item.meanAzimuthError),
      pacingErrorPercent: numberOrNull(item.pacingErrorPercent),
      deviationEvents: typeof item.deviationEvents === 'number' ? item.deviationEvents : 0,
      checkpointsPassed: typeof item.checkpointsPassed === 'number' ? item.checkpointsPassed : 0,
      checkpointsTotal: typeof item.checkpointsTotal === 'number' ? item.checkpointsTotal : 0,
    }))
    .slice(-MAX_PROFILE_ATTEMPTS);
}

/**
 * מאמתת שדה־שדה כל מה שנקרא מהאחסון. בלי זה כל ערך שיושב באחסון גובר על
 * ברירות המחדל — כולל stepsPer100m של 0, שמאפס בשקט את מונה הצעדים.
 */
export function migrate(raw: unknown): ProgressState {
  if (typeof raw !== 'object' || raw === null) return makeDefaults();
  const stored = raw as Partial<Record<keyof ProgressState, unknown>>;
  const knownMissionIds = new Set(academyMissions.map((mission) => mission.id));

  const heightCm = clampNumber(stored.heightCm, HEIGHT_CM_MIN, HEIGHT_CM_MAX, DEFAULT_HEIGHT_CM);
  const stepUnit = stored.stepUnit === 'double' ? 'double' : 'single';
  const completedAcademy = Array.isArray(stored.completedAcademy)
    ? Array.from(new Set(stored.completedAcademy.filter((id): id is string => typeof id === 'string' && knownMissionIds.has(id))))
    : [];

  return {
    schemaVersion: PROGRESS_SCHEMA_VERSION,
    completedAcademy,
    fullNavigationUnlocked: Boolean(stored.fullNavigationUnlocked),
    heightCm,
    // ערך מחוץ לטווח נופל חזרה לאומדן הנגזר מהגובה. הצמדה לגבול הטווח הייתה משאירה
    // כיול שגוי בשקט — למשל 0 שהיה הופך ל־50 צעדים ל־100 מ׳ ללא שום סימן למשתמש.
    stepsPer100m: inRange(stored.stepsPer100m, STEPS_PER_100M_MIN, STEPS_PER_100M_MAX)
      ? Math.round(stored.stepsPer100m as number)
      : estimateStepsFromHeight(heightCm, stepUnit),
    stepUnit,
    // בחירה מפורשת של המשתמש — כולל ביטול מפורש — נשמרת וגוברת על העדפת המערכת.
    reducedMotion: 'reducedMotion' in stored ? Boolean(stored.reducedMotion) : prefersReducedMotion(),
    largeInterface: Boolean(stored.largeInterface),
    graphicsProfile: stored.graphicsProfile === 'performance' ? 'performance' : 'quality',
    // נוספו בגרסה 3. שמירה מגרסה 1–2 נטענת עם ברירות המחדל, ללא שגיאה.
    mouseSensitivity: clampNumber(stored.mouseSensitivity, MOUSE_SENSITIVITY_MIN, MOUSE_SENSITIVITY_MAX, MOUSE_SENSITIVITY),
    invertY: Boolean(stored.invertY),
    fieldOfView: clampNumber(stored.fieldOfView, FOV_MIN, FOV_MAX, BASE_FOV_DEGREES),
    turnRate: clampNumber(stored.turnRate, TURN_RATE_MIN, TURN_RATE_MAX, TURN_RATE_DEG_PER_SECOND),
    guideSeen: Boolean(stored.guideSeen),
    // נוספו בגרסה 5. שמירה מגרסה 1–4 נטענת עם ברירות המחדל, ללא שגיאה.
    audioMuted: Boolean(stored.audioMuted),
    audioVolume: clampNumber(stored.audioVolume, 0, 1, 0.7),
    qualityLevel: stored.qualityLevel === 1 || stored.qualityLevel === 2 || stored.qualityLevel === 3
      ? stored.qualityLevel
      : 'auto',
    // נוספו בגרסה 4. שמירה מגרסה 1–3 נטענת עם היסטוריה ריקה, ללא שגיאה.
    attempts: sanitizeAttempts(stored.attempts, knownMissionIds),
    calibrationRuns: Array.isArray(stored.calibrationRuns)
      ? stored.calibrationRuns
        .filter((value): value is number => typeof value === 'number' && Number.isFinite(value))
        .filter((value) => value >= STEPS_PER_100M_MIN && value <= STEPS_PER_100M_MAX)
        .slice(-MAX_CALIBRATION_RUNS)
      : [],
    estimationBiasPercent: typeof stored.estimationBiasPercent === 'number' && Number.isFinite(stored.estimationBiasPercent)
      ? stored.estimationBiasPercent
      : null,
  };
}

function makeStore(progress: ProgressState, name = DEFAULT_PROFILE_NAME): ProfileStore {
  return {
    schemaVersion: PROFILE_SCHEMA_VERSION,
    activeProfileId: DEFAULT_PROFILE_ID,
    profiles: { [DEFAULT_PROFILE_ID]: { name, progress } },
  };
}

/** טעינה עם מיגרציה חד־פעמית מהמפתחות הישנים אל שכבת הפרופילים */
export function loadStore(): ProfileStore {
  const raw = readProfiles();
  if (typeof raw === 'object' && raw !== null && 'profiles' in (raw as object)) {
    const stored = raw as Partial<ProfileStore>;
    const entries = Object.entries(stored.profiles ?? {});
    if (entries.length) {
      const profiles: ProfileStore['profiles'] = {};
      entries.forEach(([id, value]) => {
        const record = value as { name?: unknown; progress?: unknown };
        profiles[id] = {
          name: typeof record.name === 'string' && record.name.trim() ? record.name : DEFAULT_PROFILE_NAME,
          progress: migrate(record.progress),
        };
      });
      const activeProfileId = typeof stored.activeProfileId === 'string' && profiles[stored.activeProfileId]
        ? stored.activeProfileId
        : Object.keys(profiles)[0];
      return { schemaVersion: PROFILE_SCHEMA_VERSION, activeProfileId, profiles };
    }
  }
  // מיגרציה: שמירת v1/v2 ודגל ההדרכה שישב במפתח נפרד הופכים לפרופיל ברירת מחדל.
  const legacy = readLegacyProgress();
  const migrated = migrate(legacy);
  if (legacy !== null) {
    migrated.guideSeen = readLegacyGuideSeen();
    clearLegacyKeys();
  }
  return makeStore(migrated);
}

export function useProgress() {
  const [store, setStore] = useState<ProfileStore>(loadStore);

  // הכתיבה יושבת ב־effect ולא בתוך ה־updater: updater נקרא פעמיים תחת StrictMode.
  useEffect(() => { writeProfiles(store); }, [store]);

  const progress = store.profiles[store.activeProfileId]?.progress ?? makeDefaults();
  const activeProfileName = store.profiles[store.activeProfileId]?.name ?? DEFAULT_PROFILE_NAME;

  const setProgress = useCallback((update: Partial<ProgressState> | ((current: ProgressState) => ProgressState)) => {
    setStore((current) => {
      const active = current.profiles[current.activeProfileId] ?? { name: DEFAULT_PROFILE_NAME, progress: makeDefaults() };
      const next = typeof update === 'function' ? update(active.progress) : { ...active.progress, ...update };
      return {
        ...current,
        profiles: { ...current.profiles, [current.activeProfileId]: { ...active, progress: next } },
      };
    });
  }, []);

  const profiles = useMemo(
    () => Object.entries(store.profiles).map(([id, value]) => ({ id, name: value.name })),
    [store.profiles],
  );

  const selectProfile = useCallback((id: string) => {
    setStore((current) => (current.profiles[id] ? { ...current, activeProfileId: id } : current));
  }, []);

  const createProfile = useCallback((name: string, progressSeed?: ProgressState) => {
    const id = `p${Math.abs(hashName(name))}-${Object.keys(store.profiles).length + 1}`;
    setStore((current) => ({
      ...current,
      activeProfileId: id,
      profiles: { ...current.profiles, [id]: { name: name.trim() || DEFAULT_PROFILE_NAME, progress: progressSeed ?? makeDefaults() } },
    }));
    return id;
  }, [store.profiles]);

  const deleteProfile = useCallback((id: string) => {
    clearAttemptsForProfile(id);
    setStore((current) => {
      const remaining = { ...current.profiles };
      delete remaining[id];
      // תמיד נשאר פרופיל אחד לפחות: מחיקת האחרון מאפסת אותו במקום להשאיר מסך ריק.
      if (!Object.keys(remaining).length) return makeStore(makeDefaults());
      const activeProfileId = current.activeProfileId === id ? Object.keys(remaining)[0] : current.activeProfileId;
      return { ...current, activeProfileId, profiles: remaining };
    });
  }, []);

  const resetProfile = useCallback(() => {
    clearAttemptsForProfile(store.activeProfileId);
    setProgress(() => makeDefaults());
  }, [setProgress, store.activeProfileId]);

  const renameProfile = useCallback((id: string, name: string) => {
    setStore((current) => (current.profiles[id]
      ? { ...current, profiles: { ...current.profiles, [id]: { ...current.profiles[id], name: name.trim() || DEFAULT_PROFILE_NAME } } }
      : current));
  }, []);

  return {
    progress,
    setProgress,
    profiles,
    activeProfileId: store.activeProfileId,
    activeProfileName,
    selectProfile,
    createProfile,
    deleteProfile,
    resetProfile,
    renameProfile,
  };
}

function hashName(name: string) {
  let hash = 0;
  for (let index = 0; index < name.length; index += 1) hash = (hash * 31 + name.charCodeAt(index)) | 0;
  return hash;
}
