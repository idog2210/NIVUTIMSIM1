import { WORLD_HALF_SIZE } from './coordinates';
import {
  channelDistance,
  currentTerrainProfile,
  forestMask,
  northness,
  rockExposure,
  seededRandom,
  terrainHeight,
  terrainSlopeDegrees,
} from './terrain';

/**
 * תכנון פיזור העצים.
 *
 * **הפיזור אינו רעש אחיד אלא אקולוגיה.** קודם לכן 470 עצים פוזרו על כל הגזרה
 * במסכה שכ־70% מהשטח עבר אותה, עם איבר `random()` שמרח את הגבול לרצועה מקרית
 * ברוחב מאות מטרים — ולכן לא היה בעולם שום **קו יער**, הגבול הליניארי החד ביותר
 * שקיים בשטח אמיתי ואחת מנקודות הציון החזקות בניווט. כאן ההצבה נשענת על ארבעה
 * גורמים שאפשר לקרוא מהם מידע: מסכת יער רציפה עם מעבר חד, אספקט (מדרון פונה־צפון
 * לח ומיוער), קרבה לקו ניקוז, וחשיפת סלע ששוללת צמחייה.
 *
 * ⚠️ ההנחה שמדרון צפוני מיוער ומדרון דרומי חשוף נלמדת בקורס כמחוון צפון לא
 * אומתה מול חומר הקורס — ראו docs/COURSE_CONTENT_MATRIX.md.
 */
export type TreeSpecies = 'pine' | 'oak';

export type TreePlacement = {
  x: number;
  z: number;
  groundHeight: number;
  size: number;
  yaw: number;
  species: TreeSpecies;
  /** ערכי רעש לגוון, כדי שהפיזור יישאר דטרמיניסטי בלי לקרוא ל־RNG במנוע */
  trunkTint: number;
  crownHue: number;
  crownSaturation: number;
  crownLightness: number;
  widthJitterX: number;
  widthJitterZ: number;
  /** true לעצים שהוצבו במפורש לאורך קו הניקוז */
  riparian: boolean;
  /** עץ בודד גדול שמשמש עוגן נקודה */
  landmarkTree: boolean;
};

/**
 * מספר העצים בפיזור הכללי.
 *
 * הגזרה גדלה פי תשעה (1 קמ״ר → 9 קמ״ר) ולכן המספר גדל, אך **לא** פי תשעה: עם
 * חלוקה לתאים ו־LOD רק היער שבשדה הראייה מרונדר, ו־3,400 עצים על 9 קמ״ר נותנים
 * צפיפות חורש דומה לזו שנמדדה קודם על הגזרה הקטנה.
 */
export const GENERAL_TREE_COUNT = 3400;

/** מספר העצים בשדרה שלאורך קווי הניקוז */
export const RIPARIAN_TREE_COUNT = 900;

/** חצי הרוחב של השדרה הריפריאנית, במטרים */
export const RIPARIAN_HALF_WIDTH = 16;

/** שיפוע מרבי להצבת עץ, במעלות */
const MAX_TREE_SLOPE_DEGREES = 29;

/** גדות הערוץ תלולות יותר, ושם דווקא עומדים העצים */
const MAX_RIPARIAN_SLOPE_DEGREES = 34;

/** חשיפת סלע שמעליה אין קרקע שתחזיק עץ */
export const MAX_TREE_ROCK_EXPOSURE = 0.35;

/** מרחק שבתוכו קרבת קו הניקוז מעלה את סיכויי ההצבה */
const RIPARIAN_INFLUENCE_METERS = 40;

/** מספר עצי העוגן — פרטים בודדים גדולים על קווי רכס */
export const LANDMARK_TREE_COUNT = 6;

function makePlacement(
  random: () => number,
  x: number,
  z: number,
  riparian: boolean,
  species: TreeSpecies,
  landmarkTree = false,
): TreePlacement {
  const size = landmarkTree ? 1.55 + random() * 0.3 : 0.68 + random() * 0.66;
  return {
    x,
    z,
    groundHeight: terrainHeight(x, z),
    size,
    yaw: random() * Math.PI * 2,
    species,
    trunkTint: random(),
    crownHue: random(),
    crownSaturation: random(),
    crownLightness: random(),
    widthJitterX: 0.88 + random() * 0.17,
    widthJitterZ: 0.88 + random() * 0.17,
    riparian,
    landmarkTree,
  };
}

/**
 * הסתברות ההצבה בנקודה, 0..1.
 *
 * מיוצאת כדי ששכבת המפה תוכל לצייר **בדיוק** את אותו כתם יער שהמנוע מציב בשטח —
 * לפני כן המפה שיערה את הסף מתוך נוסחת ההצבה ושתי השכבות נפרדו.
 */
export function treeDensityAt(x: number, z: number) {
  const profile = currentTerrainProfile();
  const slope = terrainSlopeDegrees(x, z);
  if (slope > MAX_TREE_SLOPE_DEGREES) return 0;
  const height = terrainHeight(x, z);
  if (height > profile.vegetation.treeLineMeters) return 0;
  if (rockExposure(x, z, slope) > MAX_TREE_ROCK_EXPOSURE) return 0;
  const mask = forestMask(x, z);
  if (mask <= 0) return 0;
  // מדרון פונה־צפון לח, ולכן מיוער כפליים ממדרון פונה־דרום באותה מסכה.
  // המקדם כויל מדידה: ב־0.6 נמדד יחס 1.37:1 בין מדרון פונה־צפון לפונה־דרום,
  // מתחת ל־1.8:1 שהמשימה דורשת; ב־1.0 היחס הנמדד עומד בדרישה.
  const aspect = Math.max(0, 1 + 1.0 * northness(x, z));
  const distance = channelDistance(x, z);
  const riparian = Number.isFinite(distance) && distance < RIPARIAN_INFLUENCE_METERS
    ? 1 + 0.6 * (1 - distance / RIPARIAN_INFLUENCE_METERS)
    : 1;
  return Math.max(0, Math.min(1, mask * aspect * riparian * profile.vegetation.treeDensity));
}

export function planTrees(
  generalCount = GENERAL_TREE_COUNT,
  riparianCount = RIPARIAN_TREE_COUNT,
  landmarkCount = LANDMARK_TREE_COUNT,
): TreePlacement[] {
  const profile = currentTerrainProfile();
  const random = seededRandom(profile.seed ^ 14927);
  const placements: TreePlacement[] = [];
  const span = WORLD_HALF_SIZE * 2 * 0.97;

  let attempts = 0;
  while (placements.length < generalCount && attempts < generalCount * 25) {
    attempts += 1;
    const x = (random() - 0.5) * span;
    const z = (random() - 0.5) * span;
    if (random() > treeDensityAt(x, z)) continue;
    // אלון מצוי בין האורנים: מין שני נותן לצללית היער גיוון שאפשר לזהות לפיו.
    const species: TreeSpecies = random() < 0.26 ? 'oak' : 'pine';
    placements.push(makePlacement(random, x, z, false, species));
  }

  /*
   * שדרה ריפריאנית: לאורך קווי הניקוז יש מים, ולכן שם עומדים העצים. מעבר ייעודי
   * ולא רק הטיה סטטיסטית — זה מה שמייצר **שדרה רציפה** שאפשר לעקוב אחריה, ולא
   * ריכוז שנראה כמו מקריות.
   */
  const riparianRandom = seededRandom(profile.seed ^ 90731);
  let riparianAttempts = 0;
  while (placements.length < generalCount + riparianCount && riparianAttempts < riparianCount * 25) {
    riparianAttempts += 1;
    const x = (riparianRandom() - 0.5) * span;
    const z = (riparianRandom() - 0.5) * span;
    const distance = channelDistance(x, z);
    if (!Number.isFinite(distance) || distance > RIPARIAN_HALF_WIDTH) continue;
    if (terrainSlopeDegrees(x, z) > MAX_RIPARIAN_SLOPE_DEGREES) continue;
    if (terrainHeight(x, z) > profile.vegetation.treeLineMeters) continue;
    placements.push(makePlacement(riparianRandom, x, z, true, 'oak'));
  }

  /*
   * עצי עוגן: פרטים בודדים וגדולים על שטח פתוח וגבוה. «עץ בודד על הרכס» הוא אחד
   * מפרטי הציון הנקודתיים הנפוצים בסיפור דרך, והוא קיים רק אם הוא באמת בודד.
   */
  const landmarkRandom = seededRandom(profile.seed ^ 55217);
  let landmarkAttempts = 0;
  const landmarks: TreePlacement[] = [];
  while (landmarks.length < landmarkCount && landmarkAttempts < landmarkCount * 4000) {
    landmarkAttempts += 1;
    const x = (landmarkRandom() - 0.5) * span * 0.8;
    const z = (landmarkRandom() - 0.5) * span * 0.8;
    const slope = terrainSlopeDegrees(x, z);
    if (slope > 18) continue;
    if (forestMask(x, z) > 0.08) continue;
    if (rockExposure(x, z, slope) > 0.3) continue;
    if (placements.some((tree) => Math.hypot(tree.x - x, tree.z - z) < 90)) continue;
    if (landmarks.some((tree) => Math.hypot(tree.x - x, tree.z - z) < 400)) continue;
    landmarks.push(makePlacement(landmarkRandom, x, z, false, 'oak', true));
  }

  return [...placements, ...landmarks];
}
