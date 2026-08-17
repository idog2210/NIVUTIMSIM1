import type { DebriefData, ProfileStore, ProgressState, StoredAttempt } from '../types';

/**
 * שכבת האחסון היחידה של המוצר.
 *
 * זהו **המקום היחיד** בכל `src/` שנוגע ב־localStorage. לפני כן ההתקדמות ישבה
 * במפתח אחד לכל מכונה ודגל ההדרכה במפתח שני מחוץ לסכימה, כך שבעמדת כיתה משותפת
 * החניך השני דרס את כיול הצעדים האישי של הראשון — מדד פיזיולוגי שאינו ניתן
 * לשיתוף — וההדרכה לא נפתחה לו כלל.
 */

const PROFILES_KEY = 'mitzpan-profiles-v1';
const ATTEMPTS_KEY = 'mitzpan-attempts-v1';
/** המפתחות של הגרסה הקודמת, שמהם מתבצעת מיגרציה חד־פעמית */
const LEGACY_PROGRESS_KEY = 'mitzpan-hashetach-progress-v1';
const LEGACY_GUIDE_KEY = 'mitzpan-controls-seen-v2';
const CORRUPT_KEY = 'mitzpan-hashetach-progress-corrupt';

export const PROFILE_SCHEMA_VERSION = 1;
export const DEFAULT_PROFILE_ID = 'default';
export const DEFAULT_PROFILE_NAME = 'חניך';

/** תקרת מספר הניסיונות השמורים, כדי שהאחסון לא יגדל ללא גבול */
export const MAX_STORED_ATTEMPTS = 60;

function readJson(key: string): unknown {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? null : JSON.parse(raw);
  } catch {
    try {
      const raw = localStorage.getItem(key);
      if (raw !== null) localStorage.setItem(CORRUPT_KEY, raw);
    } catch {
      // אחסון מלא או חסום — אין מה לעשות מעבר לנפילה לברירות המחדל.
    }
    return null;
  }
}

function writeJson(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    // אחסון מלא או חסום — הנתונים נשארים בזיכרון לאורך הסשן.
    return false;
  }
}

function removeKey(key: string) {
  try {
    localStorage.removeItem(key);
  } catch {
    // אין מה לעשות; המצב בזיכרון כבר עודכן.
  }
}

/** האם קיימת שמירה בפורמט הישן שטרם הועברה */
export function readLegacyProgress(): unknown {
  return readJson(LEGACY_PROGRESS_KEY);
}

export function readLegacyGuideSeen() {
  try {
    return localStorage.getItem(LEGACY_GUIDE_KEY) === '1';
  } catch {
    return false;
  }
}

export function clearLegacyKeys() {
  removeKey(LEGACY_PROGRESS_KEY);
  removeKey(LEGACY_GUIDE_KEY);
}

export function readProfiles(): unknown {
  return readJson(PROFILES_KEY);
}

export function writeProfiles(store: ProfileStore) {
  return writeJson(PROFILES_KEY, store);
}

export function readAttempts(): StoredAttempt[] {
  const raw = readJson(ATTEMPTS_KEY);
  return Array.isArray(raw) ? (raw as StoredAttempt[]) : [];
}

export function appendAttempt(attempt: StoredAttempt) {
  const attempts = [...readAttempts(), attempt].slice(-MAX_STORED_ATTEMPTS);
  writeJson(ATTEMPTS_KEY, attempts);
  return attempts;
}

export function clearAttemptsForProfile(profileId: string) {
  const kept = readAttempts().filter((attempt) => attempt.profileId !== profileId);
  writeJson(ATTEMPTS_KEY, kept);
  return kept;
}

/** מבנה קובץ הייצוא של תחקיר בודד — זה מה שהמדריך גורר למסך שלו */
export type AttemptExport = {
  format: 'mitzpan-attempt';
  version: 1;
  profileName: string;
  missionId: string;
  missionCode: string;
  finishedAt: number;
  /** hash פשוט לזיהוי שינוי בקובץ; **אינו** חתימה קריפטוגרפית */
  checksum: string;
  data: DebriefData;
};

/** hash מסוג FNV-1a. תפקידו לזהות עריכה מקרית, לא לספק אבטחה. */
export function checksumOf(value: unknown) {
  const text = JSON.stringify(value);
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

export function buildAttemptExport(attempt: StoredAttempt): AttemptExport {
  return {
    format: 'mitzpan-attempt',
    version: 1,
    profileName: attempt.profileName,
    missionId: attempt.missionId,
    missionCode: attempt.missionCode,
    finishedAt: attempt.finishedAt,
    checksum: checksumOf(attempt.data),
    data: attempt.data,
  };
}

export function parseAttemptExport(raw: unknown): AttemptExport | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const candidate = raw as Partial<AttemptExport>;
  if (candidate.format !== 'mitzpan-attempt' || typeof candidate.data !== 'object' || candidate.data === null) return null;
  if (typeof candidate.missionId !== 'string') return null;
  return {
    format: 'mitzpan-attempt',
    version: 1,
    profileName: typeof candidate.profileName === 'string' ? candidate.profileName : DEFAULT_PROFILE_NAME,
    missionId: candidate.missionId,
    missionCode: typeof candidate.missionCode === 'string' ? candidate.missionCode : '—',
    finishedAt: typeof candidate.finishedAt === 'number' ? candidate.finishedAt : 0,
    checksum: typeof candidate.checksum === 'string' ? candidate.checksum : '',
    data: candidate.data as DebriefData,
  };
}

/** מבנה קובץ הייצוא של פרופיל — כדי שחניך יעבור עמדה עם הכיול שלו */
export type ProfileExport = {
  format: 'mitzpan-profile';
  version: 1;
  name: string;
  progress: ProgressState;
};

export function parseProfileExport(raw: unknown): ProfileExport | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const candidate = raw as Partial<ProfileExport>;
  if (candidate.format !== 'mitzpan-profile' || typeof candidate.progress !== 'object' || candidate.progress === null) return null;
  return {
    format: 'mitzpan-profile',
    version: 1,
    name: typeof candidate.name === 'string' ? candidate.name : DEFAULT_PROFILE_NAME,
    progress: candidate.progress as ProgressState,
  };
}

/** הורדת אובייקט כקובץ JSON. עובד גם ב־Electron, שם הדפדפן שומר לתיקיית ההורדות. */
export function downloadJson(fileName: string, value: unknown) {
  const blob = new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
