import * as THREE from 'three';
import type { WorldContext } from './context';

/**
 * פיזור פרטים **סביב החניך**, בתאים שנבנים מחדש תוך כדי הליכה.
 *
 * זהו התיקון לפער שגרם לשטח להיראות ריק. כיסוי קרקע שנפרש מראש על כל הגזרה חייב
 * לבחור בין שתי רעות: או שהוא דליל — 5,200 אלומות על 9 קמ״ר הן אלומה אחת לכל
 * 1,730 מ״ר, כלומר כ־13 אלומות בכל רדיוס הראייה שלהן — או שהוא בלתי אפשרי, כי
 * צפיפות אמיתית של אלומה לכל 2 מ״ר דורשת מיליוני מופעים ואת דגימת שדה הגובה
 * עבור כל אחד מהם בכניסה למשימה.
 *
 * כאן הכיסוי חי רק בחלון שסביב המצלמה. תא שיוצא מהחלון משוחרר, תא שנכנס נבנה,
 * ומספר התאים שנבנים בפריים חסום — כך שהעלות היא קבועה ואינה תלויה כלל בגודל
 * הגזרה. הפיזור בתוך תא נגזר מ־hash של קואורדינטות התא, ולכן חזרה לאותו מקום
 * מציגה בדיוק את אותן אלומות ולא «צומחת» שטח חדש.
 */

/** כמה תאים נבנים לכל היותר בפריים אחד, אחרי המילוי הראשון */
export const CELLS_PER_FRAME = 3;

export type LocalScatterOptions<T> = {
  /** צלע התא, במטרים */
  cellMeters: number;
  /** כמה תאים לכל כיוון מהתא שהחניך עומד בו */
  radiusCells: number;
  /** קיבולת המופעים בתא — גם החסם העליון של הצפיפות */
  perCell: number;
  seed: number;
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  /** חומר העומק למעבר הצל — ראו `chunking.ts` */
  customDepthMaterial?: THREE.Material;
  castShadow?: boolean;
  receiveShadow?: boolean;
  /** כמה תאים נבנים בפריים אחד אחרי המילוי הראשון */
  cellsPerFrame?: number;
  /**
   * כמה תאים נבנים במילוי הראשון.
   *
   * ברירת המחדל היא כל החלון, וזה נכון לפיזור זול. לכיסוי צפוף המילוי המלא הוא
   * מאות אלפי דגימות של שדה הגובה בפריים אחד — כאן נבנים רק התאים הקרובים,
   * והשאר משלימים את עצמם בפריימים הבאים בזמן שהחניך עדיין קורא את התדריך.
   */
  firstPassCells?: number;
  /** גובה המופע הגבוה ביותר, לחישוב ספירת התיחום של התא */
  itemHeight: number;
  /** מייצר פריט לנקודה, או `null` אם השטח שם פוסל אותה */
  create: (x: number, z: number, random: () => number) => T | null;
  write: (item: T, index: number, mesh: THREE.InstancedMesh) => void;
};

export function buildLocalScatter<T>(ctx: WorldContext, options: LocalScatterOptions<T>) {
  const { cellMeters, radiusCells, perCell } = options;
  const span = radiusCells * 2 + 1;
  const slotCount = span * span;

  const meshes: THREE.InstancedMesh[] = [];
  /** מפתח התא שכל חריץ מחזיק כרגע, או `null` אם הוא פנוי */
  const assigned: (string | null)[] = new Array(slotCount).fill(null);

  for (let slot = 0; slot < slotCount; slot += 1) {
    const mesh = new THREE.InstancedMesh(options.geometry, options.material, perCell);
    mesh.count = 0;
    mesh.castShadow = options.castShadow ?? false;
    mesh.receiveShadow = options.receiveShadow ?? true;
    // ספירת תיחום מפורשת: `computeBoundingSphere` סורקת את כל המופעים, וכאן היא
    // הייתה רצה מחדש בכל תא שנבנה. גבולות התא ידועים מראש ולכן אין בה צורך.
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1);
    if (options.customDepthMaterial) mesh.customDepthMaterial = options.customDepthMaterial;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    ctx.scene.add(mesh);
    ctx.registry.add(mesh);
    meshes.push(mesh);
  }
  ctx.registry.add(options.geometry, options.material, options.customDepthMaterial);

  const cellRadius = Math.hypot(cellMeters, cellMeters) / 2;
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);

  const fill = (slot: number, cellX: number, cellZ: number) => {
    const mesh = meshes[slot];
    const random = mulberry32(hashCell(cellX, cellZ, options.seed));
    const originX = cellX * cellMeters;
    const originZ = cellZ * cellMeters;
    let written = 0;
    let minY = Infinity;
    let maxY = -Infinity;
    for (let attempt = 0; attempt < perCell; attempt += 1) {
      const x = originX + random() * cellMeters;
      const z = originZ + random() * cellMeters;
      const item = options.create(x, z, random);
      if (!item) continue;
      options.write(item, written, mesh);
      const y = (item as { y?: number }).y ?? 0;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      written += 1;
    }
    // המופעים שמעבר ל־`count` אינם מרונדרים, אבל מטריצה ישנה שנשארה בהם הייתה
    // מופיעה שוב אילו התא הבא היה צפוף יותר. איפוס אחד מונע את זה.
    if (written < mesh.count) {
      for (let index = written; index < mesh.count; index += 1) mesh.setMatrixAt(index, zero);
    }
    mesh.count = written;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    const centreY = written ? (minY + maxY) / 2 : 0;
    const halfHeight = written ? (maxY - minY) / 2 + options.itemHeight : options.itemHeight;
    mesh.boundingSphere!.center.set(originX + cellMeters / 2, centreY, originZ + cellMeters / 2);
    mesh.boundingSphere!.radius = Math.hypot(cellRadius, halfHeight);
  };

  const queue: { key: string; x: number; z: number }[] = [];
  let centreX = Number.NaN;
  let centreZ = Number.NaN;
  let firstPass = true;

  ctx.onFrame((cameraPosition) => {
    const cellX = Math.floor(cameraPosition.x / cellMeters);
    const cellZ = Math.floor(cameraPosition.z / cellMeters);
    if (cellX !== centreX || cellZ !== centreZ) {
      centreX = cellX;
      centreZ = cellZ;
      const required = new Set<string>();
      queue.length = 0;
      for (let dz = -radiusCells; dz <= radiusCells; dz += 1) {
        for (let dx = -radiusCells; dx <= radiusCells; dx += 1) {
          required.add(`${cellX + dx}:${cellZ + dz}`);
        }
      }
      // חריץ שהתא שלו יצא מהחלון משוחרר; חריץ שנשאר בתוכה אינו נבנה מחדש כלל,
      // וזה מה שהופך הליכה לעלות של שורת תאים אחת ולא של החלון כולו.
      const held = new Set<string>();
      assigned.forEach((key, slot) => {
        if (key && required.has(key)) held.add(key);
        else if (key) {
          assigned[slot] = null;
          meshes[slot].count = 0;
        }
      });
      required.forEach((key) => {
        if (held.has(key)) return;
        const [x, z] = key.split(':');
        queue.push({ key, x: Number(x), z: Number(z) });
      });
      // התא שהחניך עומד בו נבנה ראשון, ואחריו השכנים לפי מרחק.
      queue.sort((a, b) => Math.hypot(a.x - cellX, a.z - cellZ) - Math.hypot(b.x - cellX, b.z - cellZ));
    }

    let budget = firstPass ? (options.firstPassCells ?? slotCount) : (options.cellsPerFrame ?? CELLS_PER_FRAME);
    firstPass = false;
    while (budget > 0 && queue.length) {
      const job = queue.shift()!;
      const slot = assigned.indexOf(null);
      if (slot < 0) break;
      fill(slot, job.x, job.z);
      assigned[slot] = job.key;
      budget -= 1;
    }
  });

  return { meshes };
}

/** ‏hash דטרמיניסטי של תא — אותו פיזור בכל ביקור חוזר באותו מקום */
function hashCell(x: number, z: number, seed: number) {
  let h = seed ^ 0x9e3779b9;
  h = Math.imul(h ^ (x + 0x7f4a7c15), 0x85ebca6b);
  h = Math.imul(h ^ (z + 0x165667b1), 0xc2b2ae35);
  return (h ^ (h >>> 15)) >>> 0;
}

function mulberry32(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
