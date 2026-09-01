/**
 * מרשם התנגשויות מישורי — עיגולים על מישור XZ שמייצגים סלעים וגזעי עצים.
 *
 * מקביל ל-`markerRegistry` הרעיוני של הפרויקט האחות (Terrain): בוני העולם רושמים
 * את הפריטים שהציבו, ושכבת התנועה (worldProbe.ts) פותרת נגדם כל פריים. מפתחות
 * הבעלים קבועים (`'rocks-small'`, `'trees'` וכו') ולכן קריאה חוזרת ל-registerColliders
 * באותו מפתח פשוט מחליפה את הרשימה הקודמת — אין צורך ב-unregister בעת בנייה מחדש
 * של העולם, כל עוד מפתח הבעלים יציב.
 */
export type Collider = {
  x: number;
  z: number;
  radius: number;
  /** גובה העולם של קודקוד העצם. השמט לחסימה קשה תמיד (עצים). מאפשר "טיפוס" לסלעים נמוכים. */
  topY?: number;
  /** אם true, השחקן עולה על העצם (הקרקע מתרוממת בתוך הרדיוס) במקום שהעצם יחסום אותו. */
  climbable?: boolean;
};

const groups = new Map<string, Collider[]>();
let flat: Collider[] = [];

function rebuild(): void {
  flat = ([] as Collider[]).concat(...groups.values());
}

export function registerColliders(ownerId: string, colliders: Collider[]): void {
  groups.set(ownerId, colliders);
  rebuild();
}

function getColliders(): Collider[] {
  return flat;
}

/** ⚠️ ערך מימוש: כמה פעמים לפתור דחיפה בכל קריאה — מאפשר לאשכול colliders חופפים להתכנס לנקודה יציבה אחת. */
const RESOLVE_ITERATIONS = 4;

/**
 * דוחפת (x, z) חזרה מחוץ לכל collider קשה (לא-climbable) שהוא חופף, לאורך נורמל
 * החדירה. מקביל ל-pushOutOfColliders של Terrain — ראו colliderRegistry.ts שם.
 */
export function pushOutOfColliders(x: number, z: number, playerRadius: number): { x: number; z: number } {
  let px = x;
  let pz = z;
  for (let iteration = 0; iteration < RESOLVE_ITERATIONS; iteration += 1) {
    let moved = false;
    for (const collider of getColliders()) {
      if (collider.climbable) continue;
      const dx = px - collider.x;
      const dz = pz - collider.z;
      const minDist = collider.radius + playerRadius;
      const distSq = dx * dx + dz * dz;
      if (distSq < minDist * minDist && distSq > 1e-8) {
        const dist = Math.sqrt(distSq);
        const push = minDist - dist;
        px += (dx / dist) * push;
        pz += (dz / dist) * push;
        moved = true;
      }
    }
    if (!moved) break;
  }
  return { x: px, z: pz };
}

/**
 * תוספת הגובה מעל `groundY` כשעומדים בתוך רדיוס סלע climbable — עולה חלק לעבר
 * ה-topY שלו ככל שמתקרבים למרכזו. מחזירה 0 כשאין סלע כזה בקרבת מקום.
 */
export function climbLiftAt(x: number, z: number, groundY: number): number {
  let lifted = groundY;
  for (const collider of getColliders()) {
    if (!collider.climbable || collider.topY === undefined) continue;
    const dx = x - collider.x;
    const dz = z - collider.z;
    const dist = Math.sqrt(dx * dx + dz * dz);
    if (dist < collider.radius) {
      const t = 1 - dist / collider.radius;
      lifted = Math.max(lifted, groundY + (collider.topY - groundY) * t);
    }
  }
  return lifted - groundY;
}
