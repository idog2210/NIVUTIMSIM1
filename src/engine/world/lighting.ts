import * as THREE from 'three';
import { solarPosition, sunDirection } from '../sun';
import { SHADOW_MAP_SIZE, type WorldContext } from './context';

/**
 * חצי רוחב מצלמת הצל האורתוגונלית, במטרים.
 *
 * **הקטן דרמטית מ־570 והוצמד לחניך.** קופסה שמכסה את כל הגזרה נותנת 0.56 מ׳
 * לטקסל, ולכן צל של סלע ליד השביל, של שיח או של מדרגת סלע נמרח לכתם — בדיוק
 * הרמז החזותי החזק ביותר לזיהוי גבשושיות וגדודיות. קופסה של ±150 מ׳ נותנת
 * 0.146 מ׳ לטקסל באותה רזולוציה, והכיסוי מפסיק להיות תלוי בגודל העולם — תנאי
 * הכרחי אחרי המעבר לגזרה של 3 ק״מ.
 */
export const SHADOW_CAMERA_HALF_SPAN = 150;

/** המרחק שבו ה־DirectionalLight מוצב מהחניך, לאורך כיוון השמש */
export const SUN_DISTANCE_METERS = 420;

/** מרחק התזוזה שמעליו מפת הצל מרונדרת מחדש, במטרים */
export const SHADOW_REFRESH_DISTANCE_METERS = 10;

/**
 * עוצמת השמש בגובה 45°.
 *
 * הורדה מ־3.45 אחרי איזון האלבדו: הפלטה, צבע החומר וטקסטורת האלבדו הוכפלו זה
 * בזה לאלבדו אפקטיבי של כ־2%, והתאורה פיצתה על כך בעוצמות לא סבירות. עם פלטה
 * בלומיננס 0.8–0.85 ו־env map אמיתי, 2.6 נותנת מדרון מואר בערך sRGB של 0.45–0.55
 * במקום 0.15–0.2.
 */
export const SUN_REFERENCE_INTENSITY = 2.6;

/**
 * עוצמת אור השמיים ביום מלא.
 *
 * הורדה מ־1.28 ל־0.3: מילוי השמיים מגיע עכשיו מ־`scene.environment` שנבנה
 * מכיפת השמיים עצמה, ולכן HemisphereLight חזק היה סופר את אותו אור פעמיים
 * ומשטח את ההפרדה בין פאה מוארת לפאה מוצללת.
 */
export const HEMISPHERE_DAY_INTENSITY = 0.3;

/** טווח אלומת הפנס, במטרים — מגדיר את הראות בפועל בלילה */
export const TORCH_RANGE_METERS = 55;

export function buildLighting(ctx: WorldContext) {
  const position = solarPosition(ctx.mission.lighting);
  const direction = sunDirection(position);
  const night = position.elevationDegrees <= 0;
  const { ambientScale } = ctx.mission.lighting;

  const ambient = new THREE.AmbientLight(night ? '#9fb4c6' : '#d8e4e5', 0.12 * ambientScale);
  const hemisphere = new THREE.HemisphereLight(
    night ? '#2c3d55' : '#c9e0ec',
    // צבע הקרקע נגזר מפלטת `terrainColor` בפועל ואינו ניחוש: '#473e30' שהיה כאן
    // קודם לא היה קשור לשום צבע שהשטח מציג.
    night ? '#141a15' : '#9aa384',
    HEMISPHERE_DAY_INTENSITY * ambientScale,
  );
  ctx.scene.add(ambient, hemisphere);
  ctx.registry.add(ambient, hemisphere);

  /*
   * מקור אמת יחיד: מיקום ה־DirectionalLight וה־uniform של השמיים נגזרים שניהם
   * מ־solarPosition, ולכן הצל בסצנה מצביע בדיוק אל הדיסק שנראה בשמיים.
   */
  const sun = new THREE.DirectionalLight('#ffe7ba', 0);
  sun.position.set(direction.x * SUN_DISTANCE_METERS, Math.max(20, direction.y * SUN_DISTANCE_METERS), direction.z * SUN_DISTANCE_METERS);
  sun.target.position.set(0, 0, 0);
  // שמש נמוכה מאירה חלש: העוצמה נגזרת מגובה השמש ולא נקבעת ידנית.
  sun.intensity = night
    ? 0
    : SUN_REFERENCE_INTENSITY * Math.max(0.12, Math.sin((position.elevationDegrees * Math.PI) / 180) / Math.SQRT1_2);
  sun.castShadow = !night;
  const mapSize = SHADOW_MAP_SIZE[ctx.quality];
  sun.shadow.mapSize.set(mapSize, mapSize);
  sun.shadow.camera.left = -SHADOW_CAMERA_HALF_SPAN;
  sun.shadow.camera.right = SHADOW_CAMERA_HALF_SPAN;
  sun.shadow.camera.top = SHADOW_CAMERA_HALF_SPAN;
  sun.shadow.camera.bottom = -SHADOW_CAMERA_HALF_SPAN;
  sun.shadow.camera.near = 10;
  sun.shadow.camera.far = SUN_DISTANCE_METERS * 2.4;
  sun.shadow.bias = -0.00045;
  sun.shadow.normalBias = 0.035;
  /*
   * ‏`autoUpdate = false` הוא חיסכון ברינדור ולא בזיכרון: בלעדיו כל הסצנה —
   * השטח, אלפי העצים, העשב, השיחים והסלעים — מרונדרת מחדש לתוך מפת הצל **בכל
   * פריים**, גם כשהחניך עומד במקום.
   */
  sun.shadow.autoUpdate = false;
  sun.shadow.needsUpdate = true;
  ctx.scene.add(sun, sun.target);
  ctx.registry.add(sun, sun.shadow);

  if (!night) {
    const texel = (SHADOW_CAMERA_HALF_SPAN * 2) / mapSize;
    let lastX = Number.NEGATIVE_INFINITY;
    let lastZ = Number.NEGATIVE_INFINITY;
    ctx.onFrame((cameraPosition) => {
      // קוונטיזציה לגודל טקסל שלם — בלעדיה מפת הצל «שוחה» עם כל צעד של החניך
      // וקצוות הצללים מרצדים.
      const centreX = Math.round(cameraPosition.x / texel) * texel;
      const centreZ = Math.round(cameraPosition.z / texel) * texel;
      if (Math.hypot(centreX - lastX, centreZ - lastZ) < SHADOW_REFRESH_DISTANCE_METERS) return;
      lastX = centreX;
      lastZ = centreZ;
      sun.target.position.set(centreX, 0, centreZ);
      sun.position.set(
        centreX + direction.x * SUN_DISTANCE_METERS,
        Math.max(20, direction.y * SUN_DISTANCE_METERS),
        centreZ + direction.z * SUN_DISTANCE_METERS,
      );
      sun.target.updateMatrixWorld();
      sun.shadow.needsUpdate = true;
    });
  }

  if (night) buildTorch(ctx);
}

/**
 * פנס בקרן מוגבלת, צמוד למצלמה.
 *
 * הפנס נתלה על המצלמה עצמה ולא מעודכן בכל פריים: כך הוא נשאר מסונכרן לחלוטין עם
 * המבט גם כשהמצלמה מתעדכנת בתוך ה־CameraRig, בלי עוד callback לכל פריים.
 */
function buildTorch(ctx: WorldContext) {
  const torch = new THREE.SpotLight('#ffe9c4', 140, TORCH_RANGE_METERS, Math.PI / 7.5, 0.5, 1.2);
  torch.position.set(0, 0, 0);
  torch.target.position.set(0, 0, -1);
  ctx.camera.add(torch, torch.target);
  // ילד של המצלמה מרונדר רק כשהמצלמה עצמה נמצאת בגרף הסצנה.
  if (!ctx.camera.parent) ctx.scene.add(ctx.camera);
  ctx.registry.add(torch);
}
