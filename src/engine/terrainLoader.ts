import { WORLD_HALF_SIZE } from './coordinates';
import type { TerrainProfile } from './terrainProfile';

/**
 * צינור תוכן שטח מבוסס נתונים.
 *
 * עד כה כל העולם נגזר מפונקציה אנליטית סגורה בקוד, ולא היה שום מסלול ליצירת
 * תוכן בלי מתכנת: מדריך ניווט או מומחה תוכן לא יכול היה ליצור, לערוך או לאמת
 * שום גזרה. `docs/NAVIGATION_MAP_FORMAT.md` הגדיר סכימת JSON מלאה ורשימת
 * ולידציה בת שמונה כללים — ואף שורה מזה לא מומשה.
 *
 * כאן הגזרה היא **קובץ נתונים**: `src/content/terrains/*.json`. הטוען מאמת אותו
 * מול הסכימה, מחזיר שגיאה עם **שם השדה הכושל**, וממיר אותו ל־`TerrainProfile`
 * שממנו `createHeightField` בונה את שדה הגובה. חתימת `heightAt(x,z)` לא משתנה,
 * ולכן ארבעת הצרכנים הבלתי תלויים אינם יודעים שמשהו השתנה.
 *
 * ⚠️ בחירת אזורי האימון, ערך הנטייה המגנטית לכל אזור וסמלי המפה **לא אומתו**
 * מול מקור חיצוני — ראו docs/COURSE_CONTENT_MATRIX.md.
 */

/** גרסת הסכימה שהטוען הזה מכיר */
export const SUPPORTED_SCHEMA_VERSION = 1;

export type TerrainBounds = {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minElevation: number;
  maxElevation: number;
};

export type TerrainDefinition = {
  schemaVersion: number;
  id: string;
  name: string;
  biome: 'mountain' | 'desert' | 'forest' | 'night';
  bounds: TerrainBounds;
  north: {
    /** וקטור הצפון בעולם — חייב להיות (0,0,-1) לפי מערכת הצירים המחייבת */
    worldVector: [number, number, number];
    magneticDeclinationDegrees: number;
  };
  /**
   * שדה הגובה. `procedural` נבנה מפרמטרים; `image` נטען מקובץ PNG/WebP בן
   * 16 ביט שנוצר מ־DTM אמיתי (`scripts/build-heightfield.mjs`).
   */
  heightField:
    | { type: 'procedural'; seed: number; profile: TerrainProfile }
    | {
        type: 'image';
        src: string;
        width: number;
        height: number;
        encoding: 'normalized-16bit';
        minElevation: number;
        maxElevation: number;
        /** גבולות האריח ברשת ישראל החדשה, כדי שהנ.צ. במפה יהיה אמיתי */
        itm?: { east: number; north: number };
      };
  spawn: { x: number; z: number; heading: number };
  goal: { x: number; z: number; successRadiusMeters: number };
  impassableZones: { id: string; label: string; polygon: { x: number; z: number }[] }[];
  hostileZones: { id: string; label: string; polygon: { x: number; z: number }[] }[];
  landmarks: { id: string; x: number; z: number; mapSymbol: string; recognitionRangeMeters: number }[];
  recognitionPoints: { id: string; x: number; z: number; radius: number; kind: 'identification' | 'verification' }[];
  mapLayers: { contourIntervalMeters: number };
  sourceRef: string | null;
};

/** ממצא ולידציה אחד — **תמיד** עם שם השדה שנכשל */
export type ValidationProblem = { field: string; message: string };

/**
 * שמונת כללי הוולידציה שב־docs/NAVIGATION_MAP_FORMAT.md:131-140, אחד לאחד.
 *
 * הפונקציה אינה זורקת: היא מחזירה **רשימת ממצאים**, כדי ש־`validate:content`
 * יוכל לדווח על כל הקבצים בבת אחת ולא להיעצר בראשון.
 */
export function validateTerrainDefinition(definition: unknown): ValidationProblem[] {
  const problems: ValidationProblem[] = [];
  const add = (field: string, message: string) => problems.push({ field, message });
  if (typeof definition !== 'object' || definition === null) {
    return [{ field: '(root)', message: 'הגדרת שטח חייבת להיות אובייקט' }];
  }
  const value = definition as Partial<TerrainDefinition>;

  /* 1 — schemaVersion נתמך */
  if (value.schemaVersion !== SUPPORTED_SCHEMA_VERSION) {
    add('schemaVersion', `גרסת סכימה ${String(value.schemaVersion)} אינה נתמכת (נתמך: ${SUPPORTED_SCHEMA_VERSION})`);
  }
  if (!value.id) add('id', 'מזהה שטח חסר');
  if (!value.name) add('name', 'שם שטח חסר');

  /* 2 — גבולות חיוביים ועקביים */
  const bounds = value.bounds;
  if (!bounds) add('bounds', 'גבולות חסרים');
  else {
    if (!(bounds.maxX > bounds.minX)) add('bounds.maxX', 'maxX חייב להיות גדול מ־minX');
    if (!(bounds.maxZ > bounds.minZ)) add('bounds.maxZ', 'maxZ חייב להיות גדול מ־minZ');
    if (!(bounds.maxElevation > bounds.minElevation)) {
      add('bounds.maxElevation', 'maxElevation חייב להיות גדול מ־minElevation');
    }
    if (Math.abs((bounds.maxX - bounds.minX) - (bounds.maxZ - bounds.minZ)) > 1e-6) {
      add('bounds', 'הגזרה חייבת להיות ריבועית — המנוע והמפה מניחים צלע אחת');
    }
    if (Math.abs(bounds.maxX - WORLD_HALF_SIZE) > 1e-6 || Math.abs(bounds.minX + WORLD_HALF_SIZE) > 1e-6) {
      add('bounds.maxX', `הגבולות חייבים להתאים ל־WORLD_SIZE_METERS (±${WORLD_HALF_SIZE})`);
    }
  }

  /* 3 — start ו־goal בתוך הגבולות */
  const inside = (point: { x: number; z: number } | undefined, field: string) => {
    if (!point) { add(field, 'נקודה חסרה'); return; }
    if (!bounds) return;
    if (point.x < bounds.minX || point.x > bounds.maxX) add(`${field}.x`, 'מחוץ לגבולות הגזרה');
    if (point.z < bounds.minZ || point.z > bounds.maxZ) add(`${field}.z`, 'מחוץ לגבולות הגזרה');
  };
  inside(value.spawn, 'spawn');
  inside(value.goal, 'goal');

  /* 4 — כל פוליגון מכיל לפחות שלוש נקודות */
  ([['impassableZones', value.impassableZones], ['hostileZones', value.hostileZones]] as const).forEach(([field, zones]) => {
    (zones ?? []).forEach((zone, index) => {
      if (!zone.polygon || zone.polygon.length < 3) {
        add(`${field}[${index}].polygon`, 'פוליגון חייב לפחות שלוש נקודות');
      }
    });
  });

  /* 5 — שדה הגובה מוגדר ומידותיו תואמות */
  const heightField = value.heightField;
  if (!heightField) add('heightField', 'שדה גובה חסר');
  else if (heightField.type === 'image') {
    if (heightField.encoding !== 'normalized-16bit') add('heightField.encoding', 'קידוד לא נתמך');
    if (!(heightField.width > 0) || !(heightField.height > 0)) add('heightField.width', 'מידות שדה הגובה חייבות להיות חיוביות');
    if (heightField.width !== heightField.height) add('heightField.width', 'שדה הגובה חייב להיות ריבועי');
    if (!heightField.src) add('heightField.src', 'נתיב קובץ הגובה חסר');
    if (!(heightField.maxElevation > heightField.minElevation)) {
      add('heightField.maxElevation', 'טווח הגובה של הקובץ אינו תקין');
    }
  } else if (heightField.type === 'procedural') {
    if (!Number.isFinite(heightField.seed)) add('heightField.seed', 'seed חייב להיות מספר');
    if (!heightField.profile) add('heightField.profile', 'פרופיל שטח חסר');
  } else {
    add('heightField.type', 'סוג שדה גובה לא מוכר');
  }

  /* 6 — כל landmark מפנה לרשומה קיימת */
  (value.landmarks ?? []).forEach((landmark, index) => {
    if (!landmark.id) add(`landmarks[${index}].id`, 'מזהה עוגן חסר');
    if (!landmark.mapSymbol) add(`landmarks[${index}].mapSymbol`, 'סמל מפה חסר');
    if (!(landmark.recognitionRangeMeters > 0)) add(`landmarks[${index}].recognitionRangeMeters`, 'טווח זיהוי חייב להיות חיובי');
  });
  (value.recognitionPoints ?? []).forEach((point, index) => {
    if (!(point.radius > 0)) add(`recognitionPoints[${index}].radius`, 'רדיוס חייב להיות חיובי');
    if (point.kind !== 'identification' && point.kind !== 'verification') {
      add(`recognitionPoints[${index}].kind`, "סוג נקודה חייב להיות 'identification' או 'verification'");
    }
  });

  /* 7 — רדיוס הצלחה חיובי */
  if (value.goal && !(value.goal.successRadiusMeters > 0)) {
    add('goal.successRadiusMeters', 'רדיוס ההצלחה חייב להיות חיובי');
  }

  /* 8 — סטייה מגנטית בטווח [-30,30] */
  const declination = value.north?.magneticDeclinationDegrees;
  if (declination === undefined) add('north.magneticDeclinationDegrees', 'הפרש צפונים חסר');
  else if (declination < -30 || declination > 30) {
    add('north.magneticDeclinationDegrees', `הפרש צפונים ${declination}° מחוץ לטווח [-30,30]`);
  }
  const vector = value.north?.worldVector;
  if (!vector || vector[0] !== 0 || vector[1] !== 0 || vector[2] !== -1) {
    add('north.worldVector', 'וקטור הצפון חייב להיות [0,0,-1] לפי מערכת הצירים המחייבת');
  }

  if (value.mapLayers && !(value.mapLayers.contourIntervalMeters > 0)) {
    add('mapLayers.contourIntervalMeters', 'מרווח קווי הגובה חייב להיות חיובי');
  }

  return problems;
}

/** ממיר הגדרת שטח מאומתת לפרופיל שממנו נבנה שדה הגובה */
export function terrainProfileFromDefinition(definition: TerrainDefinition): TerrainProfile {
  if (definition.heightField.type !== 'procedural') {
    throw new Error(`שדה גובה מסוג '${definition.heightField.type}' עדיין אינו נטען בזמן ריצה — ראו scripts/build-heightfield.mjs`);
  }
  return {
    ...definition.heightField.profile,
    id: definition.id,
    label: definition.name,
    seed: definition.heightField.seed,
    heightRange: [definition.bounds.minElevation, definition.bounds.maxElevation],
  };
}
