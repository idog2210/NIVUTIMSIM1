import * as THREE from 'three';
import { horizonColorFor } from '../atmosphere';
import { GLSL_HASH, GLSL_NOISE } from '../render/glsl';
import { SUN_ANGULAR_RADIUS_RADIANS, solarPosition, sunDirection } from '../sun';
import type { WorldContext } from './context';

/**
 * רדיוס כיפת השמיים, במטרים.
 *
 * חייב לעטוף את חצאית השטח כולה (5,600 מ׳) גם כשהחניך עומד בקצה הנגדי של גזרה
 * בת 3 ק״מ. נשאר בתוך מישור החיתוך הרחוק של המצלמה.
 */
export const SKY_RADIUS_METERS = 7200;

/**
 * גובה בסיס העננים ביחידות של כיוון המבט.
 *
 * העננים מוטלים על **מישור** בגובה קבוע ולא על הכיפה עצמה. ההבדל מכריע: על הכיפה
 * כל ענן שומר על אותו גודל זוויתי בכל גובה, וקו העננים נראה כטפט; על מישור הם
 * מתכנסים אל האופק בדיוק כפי שקורה בשמיים אמיתיים, וההתכנסות הזו היא רמז מרחק
 * בפני עצמו.
 */
const CLOUD_PLANE_HEIGHT = 1.0;

/** מהירות הנדידה של שתי שכבות העננים, ביחידות מישור לשנייה */
const CLOUD_DRIFT = 0.0042;

export function buildSky(ctx: WorldContext) {
  const position = solarPosition(ctx.mission.lighting);
  const direction = sunDirection(position);
  const night = position.elevationDegrees <= 0;
  const geometry = new THREE.SphereGeometry(
    SKY_RADIUS_METERS,
    ctx.quality === 'preview' ? 24 : 48,
    ctx.quality === 'preview' ? 12 : 24,
  );
  const uniforms = {
    /**
     * שלוש עצירות ולא שתיים.
     *
     * מעבר ליניארי בין אופק לזניט נותן שמיים שטוחים; באטמוספרה אמיתית הפיזור
     * הכחול מתחזק במהירות בעשרים המעלות הראשונות ואז כמעט נעצר. הצבע האמצעי
     * הוא מה שמייצר את העומק שהעין מזהה כ«שמיים» ולא כרקע מדורג.
     */
    topColor: { value: new THREE.Color(night ? '#0a1020' : '#3d7bb4') },
    midColor: { value: new THREE.Color(night ? '#131c30' : '#7fa8c6') },
    horizonColor: { value: new THREE.Color(horizonColorFor(position.elevationDegrees)) },
    sunColor: { value: new THREE.Color(night ? '#000000' : '#ffd59c') },
    // מקור אמת יחיד: אותו וקטור שממנו נגזר גם מיקום ה־DirectionalLight.
    uSunDirection: { value: new THREE.Vector3(direction.x, direction.y, direction.z) },
    /*
     * הרדיוס הזוויתי האמיתי של דיסק השמש (0.266°). הקוד הקודם השתמש ב־
     * pow(dot, 820) שנותן חצי־עוצמה ב־2.36° — פי 8.9 מהאמיתי, ולכן הדיסק
     * נקרא כערפילית ולא כגוף שאפשר לכוון אליו במצפן.
     */
    uSunAngularRadius: { value: SUN_ANGULAR_RADIUS_RADIANS },
    uCloudiness: { value: night ? 0.2 : 0.62 },
    uTime: { value: 0 },
  };

  const start = performance.now();
  ctx.onFrame(() => {
    uniforms.uTime.value = (performance.now() - start) / 1000;
  });

  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms,
    vertexShader: `
      varying vec3 vWorldPosition;
      void main() {
        vec4 worldPosition = modelMatrix * vec4(position, 1.0);
        vWorldPosition = worldPosition.xyz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 midColor;
      uniform vec3 horizonColor;
      uniform vec3 sunColor;
      uniform vec3 uSunDirection;
      uniform float uSunAngularRadius;
      uniform float uCloudiness;
      uniform float uTime;
      varying vec3 vWorldPosition;

      ${GLSL_HASH}
      ${GLSL_NOISE}

      /**
       * היטל כיוון המבט על מישור העננים.
       *
       * המרחק לאורך הקרן הוא זה שנחתך, ולא המכנה. חסימת המכנה משאירה מכפיל קבוע
       * לכל הכיוונים הנמוכים, וכל התבנית נמתחת אז לקרניים רדיאליות שיוצאות ממרכז
       * השמיים — פס אנכי לכל אזימוט. חסימת המרחק עוצרת את המתיחה ומשאירה את
       * הכיוון רציף.
       */
      vec2 cloudPlane(vec3 dir, float height) {
        float along = min(height / max(dir.y, 0.04), 14.0);
        return dir.xz * along;
      }

      /**
       * צפיפות שכבת עננים.
       *
       * ‏domain warping לפני ה־fbm הוא מה שהופך רעש לענן: בלעדיו הצורה סימטרית
       * וחוזרת, ואיתה מקבלים את הקצוות הכרוביים והחריצים שהעין מזהה כקומולוס.
       */
      float cloudLayer(vec2 p, float sharpness) {
        vec2 warp = vec2(mzFbm3(p * 0.42 + 11.3), mzFbm3(p * 0.42 - 7.9)) - 0.5;
        float n = mzFbm4(p + warp * 1.7);
        return smoothstep(0.5 - sharpness, 0.5 + sharpness, n);
      }

      void main() {
        vec3 direction = normalize(vWorldPosition);
        float h = direction.y;

        // מדרג בשלוש עצירות
        vec3 color = mix(horizonColor, midColor, smoothstep(-0.04, 0.22, h));
        color = mix(color, topColor, smoothstep(0.16, 0.78, h));

        float sunDot = dot(direction, uSunDirection);

        /*
         * פיזור סביב השמש בשתי אונות: אונה רחבה (Rayleigh) שמאירה חצי שמיים,
         * ואונה צרה (Mie) שמייצרת את ההילה הבוהקת סביב הדיסק. אונה אחת בלבד
         * נותנת או כתם בוהק ותלוש או שמיים שטופי אור בלי מוקד.
         */
        float wide = pow(max(0.0, sunDot) * 0.5 + 0.5, 6.0);
        float tight = pow(max(0.0, sunDot), 90.0);
        color += sunColor * (wide * 0.10 + tight * 0.5) * smoothstep(-0.1, 0.15, uSunDirection.y);

        // שתי שכבות עננים בגבהים שונים — הפרלקסה ביניהן היא מה שנותן נפח לשמיים
        vec2 drift = vec2(uTime * ${CLOUD_DRIFT.toFixed(5)}, uTime * ${(CLOUD_DRIFT * 0.4).toFixed(5)});
        vec2 lowPlane = cloudPlane(direction, ${CLOUD_PLANE_HEIGHT.toFixed(2)}) * 1.15 + drift;
        vec2 highPlane = cloudPlane(direction, ${(CLOUD_PLANE_HEIGHT * 2.6).toFixed(2)}) * 0.42 + drift * 0.45;

        float low = cloudLayer(lowPlane, 0.13);
        float high = cloudLayer(highPlane + 31.7, 0.2) * 0.55;

        /*
         * הצד המואר של הענן: דגימה שנייה של אותה שכבה, מוזזת אל עבר השמש. הפרש
         * הצפיפות בין הנקודה לשכנתה הוא בקירוב עומק החומר בכיוון האור — וממנו
         * מתקבלים גם השוליים הכסופים וגם הבסיס המוצל, בדגימה אחת נוספת.
         */
        vec2 toSun = normalize(uSunDirection.xz - direction.xz * 0.001 + vec2(1e-4)) * 0.42;
        float lit = cloudLayer(lowPlane + toSun, 0.13);
        float rim = clamp(low - lit, 0.0, 1.0);

        float density = clamp(low + high * (1.0 - low), 0.0, 1.0) * uCloudiness;
        // העננים נעלמים ממש על קו האופק — שם הם מתחת לראות המטאורולוגית
        density *= smoothstep(0.015, 0.16, h);

        vec3 cloudShadow = vec3(0.52, 0.55, 0.62);
        vec3 cloudLit = vec3(1.02, 1.0, 0.97);
        vec3 cloudColour = mix(cloudShadow, cloudLit, clamp(lit * 0.7 + rim * 1.4 + 0.22, 0.0, 1.0));
        cloudColour += sunColor * rim * 0.55;
        // אובך תחתון: ענן רחוק מקבל את צבע האופק בדיוק כמו רכס רחוק
        cloudColour = mix(horizonColor * 1.02, cloudColour, smoothstep(0.03, 0.34, h));
        color = mix(color, cloudColour, density);

        // דיסק בגודל זוויתי אמיתי: קצה חד ברוחב 0.0006 rad סביב 0.00464 rad.
        float ang = acos(clamp(sunDot, -1.0, 1.0));
        float disc = 1.0 - smoothstep(uSunAngularRadius * 0.94, uSunAngularRadius * 1.07, ang);
        // הדיסק מתעמעם מאחורי ענן, אך אינו נחסם לגמרי
        color += sunColor * disc * 6.0 * (1.0 - density * 0.85);

        gl_FragColor = vec4(color, 1.0);
      }
    `,
  });
  const dome = new THREE.Mesh(geometry, material);
  ctx.registry.addMesh(dome);
  ctx.scene.add(dome);
  buildEnvironment(ctx, material, geometry);
}

/**
 * מפת סביבה מכיפת השמיים עצמה.
 *
 * לפני כן לא היה `scene.environment` כלל, והמילוי בצללים סופק על ידי שני
 * ‏DirectionalLight ללא צל בכיוונים שרירותיים — כלומר משטח שנמצא **בצל השמש**
 * עדיין קיבל אור ישיר ואיבד את הפרדת התבליט, בדיוק הרמז שממנו החניך קורא
 * שלוחות וקווי רכס. כאן הצל מקבל מילוי כחלחל מכיוון השמיים, כפי שקורה בשטח.
 *
 * ה־PMREM נבנה על **סצנה ייעודית** ולא על סצנת המשחק: בשלב שבו `buildSky` רץ,
 * הקרקע והאורות כבר בסצנה, ו־`fromScene` עליה היה מחזיר env שגוי.
 */
function buildEnvironment(ctx: WorldContext, material: THREE.ShaderMaterial, geometry: THREE.BufferGeometry) {
  const skyScene = new THREE.Scene();
  const probe = new THREE.Mesh(geometry, material);
  skyScene.add(probe);
  const pmrem = new THREE.PMREMGenerator(ctx.renderer);
  try {
    const target = pmrem.fromScene(skyScene, 0, 1, SKY_RADIUS_METERS * 1.2);
    ctx.scene.environment = target.texture;
    ctx.registry.add(target);
  } catch {
    // הקשר WebGL שאבד באמצע הבנייה אינו סיבה להפיל את המשימה כולה.
  }
  pmrem.dispose();
  skyScene.remove(probe);
}
