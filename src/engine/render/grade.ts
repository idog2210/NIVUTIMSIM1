import * as THREE from 'three';
import type { MissionConfig } from '../../types';

/**
 * שכבת גרייד — lift / gamma / gain פר־ביומה.
 *
 * המטרה המעשית: אותה גזרה יכולה לקבל מראה מדברי, יערי או לילי בלי לגעת בחומרים
 * ובלי לשכפל את בניית העולם. עד כה `biome` היה שדה מטא־דאטה ללא שום צרכן; כאן
 * הוא הופך לפרמטר שמשנה את התמונה בפועל.
 *
 * ⚠️ ערכי הגרייד לא אומתו מול חומר הקורס — הם החלטה ויזואלית.
 */
export type GradeProfile = {
  lift: [number, number, number];
  gamma: [number, number, number];
  gain: [number, number, number];
  saturation: number;
};

export const BIOME_GRADE: Record<MissionConfig['biome'], GradeProfile> = {
  mountain: { lift: [0, 0, 0.004], gamma: [1, 1, 1.01], gain: [1.02, 1.01, 0.99], saturation: 1.04 },
  desert: { lift: [0.012, 0.006, -0.004], gamma: [0.98, 0.99, 1.04], gain: [1.07, 1.03, 0.93], saturation: 0.94 },
  forest: { lift: [-0.004, 0.004, 0], gamma: [1.02, 0.98, 1.01], gain: [0.96, 1.04, 0.97], saturation: 1.12 },
  night: { lift: [0.004, 0.008, 0.02], gamma: [1.08, 1.05, 0.96], gain: [0.62, 0.7, 0.94], saturation: 0.72 },
};

/**
 * עוצמת עקומת הניגודיות, הוויניאטה והגרעין.
 *
 * שלושתן יושבות בשלב הגרייד הקיים ולא בשלב נוסף: כל pass נוסף הוא קריאה וכתיבה
 * של פריים־באפר מלא, וכאן מדובר בשלוש נוסחאות שעולות פחות מהעברה אחת כזו.
 *
 * ⚠️ ערכים ויזואליים שלא אומתו מול חומר הקורס.
 */
export const CONTRAST_STRENGTH = 0.16;
export const VIGNETTE_STRENGTH = 0.3;
export const GRAIN_STRENGTH = 0.014;

/** חשיפת טון־המיפוג — זהה בדיוק ל-renderer.toneMappingExposure הקודם, כדי שהמעבר
 * לביצוע הטון־מיפוג כאן לא ישנה בהירות. */
export const TONE_MAPPING_EXPOSURE = 1.02;

export const GradeShader = {
  name: 'MitzpanGradeShader',
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uLift: { value: new THREE.Vector3() },
    uGamma: { value: new THREE.Vector3(1, 1, 1) },
    uGain: { value: new THREE.Vector3(1, 1, 1) },
    uSaturation: { value: 1 },
    uTime: { value: 0 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform vec3 uLift;
    uniform vec3 uGamma;
    uniform vec3 uGain;
    uniform float uSaturation;
    uniform float uTime;
    varying vec2 vUv;

    vec3 mzRRTAndODTFit( vec3 v ) {
      vec3 a = v * ( v + 0.0245786 ) - 0.000090537;
      vec3 b = v * ( 0.983729 * v + 0.4329510 ) + 0.238081;
      return a / b;
    }

    /*
     * טון־מיפוג ACES — אותה נוסחה בדיוק שTHREE.ACESFilmicToneMapping מבצע ברנדרר,
     * אבל כאן, מפורשות, לפני החיתוך ל-[0,1] ולא אחריו.
     *
     * קודם לכן ה-clamp הגולמי רץ ראשון על ה-half-float buffer וגילח כל ערך מעל 1.0
     * (דיסקת השמש, הבלום) לפני שהעקומה הסרטית קיבלה סיכוי להתעגל בעדינות — בדיוק
     * הטווח שה-HalfFloatType של ה-render target נבנה כדי לתפוס (ראו ההערה ב-
     * RenderPipeline.ts על ה-aaTarget) הלך לאיבוד לפני שהגיע לכאן.
     * renderer.toneMapping מושבת (NoToneMapping) בדיוק בגלל זה: הפעם היחידה
     * שדחיסת ה-HDR קורית היא כאן, מפורשות, לפני ויניאטה/גרעין — בדיוק סדר הפעולות
     * של Effects.tsx בסימולטור השטח (AO → Bloom → ToneMapping → Vignette → grain).
     */
    vec3 mzAcesFilmic( vec3 color ) {
      const mat3 mzAcesInput = mat3(
        vec3( 0.59719, 0.07600, 0.02840 ),
        vec3( 0.35458, 0.90834, 0.13383 ),
        vec3( 0.04823, 0.01566, 0.83777 )
      );
      const mat3 mzAcesOutput = mat3(
        vec3(  1.60475, -0.10208, -0.00327 ),
        vec3( -0.53108,  1.10813, -0.07276 ),
        vec3( -0.07367, -0.00605,  1.07602 )
      );
      color *= ${TONE_MAPPING_EXPOSURE.toFixed(2)} / 0.6;
      color = mzAcesInput * color;
      color = mzRRTAndODTFit( color );
      color = mzAcesOutput * color;
      return clamp( color, 0.0, 1.0 );
    }

    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      vec3 color = mzAcesFilmic(texel.rgb);
      color = uLift + color * (uGain - uLift);
      color = pow(max(color, vec3(0.0)), 1.0 / uGamma);

      /*
       * עקומת S סביב 0.5. ‏ACES מוציא תמונה שטוחה בכוונה כדי להשאיר מרחב לגרייד,
       * ובלי העקומה הזו האובך של 2.3 ק״מ שוטף גם את הטווח הקרוב והשטח נראה
       * «מכובס». הנוסחה smoothstep שומרת על השחור ועל הלבן ומעמיקה רק את האמצע,
       * ולכן היא אינה חותכת פרטים בצללים — שם יושבת קריאת המיקרו־תבליט.
       */
      color = mix(color, color * color * (3.0 - 2.0 * color), ${CONTRAST_STRENGTH.toFixed(3)});

      float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
      color = mix(vec3(luma), color, uSaturation);

      /*
       * ויניאטה עדינה. תפקידה מעשי ולא סגנוני: היא מחזירה את העין אל מרכז המסך,
       * שם יושבים הרטיקל ופרט השטח שמודדים אליו אזימוט, ומקזזת את הנטייה של עדשה
       * רחבה למשוך את המבט אל הפינות.
       */
      vec2 offset = vUv - 0.5;
      float vignette = 1.0 - dot(offset, offset) * ${(VIGNETTE_STRENGTH * 2.0).toFixed(3)};
      color *= clamp(vignette, 0.0, 1.0);

      /*
       * גרעין דק שמשתנה בין פריימים. הוא שובר את ה־banding שנוצר במדרג השמיים
       * ובאובך — מדרג רך על שמונה ביט מייצר טבעות נראות לעין — ומוסיף לתמונה את
       * המרקם שמבדיל בין רינדור לבין צילום.
       */
      float grain = fract(sin(dot(vUv * 1024.0 + uTime, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
      color += grain * ${GRAIN_STRENGTH.toFixed(4)};

      gl_FragColor = vec4(clamp(color, 0.0, 1.0), texel.a);
    }
  `,
};

export function applyGrade(uniforms: typeof GradeShader.uniforms, profile: GradeProfile) {
  uniforms.uLift.value.set(...profile.lift);
  uniforms.uGamma.value.set(...profile.gamma);
  uniforms.uGain.value.set(...profile.gain);
  uniforms.uSaturation.value = profile.saturation;
}
