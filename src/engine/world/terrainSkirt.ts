import * as THREE from 'three';
import { WORLD_HALF_SIZE } from '../coordinates';
import { terrainColor, terrainHeight, terrainSlopeDegrees } from '../terrain';
import { TERRAIN_SEGMENTS, type WorldContext } from './context';

/**
 * חצאית השטח — ההמשך הרציף של התבליט מעבר לגבול העולם.
 *
 * הטבעת הקודמת התחילה ברדיוס 645 מ׳ בעוד הקרקע נגמרת ב־±500, ולכן בכיווני
 * הצירים נותרה רצועה של 145 מ׳ בלי שום גיאומטריה — מדרגה חתוכה ואחריה חלל,
 * בהפרש שנמדד בין 6 ל־19 מ׳. באלכסונים המצב היה הפוך: פינת הריבוע ברדיוס 707 מ׳
 * חדרה דרך הטבעת, והקודקוד הפנימי שלה נקבר מתחת לתבליט.
 *
 * כאן החצאית היא **טבעת ריבועית** שהמסגרת הפנימית שלה יושבת בדיוק על גבול מש
 * הקרקע ובאותה חלוקה, ולכן הגובה בתפר זהה עד לביט האחרון. ככל שמתרחקים המסגרת
 * מתעגלת ואמפליטודת התבליט דועכת, כך שהעולם נגמר בקו רקיע ולא במדרגה.
 */

/** רדיוס החוץ של החצאית, במטרים */
export const SKIRT_OUTER_RADIUS = 5600;

/**
 * המרחק שממנו מתחילה דעיכת אמפליטודת התבליט.
 *
 * **חייב להיות גבול הגזרה בדיוק.** כשהוא קטן ממנו, החצאית מתחילה לדעוך בתוך שטח
 * המשחק והתפר בין הקרקע לחצאית נפתח — נמדד פער של 94.8 מ׳ אחרי הגדלת הגזרה
 * מקילומטר לשלושה.
 */
export const SKIRT_DECAY_START = WORLD_HALF_SIZE;

/**
 * גובה מישור הרקע הרחוק שאליו התבליט דועך.
 *
 * מכוון לגובה הממוצע של שולי הגזרה: הכיפה הרדיאלית מורידה את השוליים אל סביבות
 * ‎-70‎ מ׳, ודעיכה אל ‎+25‎ הייתה מייצרת «חומה» שמקיפה את העולם.
 */
export const SKIRT_BASE_HEIGHT = -70;

/** מספר הטבעות הרדיאליות לפי רמת הבנייה */
const SKIRT_RINGS: Record<'preview' | 'full', number> = { preview: 16, full: 28 };

/**
 * כמה דגימות היקפיות לכל צלע, ביחס לחלוקת מש הקרקע.
 *
 * **חייב להיות מספר שלם**: כשהוא 1 כל קודקוד בטבעת הפנימית נוחת בדיוק על קודקוד
 * גריד של הקרקע והתפר מדויק לביט. ב־2 מתווסף קודקוד באמצע כל קצה — שם הקרקע
 * מאנטרפלת ליניארית והחצאית דוגמת את הגובה האמיתי, ונמדד סדק מרבי של 0.163 מ׳
 * (scripts/checks/survey-skirt.ts) — הרבה מתחת ל־0.5 מ׳ שהמשימה מתירה. התמורה
 * היא הרזולוציה המשיקית בקצה: 9.8 מ׳ לפאה במקום 19.6, כלומר קו רכס חלק מול
 * השמיים במקום מצולע.
 */
const PERIMETER_MULTIPLIER = 1;

/**
 * המסות הרחוקות שמפרקות את הסימטריה של קו הרקיע.
 *
 * הטבעת הקודמת נגזרה מ־`pow(max(0,sin(angle*3.5+1.3)),2)*48`, כלומר סילואטה
 * כמעט־מחזורית עם 3.5 אונות בעוצמה זהה סביב כל 360° — קו רקיע שאין בו שום כיוון
 * מובחן, בעוד שבשטח אמיתי קו הרקיע הרחוק הוא אמצעי ההתמצאות החזק ביותר.
 *
 * ⚠️ הכיוונים והגבהים הם החלטת עיצוב שלא אומתה מול חומר הקורס.
 */
export type DistantMass = {
  id: string;
  label: string;
  /** אזימוט מרכז המסה, מעלות מצפון */
  azimuthDegrees: number;
  /** גובה השיא מעל מישור הרקע, במטרים. שלילי = פתח עמק */
  height: number;
  /** סטיית התקן הזוויתית, במעלות */
  angularWidthDegrees: number;
  /** המרחק שבו המסה מגיעה לשיאה, במטרים */
  rangeMeters: number;
  /** סטיית התקן הרדיאלית, במטרים */
  rangeWidthMeters: number;
};

export const DISTANT_MASSES: DistantMass[] = [
  { id: 'north-massif', label: 'ההר הגדול בצפון', azimuthDegrees: 15, height: 520, angularWidthDegrees: 20, rangeMeters: 4200, rangeWidthMeters: 900 },
  { id: 'west-ridge', label: 'הרכס הארוך במערב', azimuthDegrees: 250, height: 190, angularWidthDegrees: 34, rangeMeters: 3900, rangeWidthMeters: 1000 },
  { id: 'south-east-gap', label: 'פתח העמק בדרום־מזרח', azimuthDegrees: 130, height: -80, angularWidthDegrees: 18, rangeMeters: 3900, rangeWidthMeters: 1100 },
  { id: 'north-west-dome', label: 'הכיפה הבודדת בצפון־מערב', azimuthDegrees: 318, height: 250, angularWidthDegrees: 9, rangeMeters: 4700, rangeWidthMeters: 750 },
];

const smoothstep = (value: number) => value * value * (3 - 2 * value);

function angleDifference(a: number, b: number) {
  return Math.abs(((a - b + 540) % 360) - 180);
}

/** תרומת המסות הרחוקות לגובה בנקודה, במטרים */
export function distantMassHeight(x: number, z: number) {
  const range = Math.hypot(x, z);
  if (range <= SKIRT_DECAY_START) return 0;
  const azimuth = ((Math.atan2(x, -z) * 180) / Math.PI + 360) % 360;
  let total = 0;
  DISTANT_MASSES.forEach((mass) => {
    const angular = angleDifference(azimuth, mass.azimuthDegrees) / mass.angularWidthDegrees;
    const radial = (range - mass.rangeMeters) / mass.rangeWidthMeters;
    total += mass.height * Math.exp(-0.5 * (angular * angular + radial * radial));
  });
  return total;
}

/**
 * גובה החצאית בנקודה. מוגדרת לכל (x,z) מחוץ לריבוע העולם, ומתלכדת בדיוק עם
 * `terrainHeight` על הגבול עצמו — זה מה שמבטיח תפר רציף.
 */
export function skirtHeight(x: number, z: number) {
  const square = Math.max(Math.abs(x), Math.abs(z));
  const decay = square <= SKIRT_DECAY_START
    ? 0
    : smoothstep(Math.min(1, (square - SKIRT_DECAY_START) / (SKIRT_OUTER_RADIUS - SKIRT_DECAY_START)));
  const base = terrainHeight(x, z);
  return base + (SKIRT_BASE_HEIGHT - base) * decay + distantMassHeight(x, z) * decay;
}

/** נקודה על היקף ריבוע היחידה, בחלוקה זהה לזו של מש הקרקע */
function squarePerimeter(index: number, perSide: number) {
  const side = Math.floor(index / perSide) % 4;
  const t = (index % perSide) / perSide;
  if (side === 0) return { x: -1 + 2 * t, z: -1 };
  if (side === 1) return { x: 1, z: -1 + 2 * t };
  if (side === 2) return { x: 1 - 2 * t, z: 1 };
  return { x: -1, z: 1 - 2 * t };
}

export function buildTerrainSkirt(ctx: WorldContext) {
  const perSide = TERRAIN_SEGMENTS[ctx.quality] * PERIMETER_MULTIPLIER;
  const perimeterCount = perSide * 4;
  const rings = SKIRT_RINGS[ctx.quality];
  const growth = (SKIRT_OUTER_RADIUS / WORLD_HALF_SIZE) ** (1 / rings);

  const vertices: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const colorScratch = new THREE.Color();

  for (let ring = 0; ring <= rings; ring += 1) {
    const halfSize = WORLD_HALF_SIZE * growth ** ring;
    // המסגרת מתעגלת ככל שמתרחקים: בטבעת הפנימית היא ריבוע מדויק (ולכן התפר
    // מתלכד עם מש הקרקע), ובחיצונית היא מעגל — כך גם הפינות נשארות בתוך
    // רדיוס החוץ ומתחת לכיפת השמיים.
    const roundness = smoothstep(ring / rings);
    for (let index = 0; index < perimeterCount; index += 1) {
      const square = squarePerimeter(index, perSide);
      const angle = Math.atan2(square.z, square.x);
      const unitX = square.x + (Math.cos(angle) - square.x) * roundness;
      const unitZ = square.z + (Math.sin(angle) - square.z) * roundness;
      const x = unitX * halfSize;
      const z = unitZ * halfSize;
      const height = ring === 0 ? terrainHeight(x, z) : skirtHeight(x, z);
      vertices.push(x, height, z);
      const color = terrainColor(x, z, height, terrainSlopeDegrees(x, z));
      colorScratch.copy(color);
      colors.push(colorScratch.r, colorScratch.g, colorScratch.b);
    }
  }

  for (let ring = 0; ring < rings; ring += 1) {
    for (let index = 0; index < perimeterCount; index += 1) {
      const next = (index + 1) % perimeterCount;
      const a = ring * perimeterCount + index;
      const b = ring * perimeterCount + next;
      const c = (ring + 1) * perimeterCount + index;
      const d = (ring + 1) * perimeterCount + next;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  // ‎flatShading‎ הוסר: ברדיוס 900 פאה שטוחה הפכה את קו הרכס מול השמיים למצולע —
  // בדיוק הקו שהחניך אמור להתאים למפה.
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();

  const skirt = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
  // ללא צל בשני הכיוונים: החצאית נמצאת מחוץ לקופסת מצלמת הצל ממילא, והוספתה
  // לרינדור הצל הייתה מכפילה את עלות מפת הצל בלי שום תמורה נראית.
  skirt.castShadow = false;
  skirt.receiveShadow = false;
  ctx.registry.addMesh(skirt);
  ctx.scene.add(skirt);
}
