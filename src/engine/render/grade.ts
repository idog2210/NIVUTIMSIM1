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

    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      vec3 color = clamp(texel.rgb, 0.0, 1.0);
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
