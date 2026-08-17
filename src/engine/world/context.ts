import * as THREE from 'three';
import type { MissionConfig } from '../../types';

/**
 * רמת הבנייה של העולם.
 *
 * `full` היא המשימה עצמה. `preview` הוא רקע התפריט הראשי, שיושב מתחת ל־scrim
 * אטום למחצה ואינו נראה במלואו לעולם — ולכן הוא נבנה בצפיפות מופחתת, בלי מפת
 * צל 4K ובלי שרשרת פוסט־פרוססינג משלו.
 */
export type WorldQuality = 'preview' | 'full';

/** מכפיל הצפיפות של הצמחייה, הסלעים ורזולוציית השטח במצב preview */
export const PREVIEW_DENSITY = 0.4;

/**
 * רזולוציית מפת הצל לפי רמת הבנייה.
 *
 * ‎4096²‎ החזיק DepthTexture של כ־67MB בזיכרון ה־GPU וחרג מהתקציב הכתוב;
 * ‎2048²‎ הוא הערך שבמסמך התקציב ועולה כ־17MB. ברוחב מצלמת הצל הנוכחי
 * (±570 מ׳) זה 0.56 מ׳ לטקסל — עדיין דק מרוחב רצועת השביל.
 */
export const SHADOW_MAP_SIZE: Record<WorldQuality, number> = { preview: 1024, full: 2048 };

/**
 * חלוקת השטח לאריחים (chunks).
 *
 * **חובה מעל קילומטר רבוע** לפי תקציב הביצועים: mesh יחיד שפרוש על 9 קמ״ר מקבל
 * bounding sphere שמכסה את כל העולם, ולכן ה־frustum culling של three לעולם אינו
 * מסלק אותו — כל 320 אלף המשולשים היו מרונדרים בכל פריים, שלוש פעמים (צבע, צל
 * ומעבר ה־normal של GTAO), גם כשרובם מאחורי הגב.
 *
 * ‏`chunks` הוא מספר האריחים בכל ציר ו־`segments` החלוקה בתוך אריח. במצב `full`
 * זה 10×10 אריחים של 300 מ׳ בחלוקה של 40 — כלומר 7.5 מ׳ בין קודקודים, קרוב
 * ל־7.8 מ׳ שהתקציב נוקב בהם, ו־320 אלף משולשים בסך הכול.
 */
export const TERRAIN_CHUNKS: Record<WorldQuality, { chunks: number; segments: number }> = {
  preview: { chunks: 6, segments: 16 },
  full: { chunks: 10, segments: 40 },
};

/** החלוקה האפקטיבית של כל הגזרה — משמשת את חצאית השטח כדי להתלכד בתפר */
export const TERRAIN_SEGMENTS: Record<WorldQuality, number> = {
  preview: TERRAIN_CHUNKS.preview.chunks * TERRAIN_CHUNKS.preview.segments,
  full: TERRAIN_CHUNKS.full.chunks * TERRAIN_CHUNKS.full.segments,
};

export type Disposable = { dispose: () => void };

/**
 * רישום מפורש של כל מה שצריך שחרור.
 *
 * קודם לכן הפירוק נשען על `scene.traverse` שטיפל ב־`THREE.Mesh` בלבד, ולכן
 * ה־DepthTexture של מפת הצל — כ־17MB זיכרון GPU ב־2048² — לא שוחרר לעולם, וכך
 * גם ה־PointLight של הפנס. מערך מפורש שממלאים בזמן הבנייה סוגר את הפער הזה גם
 * עבור אובייקטים שיתווספו בעתיד.
 */
export class DisposalRegistry {
  private readonly items: Disposable[] = [];

  add(...items: (Disposable | null | undefined)[]) {
    items.forEach((item) => { if (item) this.items.push(item); });
  }

  /** רושם mesh על כל מה שתלוי בו: גיאומטריה וחומרים */
  addMesh(mesh: THREE.Mesh | THREE.InstancedMesh) {
    this.add(mesh.geometry);
    (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).forEach((material) => this.add(material));
  }

  get size() {
    return this.items.length;
  }

  disposeAll() {
    this.items.forEach((item) => {
      try {
        item.dispose();
      } catch {
        // פירוק חייב להמשיך גם אם משאב בודד כבר שוחרר.
      }
    });
    this.items.length = 0;
  }
}

/**
 * טעינת טקסטורה פעם אחת לכל נתיב, עם clone לכל ערך repeat.
 *
 * הקלון חולק את ה־Source עם המקור, ולכן WebGLTextures מעלה את התמונה ל־GPU פעם
 * אחת בלבד. תנאי: פרמטרי הדגימה (wrap/anisotropy/filters) חייבים להיות זהים בין
 * הקלונים.
 */
type TextureEntry = {
  base: THREE.Texture;
  loaded: boolean;
  pending: THREE.Texture[];
  /** מי שממתין לתמונה עצמה — למשל מדידת הבהירות הממוצעת של האלבדו */
  listeners: ((texture: THREE.Texture) => void)[];
};

export class TextureCache {
  private readonly entries = new Map<string, TextureEntry>();
  private readonly loader = new THREE.TextureLoader();
  private readonly anisotropy: number;
  private readonly registry: DisposalRegistry;

  constructor(anisotropy: number, registry: DisposalRegistry) {
    this.anisotropy = anisotropy;
    this.registry = registry;
  }

  /** אותה רמת אניסוטרופיה גם לטקסטורות שנוצרות בקוד ולא נטענות מקובץ */
  get maxAnisotropy() {
    return this.anisotropy;
  }

  load(path: string, repeatX: number, repeatY: number, colorTexture = false) {
    let entry = this.entries.get(path);
    if (!entry) {
      const created: TextureEntry = {
        base: this.loader.load(path, () => {
          created.loaded = true;
          created.pending.forEach((clone) => { clone.needsUpdate = true; });
          created.pending.length = 0;
          created.listeners.forEach((listener) => listener(created.base));
          created.listeners.length = 0;
        }),
        loaded: false,
        pending: [],
        listeners: [],
      };
      created.base.wrapS = THREE.RepeatWrapping;
      created.base.wrapT = THREE.RepeatWrapping;
      created.base.anisotropy = this.anisotropy;
      if (colorTexture) created.base.colorSpace = THREE.SRGBColorSpace;
      entry = created;
      this.entries.set(path, created);
      this.registry.add(created.base);
    }
    const texture = entry.base.clone();
    texture.repeat.set(repeatX, repeatY);
    if (!entry.loaded) {
      // Texture.copy מסמן needsUpdate ולכן הקלון נולד עם version > 0. לפני
      // שהתמונה הגיעה זה גורם ל־WebGLTextures לנסות להעלות אותה בכל פריים.
      texture.version = 0;
      entry.pending.push(texture);
    }
    // כל קלון נרשם, אחרת dispose() משאיר דליפה.
    this.registry.add(texture);
    return texture;
  }

  /**
   * קריאה חוזרת ברגע שהתמונה עצמה זמינה.
   *
   * נדרש למי שצריך לקרוא את הפיקסלים ולא רק לדגום אותם ב־GPU — כרגע מדידת
   * הבהירות הממוצעת של האלבדו, שממנה נגזרת עוצמת החיפוי של הקרקע.
   */
  whenLoaded(path: string, listener: (texture: THREE.Texture) => void) {
    const entry = this.entries.get(path);
    if (!entry) return;
    if (entry.loaded) listener(entry.base);
    else entry.listeners.push(listener);
  }

  clear() {
    this.entries.clear();
  }
}

/** מה שכל בונה עולם מקבל */
export type WorldContext = {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  /**
   * ה־renderer נדרש לבניית ה־env map: `PMREMGenerator` מחייב הקשר WebGL אמיתי,
   * וזו הדרך היחידה שאור השמיים שהחניך רואה בכיפה יהיה גם האור שממלא את הצללים.
   */
  renderer: THREE.WebGLRenderer;
  mission: MissionConfig;
  quality: WorldQuality;
  textures: TextureCache;
  registry: DisposalRegistry;
  /** מספר מופעים בפועל אחרי החלת מכפיל הצפיפות */
  scaledCount: (full: number) => number;
  /** אובייקטים שדורשים עדכון בכל פריים (שערי מרחק ל־LOD) */
  onFrame: (update: (cameraPosition: THREE.Vector3) => void) => void;
  /**
   * דיווח התקדמות בניית העולם, 0–1.
   *
   * בניית שדה הגובה על גזרה של 9 קמ״ר היא מאות מילישניות של main thread. תקציב
   * הביצועים מגדיר חסימה מעל 300 מ״ש כתנאי כישלון, ולכן האריחים נבנים **על פני
   * פריימים** והמסך מציג התקדמות במקום להיראות תקוע.
   */
  onProgress?: (fraction: number) => void;
};
