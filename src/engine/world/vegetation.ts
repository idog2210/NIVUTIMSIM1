import * as THREE from 'three';
import { WORLD_HALF_SIZE } from '../coordinates';
import { TILE_INSET, foliageAtlas, type FoliageKind } from '../render/foliage';
import { measureMeanLinearLuminance } from '../render/textureStats';
import {
  channelDistance,
  currentTerrainProfile,
  fbm,
  rockExposure,
  seededRandom,
  terrainHeight,
  terrainRelief,
  terrainSlopeDegrees,
} from '../terrain';
import { GENERAL_TREE_COUNT, LANDMARK_TREE_COUNT, RIPARIAN_TREE_COUNT, planTrees } from '../vegetation';
import { buildChunkedInstances } from './chunking';
import { registerColliders } from './colliders';
import type { WorldContext } from './context';
import { buildLocalScatter } from './detailScatter';
import { addSwayAttribute, createWind, type Wind } from './wind';

/** רוחב הרצועה סביב ציר הניקוז שבה ריכוז השיחים מוכפל, במטרים */
const BUSH_WADI_BAND_METERS = 24;

/** שיפוע מרבי לשיח — אותו סינון שהיה לעשב, ושלא היה לשיחים כלל */
const MAX_BUSH_SLOPE_DEGREES = 33;

/**
 * שערי המרחק לפי סוג הצמחייה, במטרים.
 *
 * ⚠️ ערכי מימוש. נבחרו כך שאף פרט שמשמש לניווט לא ייעלם בטווח שבו החניך אמור
 * לזהות אותו: עצים וקו יער נשארים גלויים תמיד, ורק כיסוי הקרקע נחתך.
 */
export const GRASS_HIDE_DISTANCE_METERS = 85;
export const BUSH_HIDE_DISTANCE_METERS = 230;

/**
 * צלע תא הפיזור המקומי של העשב, וצפיפות האלומות למ״ר.
 *
 * ‏1.15 אלומות למ״ר היא צפיפות של מדרון עשבי דליל — אלומה לכל 0.87 מ״ר. בתוך
 * החלון של 85 מ׳ אלה כ־26 אלף אלומות, מול 13 שהפיזור הגלובלי הקודם הצליח להעמיד
 * שם. התא של 22 מ׳ הוא פשרה בין קריאות ציור (תא גדול = פחות) לבין עלות בנייה
 * מחדש בהליכה (תא קטן = פחות).
 */
export const GRASS_CELL_METERS = 22;
export const GRASS_PER_SQUARE_METRE = 1.15;

/**
 * אלבדו היעד של קליפת העץ.
 *
 * צילום קליפת האורן הוא כהה — כ־0.11 ליניארי — וכשהוא מוכפל בגוון המופע הגזע
 * יוצא כמעט שחור, וכל עץ בגזרה נקרא כמוט פחם מתחת לצמרת ירוקה. קליפת אורן
 * ירושלים אמיתית היא חומה־אפורה בהירה יחסית. הנרמול כאן זהה לזה של הקרקע ושל
 * הסלעים: הצילום נושא את הפירוט, והערך הזה קובע כמה אור מוחזר בפועל.
 */
export const TRUNK_ALBEDO_TARGET = 0.17;

/**
 * ארבעת הדורים (whorls) של צמרת האורן: גובה, רדיוס והטיית הענפים.
 *
 * צמרת שנבנתה כגוף סיבוב אטום עלתה 504 משולשים לעץ — כ־237K משולשים לכל היער,
 * שהם כ־63% מכלל המשולשים בסצנה, כולם מושקעים בגושים ירוקים אטומים ללא צללית
 * מזוהה. עבור סימולטור ניווט זו אינה בעיה אסתטית: «קצה החורש» ו«עץ בודד בולט»
 * הם עוגני ניווט, ואי אפשר לזהות אותם לפי צללית של גוש חלק.
 */
const CROWN_WHORLS = [
  { y: 2.6, radius: 4.3, cards: 7, tiltDegrees: 34 },
  { y: 4.9, radius: 4.4, cards: 7, tiltDegrees: 28 },
  { y: 7.1, radius: 4.0, cards: 6, tiltDegrees: 23 },
  { y: 9.2, radius: 3.3, cards: 6, tiltDegrees: 18 },
  { y: 11.2, radius: 2.4, cards: 5, tiltDegrees: 13 },
] as const;

/**
 * צמרת אלון: נמוכה, רחבה וכיפתית — צללית שונה לחלוטין מהאורן המחטני.
 *
 * מין שני אינו קישוט: «חורש אלונים» מול «חורש אורנים» הוא הבחנה שנעשית מרחוק
 * לפי צללית, והיא מה שהופך כתם יער לפרט שאפשר לנקוב בשמו בסיפור דרך.
 */
const OAK_WHORLS = [
  { y: 2.5, radius: 4.6, cards: 8, tiltDegrees: 24 },
  { y: 4.2, radius: 5.0, cards: 8, tiltDegrees: 15 },
  { y: 5.9, radius: 4.0, cards: 6, tiltDegrees: 8 },
  { y: 7.2, radius: 2.4, cards: 4, tiltDegrees: 4 },
] as const;

/**
 * יחס הכרטיס לרדיוס הדור.
 *
 * **הוקטן ביותר מפי שניים, ומספר הכרטיסים הוכפל.** כרטיס אחד ברוחב 8.8 מ׳ נשא
 * עליו ענף מצויר אחד, ולכן כל עלה שעליו יצא בקוטר של מטר: מקרוב הצמרת נקראה
 * כשיח פלסטיק ענק ולא כעץ. כרטיס של ~3.7 מ׳ נושא ענף בקנה מידה אמיתי, ורק צפיפות
 * גבוהה של כרטיסים כאלה מרכיבה צמרת. המחיר הוא 56 משולשים לעץ ברמת הפירוט
 * המלאה במקום 34 — והיא בשימוש רק עד 60 מ׳, כלומר על עשרות עצים ולא על אלפים.
 */
const CARD_WIDTH_TO_RADIUS = 1.05;
const CARD_HEIGHT_TO_RADIUS = 0.95;

/** כמה רחוק ממרכז הגזע יושב מרכז הכרטיס, ביחס לרדיוס הדור */
const CARD_SPREAD_RATIO = 0.5;

/** מספר הכרטיסים ברמת הפירוט המלאה — 17, בטווח 14–18 שהמשימה מגדירה */
export const CROWN_CARD_COUNT = CROWN_WHORLS.reduce((sum, whorl) => sum + whorl.cards, 0);

/** שערי המרחק בין שלוש רמות הפירוט של הצמרת, במטרים */
export const CROWN_LOD_NEAR_METERS = 60;
export const CROWN_LOD_FAR_METERS = 180;

/**
 * גובה מרכז הצמרת לכל מין — ממנו נגזרים הנורמלים הרדיאליים.
 *
 * **זה מה שהופך ערימת כרטיסים שטוחים לנפח.** נורמל של כרטיס מצביע בניצב למישורו,
 * ולכן חצי מהכרטיסים בצמרת פונים מהשמש והחצי השני אליה: הצמרת מהבהבת בין בהיר
 * לכהה עם כל סיבוב מצלמה ואינה נקראת כגוף אחד. נורמל שמצביע החוצה ממרכז הצמרת
 * מאיר אותה כמו כדור — הצד המואר בהיר, הצד הנגדי בצל, והמעבר ביניהם רציף.
 */
const CROWN_CENTRE_Y: Record<'pine' | 'oak', number> = { pine: 7.4, oak: 4.8 };

/** כמה מהנורמל מגיע מהכיוון הרדיאלי ולא ממישור הכרטיס */
const RADIAL_NORMAL_WEIGHT = 0.78;

/**
 * מקדם גובה הגזע לכל מין.
 *
 * גזע אחיד לשני המינים הותיר מעל כל אלון ארבעה מטרים של עמוד חשוף: צמרת האלון
 * נגמרת ב־7.2 מ׳ בעוד הגזע נמשך ל־11.6. אלון מצוי אינו נראה כך — הוא גזע קצר
 * ועבה שמתפצל נמוך, וזו חלק מהצללית שלפיה מבדילים אותו מאורן מרחוק.
 *
 * המקדמים נמוכים מספיק כדי שהגזע יסתיים **בתוך** הצמרת גם במתיחה האנכית הקטנה
 * ביותר שהתנוחה מגרילה. גזע שבולט מעל העלווה הוא הפרט שהכי מסגיר גיאומטריה
 * מורכבת: בעץ אמיתי הציר נבלע בענפים הרבה לפני קצהו.
 */
const TRUNK_HEIGHT_SCALE: Record<'pine' | 'oak', number> = { pine: 0.86, oak: 0.52 };

/**
 * תנוחת העץ — הטיה ומתיחת צמרת, נגזרות ממיקומו.
 *
 * **בלי זה כל עץ הוא אותו עץ בסיבוב אחר.** הגיאומטריה משותפת לכל המופעים, ולכן
 * כל מה שמבדיל ביניהם הוא מטריצת המופע; סיבוב סביב הציר האנכי בלבד משאיר את
 * הצללית זהה לחלוטין מכל כיוון. שני עצים אמיתיים אינם חולקים לא זווית גזע ולא
 * יחס רוחב־גובה של צמרת, ושתי דרגות החופש האלה עולות אפס: הן נכנסות לאותה מטריצה
 * שנכתבת ממילא.
 *
 * הערכים נגזרים מ**מיקום** ולא מ־RNG רץ, כדי שאותו עץ ייראה זהה בכל כניסה
 * למשימה, ואינם נלקחים משדות הגוון של TreePlacement כדי שצורה וצבע לא יהיו
 * מתואמים — עץ רחב שהוא גם תמיד בהיר יותר נקרא כדפוס.
 */
export const MAX_TREE_LEAN_DEGREES = 6.5;

function treePose(x: number, z: number) {
  const leanAmount = hash01(x, z, 0x1f83);
  const leanAxis = hash01(x, z, 0x51ab) * Math.PI * 2;
  return {
    leanAngle: ((leanAmount - 0.5) * 2 * MAX_TREE_LEAN_DEGREES * Math.PI) / 180,
    leanAxis,
    // צמרת רחבה ונמוכה מול צרה וגבוהה — הציר שהעין קוראת ראשונה בצללית
    crownSpread: 0.82 + hash01(x, z, 0x7c19) * 0.46,
    crownRise: 0.94 + hash01(x, z, 0x2d47) * 0.32,
  };
}

/** hash דטרמיניסטי מקואורדינטה — אותה תנוחה בכל הרצה */
function hash01(x: number, z: number, salt: number) {
  let h = Math.imul(Math.round(x * 16) ^ salt, 0x85ebca6b);
  h = Math.imul(h ^ Math.round(z * 16), 0xc2b2ae35);
  h ^= h >>> 15;
  return ((h >>> 0) % 100000) / 100000;
}

/**
 * צמרת מכרטיסי alpha.
 *
 * `level` בוחר את רמת הפירוט: 'full' = כל הכרטיסים, 'reduced' ≈ 40% מהם,
 * ‎'cross'‎ = כרטיס־צלב יחיד. כל הכרטיסים ממוזגים לגיאומטריה אחת, ולכן המופע נשאר
 * InstancedMesh יחיד ולא נוסף ולו draw call אחד.
 */
export function createPineCrownGeometry(level: 'full' | 'reduced' | 'cross' = 'full', species: 'pine' | 'oak' = 'pine') {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const tiles: number[] = [];
  const occlusion: number[] = [];
  const indices: number[] = [];
  const centreY = CROWN_CENTRE_Y[species];
  const envelope = species === 'oak' ? 5.4 : 5.0;
  const crownTop = species === 'oak' ? 8.4 : 13.2;

  const addCard = (
    centre: THREE.Vector3,
    yaw: number,
    tiltDegrees: number,
    width: number,
    height: number,
    tile: number,
  ) => {
    const base = indices.length === 0 ? 0 : positions.length / 3;
    const tilt = (tiltDegrees * Math.PI) / 180;
    // הכרטיס פרוש במישור הרוחב־אורך, מוטה כלפי מטה ומסובב סביב הגזע.
    const right = new THREE.Vector3(Math.cos(yaw), 0, Math.sin(yaw));
    const forward = new THREE.Vector3(-Math.sin(yaw), 0, Math.cos(yaw));
    const up = new THREE.Vector3(0, Math.cos(tilt), 0).addScaledVector(forward, Math.sin(tilt));
    const cardNormal = new THREE.Vector3().crossVectors(right, up).normalize();
    const halfWidth = width / 2;
    const halfHeight = height / 2;
    const corners: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    const radial = new THREE.Vector3();
    corners.forEach(([sx, sy], corner) => {
      const point = centre.clone()
        .addScaledVector(right, sx * halfWidth)
        .addScaledVector(up, sy * halfHeight);
      positions.push(point.x, point.y, point.z);
      radial.set(point.x, point.y - centreY, point.z);
      if (radial.lengthSq() < 1e-6) radial.copy(cardNormal);

      /*
       * האפלת חלל (AO) שנצרבת לגיאומטריה.
       *
       * **זה מה שמונע מהצמרת להיראות כענן שטוח של עלים.** בעץ אמיתי האור מגיע
       * מבחוץ פנימה: העלים בהיקף מוארים, ופנים הצמרת — שחסום על ידם — כהה
       * במידה ניכרת. מנוע בזמן אמת אינו יכול לחשב את זה, אבל **הצורה ידועה
       * מראש**: כרטיס שיושב קרוב לציר חסום, וכרטיס בהיקף חשוף. הצריבה עולה
       * מאפיין אחד לקודקוד ואפס עבודה בזמן ריצה, והיא גם מה שנותן לצמרת עומק
       * כשהשמש נמוכה ואין עליה כמעט אור ישיר.
       */
      const reach = Math.min(1, radial.length() / envelope);
      const rise = Math.min(1, Math.max(0, point.y / crownTop));
      occlusion.push(THREE.MathUtils.lerp(0.42, 1.0, reach ** 0.8) * THREE.MathUtils.lerp(0.74, 1.0, rise));

      radial.normalize().multiplyScalar(RADIAL_NORMAL_WEIGHT)
        .addScaledVector(cardNormal, 1 - RADIAL_NORMAL_WEIGHT)
        .normalize();
      normals.push(radial.x, radial.y, radial.z);
      uvs.push(corner === 0 || corner === 3 ? 0 : 1, corner < 2 ? 0 : 1);
      tiles.push(tile);
    });
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };

  if (level === 'cross') {
    // כרטיס־צלב: שני מישורים אנכיים מוצלבים, 4 משולשים בסך הכול. מעבר ל־180 מ׳
    // אורן תופס פחות מ־40 פיקסלים ואין שום פרט שאפשר לקרוא ממנו.
    for (let i = 0; i < 2; i += 1) {
      if (species === 'oak') addCard(new THREE.Vector3(0, 5.0, 0), (i * Math.PI) / 2, 90, 8.4, 7.6, i);
      else addCard(new THREE.Vector3(0, 8.4, 0), (i * Math.PI) / 2, 90, 6.6, 11.4, i);
    }
  } else {
    const source: readonly { y: number; radius: number; cards: number; tiltDegrees: number }[] =
      species === 'oak' ? OAK_WHORLS : CROWN_WHORLS;
    const whorls = level === 'full'
      ? source.map((whorl) => whorl)
      : source.map((whorl) => ({ ...whorl, cards: Math.max(1, Math.round(whorl.cards * 0.66)) }));
    let cardIndex = 0;
    whorls.forEach((whorl, whorlIndex) => {
      for (let card = 0; card < whorl.cards; card += 1) {
        // זווית לא־אחידה בין הכרטיסים: פיזור אחיד היה מייצר כוכב סימטרי במקום
        // צללית מחטנית.
        const yaw = (card / whorl.cards) * Math.PI * 2
          + whorlIndex * 0.73
          + Math.sin(cardIndex * 2.39) * 0.42;
        /*
         * הכרטיסים אינם יושבים על טבעת אחת. סינוס על אינדקס רץ נותן פיזור
         * דטרמיניסטי — אותה צמרת בכל הרצה — ברדיוס ובגובה, וזה מה שמונע את
         * הקריאה של «טבעות כרטיסים» שסידור על מעגל מדויק מייצר.
         */
        const spread = whorl.radius * CARD_SPREAD_RATIO * (0.72 + Math.abs(Math.sin(cardIndex * 1.71)) * 0.55);
        const lift = Math.sin(cardIndex * 3.11) * whorl.radius * 0.16;
        const centre = new THREE.Vector3(Math.cos(yaw) * spread, whorl.y + lift, Math.sin(yaw) * spread);
        addCard(
          centre,
          yaw,
          whorl.tiltDegrees,
          whorl.radius * CARD_WIDTH_TO_RADIUS,
          whorl.radius * CARD_HEIGHT_TO_RADIUS,
          /*
           * אריח אחר לכל כרטיס, בקפיצה שאינה מתחלקת במספר האריחים.
           *
           * הקצאה רצה (0,1,2,0,1,2…) הייתה נותנת לכל דור בצמרת את אותו רצף
           * ענפים, וזה נקרא כסדר. קפיצה של חמישה על תשעה אריחים עוברת על כולם
           * לפני שהיא חוזרת, ומייצרת רצף שנראה אקראי בלי שיהיה כזה.
           */
          cardIndex * 5,
        );
        cardIndex += 1;
      }
    });

    /*
     * כרטיסי ליבה — על הציר עצמו.
     *
     * הכרטיסים בדורות יושבים במרחק מהגזע, ובסיס הענף המצויר עליהם הוא החלק הדליל
     * שלו. התוצאה היא שדווקא **מרכז הצמרת** הוא החלק השקוף ביותר שלה, והגזע נראה
     * דרכו לכל אורכו — מה שהופך עץ למוט עם שיח סביבו. שלושה־ארבעה כרטיסים על
     * הציר סוגרים את החור בשמונה משולשים.
     */
    whorls.slice(1).forEach((whorl, index) => {
      addCard(
        new THREE.Vector3(0, whorl.y, 0),
        index * 1.94,
        whorl.tiltDegrees * 0.4,
        whorl.radius * 0.9,
        whorl.radius * 1.15,
        cardIndex * 5 + 2,
      );
      cardIndex += 1;
    });
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('aCardTile', new THREE.Float32BufferAttribute(tiles, 1));
  geometry.setAttribute('aOcclusion', new THREE.Float32BufferAttribute(occlusion, 1));
  geometry.setIndex(indices);
  // הרוח מתחזקת עם הגובה ועם המרחק מהציר — קצה ענף נע, המפגש עם הגזע לא.
  addSwayAttribute(geometry, (x, y, z) => {
    const height = Math.min(1, Math.max(0, y / 13));
    const reach = Math.min(1, Math.hypot(x, z) / 5);
    return Math.min(1, height * 0.55 + reach * 0.55);
  });
  geometry.computeBoundingSphere();
  return geometry;
}

/** מספר המשולשים בצמרת ברמת פירוט נתונה — נמדד ישירות מהגיאומטריה */
export function crownTriangleCount(level: 'full' | 'reduced' | 'cross' = 'full') {
  const geometry = createPineCrownGeometry(level);
  const count = (geometry.getIndex()?.count ?? 0) / 3;
  geometry.dispose();
  return count;
}

/** מספר הפאות סביב הגזע ומספר הטבעות לגובהו */
export const TRUNK_RADIAL_SEGMENTS = 8;
/**
 * מכפיל הרדיוס לכל טבעת — **צורה** ולא התחדדות.
 *
 * ההתחדדות עצמה נגזרת ליניארית מ־baseRadius ל־topRadius; מה שהפרופיל מוסיף הוא
 * ההתרחבות בבסיס ו«המותן» הקל מעליה, שהם מה שמבדיל גזע מחרוט.
 */
/** רדיוס בסיס הגזע הנומינלי (לפני קנה־מידה של המופע), במטרים — הפרמטר שמועבר ל-createTrunkGeometry */
export const TRUNK_BASE_RADIUS_METERS = 0.4;
/** מכפיל ההתרחבות של שלוחות השורש בבסיס הגזע — TRUNK_PROFILE[0].radius */
export const TRUNK_BASE_FLARE = 1.34;

const TRUNK_PROFILE = [
  { t: 0, radius: TRUNK_BASE_FLARE },
  { t: 0.05, radius: 1.05 },
  { t: 0.18, radius: 0.97 },
  { t: 0.4, radius: 1.0 },
  { t: 0.62, radius: 1.02 },
  { t: 0.82, radius: 1.0 },
  { t: 1, radius: 1.0 },
];

/**
 * גזע מכופף עם בסיס לא־עגול.
 *
 * ‏`LatheGeometry` היא **גוף סיבוב**, ולכן כל גזע שנבנה ממנה הוא בהכרח ישר לחלוטין
 * וחתכו מעגל מושלם. משני המאפיינים האלה העין קוראת «עמוד» ולא «עץ», והם הפרט
 * הבולט ביותר שנשאר אחרי שהצמרת תוקנה.
 *
 * כאן הגזע נבנה מטבעות מוערמות, ולשתיהן יש מענה:
 *
 * 1. **כיפוף.** מרכז כל טבעת מוסט הצידה לאורך עקומה רכה. גזע שגדל אל האור אינו
 *    אנך, וסטייה של עשרות סנטימטרים לאורך שנים־עשר מטר היא ההבדל בין עץ לתורן.
 * 2. **בסיס לא־עגול.** הרדיוס משתנה בין הפאות, חזק בבסיס ודועך כלפי מעלה — אלה
 *    שלוחות השורש, ובהן הגזע נפגש עם הקרקע בקו משונן במקום בעיגול.
 *
 * המחיר הוא 96 משולשים במקום 42, על גיאומטריה **אחת** שמשותפת לכל היער.
 */
export function createTrunkGeometry(height: number, baseRadius: number, topRadius: number) {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const ringCount = TRUNK_PROFILE.length;

  TRUNK_PROFILE.forEach((station) => {
    const y = station.t * height;
    // עקומת הכיפוף: שיא באמצע הגובה, מתאפסת בבסיס ובקצה
    const bend = Math.sin(station.t * Math.PI * 0.85) * baseRadius * 1.9;
    const centreX = bend * 0.8;
    const centreZ = bend * 0.35;
    // שלוחות השורש חזקות בבסיס ונעלמות עד לשליש הגובה
    const flare = Math.max(0, 1 - station.t / 0.34);
    const radius = THREE.MathUtils.lerp(baseRadius, topRadius, station.t) * station.radius;
    for (let segment = 0; segment <= TRUNK_RADIAL_SEGMENTS; segment += 1) {
      const angle = (segment / TRUNK_RADIAL_SEGMENTS) * Math.PI * 2;
      const lobe = 1 + Math.sin(angle * 3 + 0.7) * 0.16 * flare + Math.sin(angle * 5 - 1.3) * 0.08 * flare;
      const r = radius * lobe;
      positions.push(centreX + Math.cos(angle) * r, y, centreZ + Math.sin(angle) * r);
      normals.push(Math.cos(angle), 0, Math.sin(angle));
      uvs.push(segment / TRUNK_RADIAL_SEGMENTS, station.t);
    }
  });

  for (let ring = 0; ring < ringCount - 1; ring += 1) {
    for (let segment = 0; segment < TRUNK_RADIAL_SEGMENTS; segment += 1) {
      const a = ring * (TRUNK_RADIAL_SEGMENTS + 1) + segment;
      const b = a + 1;
      const c = a + TRUNK_RADIAL_SEGMENTS + 1;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  addSwayAttribute(geometry, (_x, y) => Math.min(1, Math.max(0, y / height)) ** 2 * 0.35);
  geometry.computeBoundingSphere();
  return geometry;
}

/**
 * כרטיסים מוצלבים סביב ציר אנכי — הצורה של כל צמח נמוך.
 *
 * הנורמלים נוטים כלפי מעלה ולא בניצב למישור: אלומת עשב אינה לוח, והיא מקבלת אור
 * מהשמיים בדיוק כמו הקרקע שמסביבה. בלי ההטיה כל אלומה שנייה יוצאת כהה והשטח
 * נראה מנוקד.
 */
export function createCrossCardGeometry(planes: number, width: number, height: number, yBase = 0, upBias = 0.7) {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const tiles: number[] = [];
  const occlusion: number[] = [];
  const indices: number[] = [];
  const up = new THREE.Vector3(0, 1, 0);
  for (let plane = 0; plane < planes; plane += 1) {
    const yaw = (plane / planes) * Math.PI;
    const right = new THREE.Vector3(Math.cos(yaw), 0, Math.sin(yaw));
    const planeNormal = new THREE.Vector3(-Math.sin(yaw), 0, Math.cos(yaw));
    const normal = planeNormal.clone().multiplyScalar(1 - upBias).addScaledVector(up, upBias).normalize();
    const base = positions.length / 3;
    const corners: [number, number][] = [[-1, 0], [1, 0], [1, 1], [-1, 1]];
    corners.forEach(([sx, sy], corner) => {
      positions.push(right.x * sx * width * 0.5, yBase + sy * height, right.z * sx * width * 0.5);
      normals.push(normal.x, normal.y, normal.z);
      uvs.push(corner === 0 || corner === 3 ? 0 : 1, corner < 2 ? 0 : 1);
      // כל מישור בצלב מקבל אריח אחר, אחרת שני המישורים מציגים את אותה אלומה
      tiles.push(plane);
      // בסיס האלומה מוצל על ידי עצמה; הקצה חשוף לשמיים
      occlusion.push(THREE.MathUtils.lerp(0.6, 1.0, sy));
    });
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('aCardTile', new THREE.Float32BufferAttribute(tiles, 1));
  geometry.setAttribute('aOcclusion', new THREE.Float32BufferAttribute(occlusion, 1));
  geometry.setIndex(indices);
  addSwayAttribute(geometry, (_x, y) => Math.min(1, Math.max(0, (y - yBase) / height)));
  geometry.computeBoundingSphere();
  return geometry;
}

/**
 * הצמרת הרחוקה — שני מישורים **אנכיים** מוצלבים שעליהם מצוירת הצמרת כולה.
 *
 * הגרסה הקודמת בנתה את הרמה הזו דרך `addCard` בהטיה של 90°, ובנוסחת ההטיה זה
 * מוציא את ציר הגובה של הכרטיס אל המישור האופקי: שני הכרטיסים יצאו **שכובים**,
 * ומרחוק העץ נראה כשני קווים כהים מרחפים. כאן הכרטיסים אנכיים ופרושים על גובה
 * הצמרת בפועל, כך שהחלפת הרמה ב־180 מ׳ אינה מזיזה דבר בצללית.
 */
export function createCrownImpostorGeometry(species: 'pine' | 'oak') {
  return species === 'oak'
    ? createCrossCardGeometry(2, 10.4, 9.6, 0, 0.34)
    : createCrossCardGeometry(2, 9.6, 14.4, 0, 0.34);
}

/**
 * חומר לכרטיס צמחייה.
 *
 * ‏`alphaToCoverage` ולא שקיפות ממוינת: מיון בין עשרות אלפי מופעים אינו אפשרי,
 * ו־`alphaTest` לבדו מוחק את הצמחייה במרחק — ככל שרמת ה־mip יורדת ערך האלפא
 * הממוצע יורד מתחת לסף, והצמרות «מתקרחות» עד שנשארים גזעים בלבד. עם
 * ‏alpha‑to‑coverage‎ three מחליף את החיתוך החד ב־`smoothstep` על רוחב הנגזרת,
 * הכיסוי נשמר לאורך כל רמות ה־mip, והשוליים מקבלים החלקה מלאה מה־MSAA.
 */
export type FoliageMaterialSet = {
  material: THREE.MeshStandardMaterial;
  /**
   * חומר העומק למעבר הצל.
   *
   * three מייצרת חומר עומק אוטומטי ומעתיקה אליו את `map` ואת `alphaTest`, אבל
   * **לא** את השיידר שמחשב את קואורדינטת האטלס. בלעדיו מעבר הצל דוגם את האטלס
   * כולו בטווח 0–1 — בדיוק הבאג של אטלס ה־twig — והצל יוצא כחור עם כתמים. חומר
   * מפורש עם אותה הזרקה נותן צל שתואם לצללית שנראית בפועל.
   */
  depth: THREE.MeshDepthMaterial;
};

/**
 * חומר לכרטיס צמחייה, עם דגימת אטלס, האפלת חלל צרובה ושקיפות־אור.
 *
 * ‏`alphaToCoverage` ולא שקיפות ממוינת: מיון בין עשרות אלפי מופעים אינו אפשרי,
 * ו־`alphaTest` לבדו מוחק את הצמחייה במרחק — ככל שרמת ה־mip יורדת ערך האלפא
 * הממוצע יורד מתחת לסף, והצמרות «מתקרחות» עד שנשארים גזעים בלבד. עם
 * ‏alpha‑to‑coverage‎ three מחליף את החיתוך החד ב־`smoothstep` על רוחב הנגזרת,
 * הכיסוי נשמר לאורך כל רמות ה־mip, והשוליים מקבלים החלקה מלאה מה־MSAA.
 */
function foliageMaterial(ctx: WorldContext, kind: FoliageKind, options: {
  alphaTest: number;
  roughness?: number;
  /** עוצמת האור שעובר דרך העלה. 0 מבטל אותה — נכון לגזע ולעצמים אטומים. */
  translucency?: number;
}): FoliageMaterialSet {
  const atlas = foliageAtlas(kind, ctx.textures.maxAnisotropy);
  const uniforms = {
    uTilesPerRow: { value: atlas.tilesPerRow },
    uTileCount: { value: atlas.tileCount },
    uTileInset: { value: TILE_INSET },
    uTranslucency: { value: options.translucency ?? 0.34 },
  };

  /*
   * חישוב קואורדינטת האטלס.
   *
   * `aCardTile` הוא האריח שהכרטיס הזה מציג, ו־`aTileShift` — שנגזר מ**מיקום
   * המופע** ולא ממאפיין נוסף — מסובב את כל ההקצאה של העץ. הגזירה ממטריצת המופע
   * היא מה שמאפשר את כל זה בלי לגעת בשכבת ה־instancing: `instanceMatrix[3].xz`
   * קבוע לכל קודקודי המופע, ולכן הוא מזהה עץ ולא קודקוד.
   */
  const uvChunk = /* glsl */ `
    attribute float aCardTile;
    uniform float uTilesPerRow;
    uniform float uTileCount;
    uniform float uTileInset;

    vec2 mzAtlasUv( vec2 local ) {
      vec2 origin = vec2( 0.0 );
      #ifdef USE_INSTANCING
        origin = instanceMatrix[ 3 ].xz;
      #endif
      float shift = floor( fract( sin( dot( floor( origin ), vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ) * uTileCount );
      float tile = mod( aCardTile + shift, uTileCount );
      float column = mod( tile, uTilesPerRow );
      float row = floor( tile / uTilesPerRow );
      vec2 inset = mix( vec2( uTileInset ), vec2( 1.0 - uTileInset ), local );
      return ( vec2( column, row ) + inset ) / uTilesPerRow;
    }
  `;

  const injectUv = (shader: { vertexShader: string; uniforms: Record<string, unknown> }) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${uvChunk}`)
      .replace('#include <uv_vertex>', 'vMapUv = mzAtlasUv( uv );');
  };

  const material = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    map: atlas.texture,
    alphaTest: options.alphaTest,
    alphaToCoverage: true,
    transparent: false,
    side: THREE.DoubleSide,
    shadowSide: THREE.DoubleSide,
    roughness: options.roughness ?? 0.88,
    metalness: 0,
  });

  material.onBeforeCompile = (shader) => {
    injectUv(shader);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float aOcclusion;
        varying float vOcclusion;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vOcclusion = aOcclusion;`);

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying float vOcclusion;
        uniform float uTranslucency;`)
      // ההאפלה מוחלת על האלבדו: היא מתארת כמה אור בכלל מגיע אל העלה הזה.
      .replace('#include <color_fragment>', `#include <color_fragment>
        diffuseColor.rgb *= vOcclusion;`)
      /*
       * שקיפות־אור (‏translucency‎).
       *
       * **הרמז החזק ביותר שמבדיל עלה מפיסת קרטון.** עלה דק מעביר אור, ולכן צמרת
       * שנצפית כשהשמש מאחוריה **זוהרת** במקום להיות צללית שחורה. הנוסחה כאן היא
       * אונה צרה סביב הכיוון ההפוך לשמש: היא דולקת רק כשמסתכלים לעבר השמש, וזהו
       * בדיוק המצב שבו העין מצפה לראות את האפקט.
       */
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        #if ( NUM_DIR_LIGHTS > 0 )
          vec3 mzViewDir = normalize( vViewPosition );
          #pragma unroll_loop_start
          for ( int i = 0; i < NUM_DIR_LIGHTS; i ++ ) {
            float mzBack = max( 0.0, dot( mzViewDir, -directionalLights[ i ].direction ) );
            reflectedLight.directDiffuse += directionalLights[ i ].color
              * pow( mzBack, 3.0 ) * uTranslucency * diffuseColor.rgb;
          }
          #pragma unroll_loop_end
        #endif`);
  };

  const depth = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    map: atlas.texture,
    alphaTest: options.alphaTest,
    side: THREE.DoubleSide,
  });
  depth.onBeforeCompile = injectUv;

  ctx.registry.add(atlas.texture, material, depth);
  return { material, depth };
}

export function buildVegetation(ctx: WorldContext) {
  const wind = createWind(ctx);
  buildTrees(ctx, wind);
  buildGroundCover(ctx, wind);
}

function buildTrees(ctx: WorldContext, wind: Wind) {
  // הפיזור מתוכנן במודול נפרד, כך שבדיקת הקבלה של השדרה הריפריאנית מודדת את
  // אותן נקודות שהמנוע מציב בפועל.
  const placements = planTrees(
    ctx.scaledCount(GENERAL_TREE_COUNT),
    ctx.scaledCount(RIPARIAN_TREE_COUNT),
    LANDMARK_TREE_COUNT,
  );
  const barkPath = './assets/textures/pine/bark-albedo.jpg';
  const trunkMaterial = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.94,
    map: ctx.textures.load(barkPath, 2, 3.5, true),
    normalMap: ctx.textures.load('./assets/textures/pine/bark-normal.jpg', 2, 3.5),
    roughnessMap: ctx.textures.load('./assets/textures/pine/bark-roughness.jpg', 2, 3.5),
    normalScale: new THREE.Vector2(0.74, 0.74),
  });
  ctx.textures.whenLoaded(barkPath, (texture) => {
    trunkMaterial.color.setScalar(TRUNK_ALBEDO_TARGET / measureMeanLinearLuminance(texture));
  });
  // הגזע נע מעט בלבד — עץ שגזעו מתנופף נקרא כגומי.
  wind.apply(trunkMaterial, 0.09);

  /** כמה מהרדיוס הגיאומטרי של בסיס הגזע נחשב לרדיוס ההתנגשות שלו. ⚠️ ערך מימוש,
   * מיובא ישירות מהקבוע המקביל בסימולטור השטח (Trees.tsx: TRUNK_FLARE_FACTOR). */
  const TRUNK_COLLIDER_RADIUS_FACTOR = 1.15;
  registerColliders('trees', placements.map((tree) => ({
    x: tree.x,
    z: tree.z,
    radius: TRUNK_BASE_RADIUS_METERS * TRUNK_BASE_FLARE * tree.size * tree.widthJitterX
      * (tree.species === 'oak' ? 1.18 : 1) * TRUNK_COLLIDER_RADIUS_FACTOR,
  })));

  const matrix = new THREE.Matrix4();
  const rotation = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const color = new THREE.Color();

  buildChunkedInstances(ctx, {
    items: placements,
    positionOf: (tree) => tree,
    geometry: createTrunkGeometry(11.6, TRUNK_BASE_RADIUS_METERS, 0.16),
    material: trunkMaterial,
    /*
     * הגזע נכבה מעט **אחרי** שהכרטיס הרחוק נדלק, ולא לפניו. חפיפה של 25 מ׳ אינה
     * נראית — הגזע המצויר על הכרטיס מכסה בדיוק את אותו מקום — בעוד פער בכיוון
     * ההפוך היה מציג צמרת מרחפת בלי גזע במשך כמה צעדים.
     */
    hideBeyondMeters: CROWN_LOD_FAR_METERS + 25,
    write: (tree, index, mesh) => {
      const pose = treePose(tree.x, tree.z);
      applyPose(rotation, tree.yaw, pose);
      // הרוחב אינו מוקטן עם הגובה: אלון קצר וגזעו עבה, וזו בדיוק ההבחנה.
      scale.set(
        tree.size * tree.widthJitterX * (tree.species === 'oak' ? 1.18 : 1),
        tree.size * TRUNK_HEIGHT_SCALE[tree.species],
        tree.size * tree.widthJitterZ * (tree.species === 'oak' ? 1.18 : 1),
      );
      matrix.compose(new THREE.Vector3(tree.x, tree.groundHeight, tree.z), rotation, scale);
      mesh.setMatrixAt(index, matrix);
      mesh.setColorAt(index, color.setHSL(0.075, 0.18, 0.42 + tree.trunkTint * 0.16));
    },
  });

  // צמרת לכל מין בנפרד: הצללית **וגם** הכרטיס עצמו מבדילים בין אורן לאלון, ולכן
  // שתי הקבוצות אינן יכולות לחלוק לא גיאומטריה ולא חומר.
  (['pine', 'oak'] as const).forEach((species) => {
    const items = placements.filter((tree) => tree.species === species);
    if (!items.length) return;
    const crown = foliageMaterial(ctx, species, { alphaTest: 0.24, roughness: 0.78, translucency: 0.4 });
    wind.apply(crown.material, species === 'oak' ? 0.34 : 0.26);
    wind.apply(crown.depth, species === 'oak' ? 0.34 : 0.26);
    const impostor = foliageMaterial(ctx, `${species}-crown`, { alphaTest: 0.3, roughness: 0.85, translucency: 0.26 });
    wind.apply(impostor.material, 0.12);
    wind.apply(impostor.depth, 0.12);
    buildChunkedInstances(ctx, {
      items,
      positionOf: (tree) => tree,
      geometry: createPineCrownGeometry('full', species),
      lod: [
        { geometry: createPineCrownGeometry('full', species), upToMeters: CROWN_LOD_NEAR_METERS },
        { geometry: createPineCrownGeometry('reduced', species), upToMeters: CROWN_LOD_FAR_METERS },
        { geometry: createCrownImpostorGeometry(species), upToMeters: Infinity, material: impostor.material, depthMaterial: impostor.depth },
      ],
      material: crown.material,
      customDepthMaterial: crown.depth,
      write: (tree, index, mesh) => {
        const pose = treePose(tree.x, tree.z);
        applyPose(rotation, tree.yaw, pose);
        scale.set(
          tree.size * tree.widthJitterX * pose.crownSpread,
          tree.size * pose.crownRise,
          tree.size * tree.widthJitterZ * pose.crownSpread,
        );
        matrix.compose(new THREE.Vector3(tree.x, tree.groundHeight, tree.z), rotation, scale);
        mesh.setMatrixAt(index, matrix);
        /*
         * הגוון מגיע מ־instanceColor בלבד. הטווח כאן צר בכוונה וסובב סביב 1.0:
         * הכרטיס כבר נושא את צבע המין, וגיוון רחב היה הופך חורש אחד לפסיפס של
         * עצים בצבעים שונים — בדיוק ההפך מ«קצה חורש» שנקרא כיחידה אחת.
         */
        const hue = species === 'oak' ? 0.235 : 0.26;
        mesh.setColorAt(index, color.setHSL(
          hue + (tree.crownHue - 0.5) * 0.035,
          0.11 + tree.crownSaturation * 0.1,
          0.58 + tree.crownLightness * 0.24,
        ));
      },
    });
  });
}

/** סיבוב סביב הציר האנכי ואחריו הטיה — בסדר הזה, אחרת ההטיה מסתובבת עם ה־yaw */
const poseYaw = new THREE.Quaternion();
const poseTilt = new THREE.Quaternion();
const poseAxis = new THREE.Vector3();
const poseUp = new THREE.Vector3(0, 1, 0);

function applyPose(out: THREE.Quaternion, yaw: number, pose: ReturnType<typeof treePose>) {
  poseYaw.setFromAxisAngle(poseUp, yaw);
  poseAxis.set(Math.cos(pose.leanAxis), 0, Math.sin(pose.leanAxis));
  poseTilt.setFromAxisAngle(poseAxis, pose.leanAngle);
  out.multiplyQuaternions(poseTilt, poseYaw);
}

type Sprig = { x: number; z: number; y: number; size: number; yaw: number; hue: number; saturation: number; lightness: number; jitterX: number; jitterZ: number };

function buildGroundCover(ctx: WorldContext, wind: Wind) {
  buildGrass(ctx, wind);
  buildBushes(ctx, wind);
}

/**
 * העשב — פיזור מקומי סביב החניך.
 *
 * ראו `detailScatter.ts`: זהו ההבדל בין 13 אלומות בשדה הראייה לבין כיסוי רציף.
 */
function buildGrass(ctx: WorldContext, wind: Wind) {
  const grass = foliageMaterial(ctx, 'grass', { alphaTest: 0.22, roughness: 0.94, translucency: 0.5 });
  wind.apply(grass.material, 0.16);
  wind.apply(grass.depth, 0.16);
  /*
   * שתי רצועות צפיפות ולא אחת.
   *
   * צפיפות אחידה עד 85 מ׳ מכריחה לבחור בין מדרון שנראה ריק בטווח שבו העין קוראת
   * כל להב, לבין מספר מופעים שאין לו כיסוי. שתי רצועות פותרות בדיוק את זה: הקרובה
   * צפופה פי חמישה אך מכסה שטח קטן פי שמונה, ולכן היא זולה יותר מהרחוקה — והיא
   * זו שקובעת אם הקרקע נקראת כמרבד או כקוצים בודדים.
   */
  buildGrassBand(ctx, grass, { cellMeters: 11, radiusCells: 3, perSquareMetre: 2.7, sizeScale: 0.88, seedSalt: 61037, firstPassCells: 9 });
  buildGrassBand(ctx, grass, { cellMeters: GRASS_CELL_METERS, radiusCells: Math.ceil(GRASS_HIDE_DISTANCE_METERS / GRASS_CELL_METERS), perSquareMetre: GRASS_PER_SQUARE_METRE, sizeScale: 1.12, seedSalt: 0x5b71, firstPassCells: 6 });
  buildFlowers(ctx, wind, currentTerrainProfile().seed ^ 0x3f19);
}

type GrassBand = {
  cellMeters: number;
  radiusCells: number;
  perSquareMetre: number;
  sizeScale: number;
  seedSalt: number;
  firstPassCells: number;
};

function buildGrassBand(ctx: WorldContext, materials: FoliageMaterialSet, band: GrassBand) {
  const profile = currentTerrainProfile();
  const density = profile.vegetation.groundCoverDensity;

  const matrix = new THREE.Matrix4();
  const quaternion = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const color = new THREE.Color();

  buildLocalScatter<Sprig>(ctx, {
    cellMeters: band.cellMeters,
    // החלון נגזר משער ההסתרה: אלומה לעולם אינה «נולדת» בתוך שדה הראייה, אלא
    // נכנסת אליו מקצה החלון.
    radiusCells: band.radiusCells,
    perCell: Math.max(16, ctx.scaledCount(Math.round(band.perSquareMetre * band.cellMeters ** 2 * density))),
    seed: profile.seed ^ band.seedSalt,
    cellsPerFrame: 1,
    firstPassCells: band.firstPassCells,
    geometry: createCrossCardGeometry(2, 0.95 * band.sizeScale, 0.5 * band.sizeScale, -0.04 * band.sizeScale),
    material: materials.material,
    customDepthMaterial: materials.depth,
    castShadow: false,
    receiveShadow: false,
    itemHeight: 1.1,
    /*
     * סדר הבדיקות הוא סדר המחיר. הגובה החרוט הוא הדגימה היקרה ביותר כאן, ולכן
     * הוא נלקח **אחרון** ורק עבור מועמד שכבר עבר את כל השערים: כשרק כמחצית
     * מהמועמדים מתקבלים, זה חוסך את מחציתן. סדר הפוך הוא ההבדל בין תא שנבנה
     * בפריים אחד לבין קפיצה נראית לעין בכל 22 מ׳ הליכה.
     */
    create: (x, z, random) => {
      const { slopeDegrees: slope, northness: facing } = terrainRelief(x, z);
      if (slope > 36) return null;
      // בקרקעית האפיק חלוקי נחל ולא עשב.
      const toChannel = channelDistance(x, z);
      if (Number.isFinite(toChannel) && toChannel < 3.5) return null;
      /*
       * הכיסוי **דועך** עם חשיפת הסלע במקום להיפסל בסף חד. סף חד השאיר כל מדרון
       * סלעי חשוף לגמרי — וזה בדיוק המדרון שהחניך עומד עליו — בעוד שבשטח אמיתי
       * גם בין האבנים צומחות אלומות, רק דלילות ונמוכות יותר.
       */
      // מדרון פונה־צפון לח יותר, ולכן ירוק יותר וצפוף יותר.
      const exposure = rockExposure(x, z, slope);
      /*
       * הכיסוי **מקובץ**: שדה רעש בסקאלה של ~14 מ׳ קובע היכן העשב צפוף והיכן
       * הקרקע חשופה. פיזור אחיד — ולו בצפיפות הנכונה — נקרא כמדשאה שנזרעה, מפני
       * שבשטח אמיתי עשב תופס כתמים לפי לחות ועומק קרקע. אלה גם הכתמים שמאפשרים
       * לתאר «המדרון הצהוב שמעל השלוחה» בסיפור דרך.
       */
      const patch = fbm(x * 0.07 + 9.4, z * 0.07 - 22.1, 3, 0x71c3);
      const cover = (0.95 - exposure * 0.8) * (0.66 + 0.34 * facing) * (0.24 + patch * 1.55);
      if (random() > cover) return null;
      const height = terrainHeight(x, z);
      if (height > profile.vegetation.treeLineMeters) return null;
      const size = (0.62 + random() * 0.85) * (1 - exposure * 0.35) * band.sizeScale;
      return {
        x,
        z,
        size,
        y: height,
        yaw: random() * Math.PI * 2,
        hue: 0.118 + random() * 0.06 + Math.max(0, facing) * 0.045,
        saturation: 0.12 + random() * 0.15,
        lightness: 0.56 + random() * 0.3,
        jitterX: 0.75 + random() * 0.6,
        jitterZ: 0.75 + random() * 0.6,
      };
    },
    write: (sprig, index, mesh) => {
      quaternion.setFromAxisAngle(up, sprig.yaw);
      scale.set(sprig.jitterX, sprig.size, sprig.jitterZ);
      matrix.compose(new THREE.Vector3(sprig.x, sprig.y, sprig.z), quaternion, scale);
      mesh.setMatrixAt(index, matrix);
      mesh.setColorAt(index, color.setHSL(sprig.hue, sprig.saturation, sprig.lightness));
    },
  });
}

/**
 * פרחי בר — צפיפות נמוכה בהרבה מהעשב, ורק במדרון לח.
 *
 * פרט קטן שאין לו שום תפקיד ניווטי, ובכל זאת הוא מה שמבדיל בין «מדרון עם מרקם»
 * לבין «מדרון שמישהו זרע עליו אובייקטים». הצפיפות נמוכה בכוונה: כתם צבע שחוזר
 * בכל מטר הופך מיד לדפוס.
 */
function buildFlowers(ctx: WorldContext, wind: Wind, seed: number) {
  const profile = currentTerrainProfile();
  const flowers = foliageMaterial(ctx, 'flower', { alphaTest: 0.3, roughness: 0.9, translucency: 0.45 });
  wind.apply(flowers.material, 0.2);
  wind.apply(flowers.depth, 0.2);

  const matrix = new THREE.Matrix4();
  const quaternion = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);

  buildLocalScatter<{ x: number; z: number; y: number; size: number; yaw: number }>(ctx, {
    cellMeters: 22,
    radiusCells: 2,
    perCell: Math.max(4, ctx.scaledCount(26)),
    seed,
    geometry: createCrossCardGeometry(2, 0.75, 0.62, -0.02),
    material: flowers.material,
    customDepthMaterial: flowers.depth,
    castShadow: false,
    receiveShadow: false,
    itemHeight: 0.9,
    create: (x, z, random) => {
      const { slopeDegrees: slope, northness: facing } = terrainRelief(x, z);
      if (slope > 26 || facing < 0.05) return null;
      if (rockExposure(x, z, slope) > 0.2) return null;
      const height = terrainHeight(x, z);
      if (height > profile.vegetation.treeLineMeters) return null;
      return { x, z, y: height, size: 0.7 + random() * 0.6, yaw: random() * Math.PI * 2 };
    },
    write: (flower, index, mesh) => {
      quaternion.setFromAxisAngle(up, flower.yaw);
      scale.set(flower.size, flower.size, flower.size);
      matrix.compose(new THREE.Vector3(flower.x, flower.y, flower.z), quaternion, scale);
      mesh.setMatrixAt(index, matrix);
    },
  });
}

/**
 * שיחים — נשארים בפיזור הגלובלי.
 *
 * בניגוד לעשב, שיח נראה עד 230 מ׳ ומשמש כפרט שטח: «השיח הבודד בשלוחה» הוא נקודת
 * אימות אפשרית בסיפור דרך, ולכן הוא חייב להיות באותו מקום בכל ניסיון ולא להיווצר
 * מחדש לפי מיקום המצלמה.
 */
function buildBushes(ctx: WorldContext, wind: Wind) {
  const profile = currentTerrainProfile();
  const random = seededRandom(profile.seed ^ 0x51d3);
  const span = WORLD_HALF_SIZE * 2 * 0.98;
  const shrub = foliageMaterial(ctx, 'shrub', { alphaTest: 0.36, roughness: 0.9, translucency: 0.32 });
  wind.apply(shrub.material, 0.13);
  wind.apply(shrub.depth, 0.13);

  const bushCount = ctx.scaledCount(Math.round(5200 * profile.vegetation.groundCoverDensity));
  const bushes: Sprig[] = [];
  let attempts = 0;
  while (bushes.length < bushCount && attempts < bushCount * 16) {
    attempts += 1;
    const x = (random() - 0.5) * span;
    const z = (random() - 0.5) * span;
    // סינון שיפוע שהיה לעשב ולא היה לשיחים כלל — שיח אינו גדל על מדרגת סלע.
    const slope = terrainSlopeDegrees(x, z);
    if (slope > MAX_BUSH_SLOPE_DEGREES) continue;
    if (rockExposure(x, z, slope) > 0.55) continue;
    // ריכוז השיחים ברצועת הערוץ מוכפל: דחייה של מחצית מהמועמדים מחוץ לרצועה
    // מכפילה בפועל את הצפיפות היחסית בתוכה, בלי לשנות את סך המופעים.
    const toChannel = channelDistance(x, z);
    if (!(Number.isFinite(toChannel) && toChannel <= BUSH_WADI_BAND_METERS) && random() < 0.5) continue;
    bushes.push({
      x,
      z,
      y: terrainHeight(x, z),
      size: 0.6 + random() * 1.1,
      yaw: random() * Math.PI * 2,
      hue: 0.2 + random() * 0.07,
      saturation: 0.16 + random() * 0.14,
      lightness: 0.6 + random() * 0.26,
      jitterX: 0.75 + random() * 0.85,
      jitterZ: 0.75 + random() * 0.85,
    });
  }

  const matrix = new THREE.Matrix4();
  const quaternion = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const color = new THREE.Color();

  buildChunkedInstances(ctx, {
    items: bushes,
    positionOf: (bush) => bush,
    geometry: createCrossCardGeometry(3, 2.3, 1.75, -0.05),
    material: shrub.material,
    customDepthMaterial: shrub.depth,
    hideBeyondMeters: BUSH_HIDE_DISTANCE_METERS,
    castShadow: true,
    write: (bush, index, mesh) => {
      quaternion.setFromAxisAngle(up, bush.yaw);
      scale.set(bush.jitterX, bush.size, bush.jitterZ);
      matrix.compose(new THREE.Vector3(bush.x, bush.y, bush.z), quaternion, scale);
      mesh.setMatrixAt(index, matrix);
      mesh.setColorAt(index, color.setHSL(bush.hue, bush.saturation, bush.lightness));
    },
  });
}
