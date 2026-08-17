import * as THREE from 'three';
import type { WorldContext } from './context';

/**
 * חלוקת מופעים לתאי רשת.
 *
 * ‏InstancedMesh יחיד שמופעיו פרושים על כל העולם מקבל bounding sphere שמכסה את
 * כל העולם, ולכן ה־frustum culling של three לעולם אינו מסלק אותו: 620 עצים,
 * 1900 חרוטי עשב ו־170 סלעים רונדרו בכל פריים, שלוש פעמים (צבע, צל, ומעבר
 * ה־normal של GTAO), גם כשכולם מאחורי הגב. תא של 125 מ׳ מקבל ספירה משלו, ולכן
 * הוא נופל מה־frustum ברגע שהוא יוצא משדה הראייה.
 */
export const VEGETATION_CELL_METERS = 125;

/**
 * רמת פירוט אחת. `upToMeters` הוא המרחק שעד אליו הרמה בשימוש; ברמה האחרונה הוא
 * `Infinity`. בדיוק רמה אחת נראית בכל תא בכל רגע.
 */
export type LodLevel = {
  geometry: THREE.BufferGeometry;
  upToMeters: number;
  /** חומר העומק של הרמה — נדרש כשלרמה יש חומר משלה */
  depthMaterial?: THREE.Material;
  /**
   * חומר לרמה הזו בלבד.
   *
   * נדרש כשהרמה הרחוקה אינה גרסה דלילה של הקרובה אלא **ייצוג אחר**: צמרת רחוקה
   * היא כרטיס אחד שעליו מצוירת כל הצמרת, בעוד הקרובה בנויה מכרטיסי ענף בודדים.
   * אותה טקסטורה לשתיהן הייתה נותנת, במרחק, ענף אחד מתוח על גובה של עץ שלם.
   */
  material?: THREE.Material;
};

export type ChunkedOptions<T> = {
  items: T[];
  positionOf: (item: T) => { x: number; z: number };
  geometry: THREE.BufferGeometry;
  /**
   * שלוש רמות פירוט לאותו מופע. כשהשדה קיים, `geometry` משמש רק כרמה 0 אם
   * `lod` ריק — אחרת נבנה InstancedMesh אחד לכל רמה בכל תא, ובכל פריים נדלקת
   * בדיוק רמה אחת. זו הדרישה שבתקציב הביצועים לכל נכס מעל 5,000 משולשים.
   */
  lod?: LodLevel[];
  material: THREE.Material;
  /**
   * חומר העומק למעבר הצל.
   *
   * נדרש בכל חומר שמחשב את קואורדינטת הטקסטורה בשיידר: three מעתיקה לחומר העומק
   * האוטומטי את `map` ואת `alphaTest`, אך לא את השיידר עצמו, ולכן מעבר הצל היה
   * דוגם את האטלס כולו במקום את האריח הנכון.
   */
  customDepthMaterial?: THREE.Material;
  cellMeters?: number;
  /**
   * מעבר למרחק הזה כל התא מוסתר. שער מרחק פר־תא נדרש במפורש בתקציב הביצועים:
   * חרוט עשב בגובה 1.15 מ׳ הוא תת־פיקסלי מעבר ל־~120 מ׳ ומייצר overdraw וריצוד
   * שמסיח את העין מפרטי שטח אמיתיים.
   */
  hideBeyondMeters?: number;
  /** רוחב ההיסטרזיס סביב שער המרחק, למניעת הבהוב בגבול */
  hysteresisMeters?: number;
  castShadow?: boolean;
  receiveShadow?: boolean;
  write: (item: T, indexInChunk: number, mesh: THREE.InstancedMesh) => void;
};

export type ChunkedResult = {
  meshes: THREE.InstancedMesh[];
  totalInstances: number;
};

export function buildChunkedInstances<T>(ctx: WorldContext, options: ChunkedOptions<T>): ChunkedResult {
  const cellMeters = options.cellMeters ?? VEGETATION_CELL_METERS;
  const buckets = new Map<string, T[]>();
  options.items.forEach((item) => {
    const point = options.positionOf(item);
    const key = `${Math.floor(point.x / cellMeters)}:${Math.floor(point.z / cellMeters)}`;
    const bucket = buckets.get(key);
    if (bucket) bucket.push(item); else buckets.set(key, [item]);
  });

  const levels: LodLevel[] = options.lod?.length
    ? options.lod
    : [{ geometry: options.geometry, upToMeters: Infinity }];

  // הגיאומטריות והחומרים משותפים לכל התאים ולכן נרשמים לשחרור פעם אחת בלבד.
  levels.forEach((level) => ctx.registry.add(level.geometry, level.material, level.depthMaterial));
  ctx.registry.add(options.material);

  const meshes: THREE.InstancedMesh[] = [];
  /** קבוצת המשים של אותו תא, לפי סדר רמות הפירוט */
  const cells: THREE.InstancedMesh[][] = [];
  buckets.forEach((items) => {
    const cell = levels.map((level, levelIndex) => {
      const mesh = new THREE.InstancedMesh(level.geometry, level.material ?? options.material, items.length);
      const depth = level.depthMaterial ?? options.customDepthMaterial;
      if (depth) mesh.customDepthMaterial = depth;
      items.forEach((item, index) => options.write(item, index, mesh));
      mesh.count = items.length;
      mesh.castShadow = options.castShadow ?? true;
      mesh.receiveShadow = options.receiveShadow ?? true;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
      // רק הרמה הקרובה נולדת דלוקה; השאר נדלקות בשער המרחק שלמטה.
      mesh.visible = levelIndex === 0;
      ctx.scene.add(mesh);
      meshes.push(mesh);
      return mesh;
    });
    cells.push(cell);
  });

  const hideBeyond = options.hideBeyondMeters;
  const needsFrameUpdate = hideBeyond !== undefined || levels.length > 1;
  if (needsFrameUpdate) {
    const hysteresis = options.hysteresisMeters ?? 12;
    const centres = cells.map((cell) => cell[0].boundingSphere?.center.clone() ?? new THREE.Vector3());
    const radii = cells.map((cell) => cell[0].boundingSphere?.radius ?? 0);
    ctx.onFrame((cameraPosition) => {
      cells.forEach((cell, index) => {
        const distance = cameraPosition.distanceTo(centres[index]) - radii[index];
        if (hideBeyond !== undefined) {
          // היסטרזיס: התא נדלק קרוב יותר משהוא נכבה, ולכן סיבוב מצלמה בגבול אינו
          // מייצר הבהוב.
          const visible = cell.some((mesh) => mesh.visible);
          const threshold = visible ? hideBeyond + hysteresis : hideBeyond;
          if (distance >= threshold) {
            cell.forEach((mesh) => { mesh.visible = false; });
            return;
          }
        }
        const active = levels.findIndex((level) => distance < level.upToMeters);
        const chosen = active === -1 ? levels.length - 1 : active;
        cell.forEach((mesh, levelIndex) => { mesh.visible = levelIndex === chosen; });
      });
    });
  }

  return { meshes, totalInstances: options.items.length };
}
