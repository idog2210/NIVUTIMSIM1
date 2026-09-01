import * as THREE from 'three';
import { WATER_CLEARANCE_METERS } from '../movement.config';
import { GLSL_HASH, GLSL_NOISE } from '../render/glsl';
import { activeChannelNetwork, type ChannelNode } from '../terrain';
import type { WorldContext } from './context';

/** מהירות זרימה נומינלית — half-width שבו flowSpeed≈1. ⚠️ ערך מימוש: לרשת הידרולוגית
 * של הפרויקט אין את שדה widthMul הסינתטי של סימולטור השטח, ולכן מהירות הזרימה
 * כאן נגזרת ישירות מ-halfWidth האמיתי של הרשת במקום מרעש מלאכותי. */
export const WATER_REFERENCE_HALF_WIDTH_METERS = 6;
/** תחום מהירות הזרימה, זהה לזה שבסימולטור השטח (waterChannel.ts). */
export const WATER_MIN_FLOW_SPEED = 0.55;
export const WATER_MAX_FLOW_SPEED = 1.7;

function flowSpeedFor(halfWidth: number): number {
  return Math.max(WATER_MIN_FLOW_SPEED, Math.min(WATER_MAX_FLOW_SPEED, WATER_REFERENCE_HALF_WIDTH_METERS / Math.max(1, halfWidth)));
}

/** חצי-הרוחב הרטוב בפועל בצומת — ראו את ההערה המקבילה ב-ChannelNetwork.majorChannelWaterSurfaceAt (terrainHydrology.ts): halfWidth הוא רוחב התעלה, לא רוחב המים. */
function wetHalfWidthFor(node: ChannelNode): number {
  const incision = Math.max(0.5, node.surface - node.bed);
  return Math.min(node.halfWidth, (WATER_CLEARANCE_METERS * node.halfWidth) / incision);
}

/**
 * רצועת מים אחת מעל שרשרת צמתי אפיק — שני קודקודים לכל צומת (גדה שמאל/ימין),
 * בדיוק כמו createProfiledRibbon ב-trail.ts, אך עם attributes לזרימה ולעומק
 * במקום צבע קבוע.
 */
function buildChannelRibbon(nodes: ChannelNode[]): THREE.BufferGeometry | null {
  if (nodes.length < 2) return null;
  const positions: number[] = [];
  const uvs: number[] = [];
  const flowSpeeds: number[] = [];
  const depths: number[] = [];
  const indices: number[] = [];

  nodes.forEach((node, index) => {
    const previous = nodes[Math.max(0, index - 1)];
    const next = nodes[Math.min(nodes.length - 1, index + 1)];
    const dx = next.x - previous.x;
    const dz = next.z - previous.z;
    const length = Math.hypot(dx, dz) || 1;
    const nx = -dz / length;
    const nz = dx / length;
    const waterY = node.bed + WATER_CLEARANCE_METERS;
    const depth = Math.max(0.05, node.surface - node.bed);
    const flowSpeed = flowSpeedFor(node.halfWidth);
    const wetHalfWidth = wetHalfWidthFor(node);
    [-1, 1].forEach((side) => {
      positions.push(node.x + nx * wetHalfWidth * side, waterY, node.z + nz * wetHalfWidth * side);
      uvs.push(side < 0 ? 0 : 1, node.station * 0.35);
      flowSpeeds.push(flowSpeed);
      depths.push(depth);
    });
    if (index < nodes.length - 1) {
      const a = index * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, c, b, b, c, d);
    }
  });

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('aFlowSpeed', new THREE.Float32BufferAttribute(flowSpeeds, 1));
  geometry.setAttribute('aDepth', new THREE.Float32BufferAttribute(depths, 1));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * חומר המים — גלי פני שטח, נורמל־זרימה, Fresnel, צבע/קצף לפי עומק וניצוץ שמש,
 * ‏onBeforeCompile באותה שיטה כמו wind.ts/rocks.ts, מותאם מ-River.tsx בסימולטור
 * השטח (הספק, Task 6).
 *
 * ‏buildChannelRibbon בונה את הנורמלים כלפי מטה מבנייתה (אומת אמפירית בביקורת
 * Task 5), ו-`side: DoubleSide` הוא מה שמתקן זאת: three הופך את `normal`
 * ב-normal_fragment_begin לפי gl_FrontFacing. פרטורבציית האדוות למטה עובדת
 * במרחב העולם ומחליפה את `normal` לגמרי — ולכן היא מכפילה בעצמה ב-
 * gl_FrontFacing כדי לא לאבד את התיקון הזה.
 */
function createWaterMaterial(ctx: WorldContext): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0.05, 0.16, 0.19),
    roughness: 0.18,
    metalness: 0.05,
    transparent: true,
    side: THREE.DoubleSide,
    // מים רטובים ומחזירי אור נשענים על ה-IBL probe הרבה יותר מהחומרים הדוממים
    // סביבם (ברירת המחדל שם היא 1) — זה המנוף העיקרי שגורם למים להיראות
    // רפלקטיביים ולא צבועים בצבע שטוח, בלי מעבר החזרה נוסף.
    envMapIntensity: 1.45,
  });

  const uniforms = { uTime: { value: 0 } };
  const start = performance.now();
  ctx.onFrame(() => {
    uniforms.uTime.value = (performance.now() - start) / 1000;
  });

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float aFlowSpeed;
        attribute float aDepth;
        uniform float uTime;
        varying float vFlowSpeed;
        varying float vDepth;
        varying vec2 vWaterUv;
        varying vec3 vWPos;
        varying vec3 vWNormal;`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        /*
         * נורמל גיאומטרי במרחב העולם — לא במרחב המצלמה. הפרטורבציה בפרגמנט
         * (למטה) צריכה אותו כי normalMatrix אינו קיים בשיידר פרגמנט של three
         * (רק בזה של הקודקוד), בדיוק כמו בסימולטור השטח (River.tsx).
         */
        vWNormal = normalize(mat3(modelMatrix) * objectNormal);`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vFlowSpeed = aFlowSpeed;
        vDepth = aDepth;
        vWaterUv = uv;
        /*
         * גל פני שטח אמיתי — הזזה גיאומטרית, לא רק שיידר פרגמנט — בדיוק כמו
         * בסימולטור השטח (River.tsx). שני תדרים: איטי ורחב, ומהיר וקטן.
         */
        float mzWave = sin(uv.y * 0.9 - uTime * aFlowSpeed * 2.2) * 0.05
                     + sin(uv.y * 2.3 - uTime * aFlowSpeed * 3.6 + 1.7) * 0.02;
        transformed.y += mzWave;
        vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`);

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying float vFlowSpeed;
        varying float vDepth;
        varying vec2 vWaterUv;
        varying vec3 vWPos;
        varying vec3 vWNormal;
        uniform float uTime;
        ${GLSL_HASH}
        ${GLSL_NOISE}`)
      /*
       * Fresnel: כמעט־מראה בזוויות מבט משיקות, בדיוק כמו בסימולטור השטח —
       * זה מה שנותן למים להחזיר את השמיים במקום להיראות כצבע שטוח. מחושב
       * כאן על vWNormal/vWPos (מרחב עולם), לא על normal/vViewPosition (מרחב
       * מצלמה): normal עדיין לא מוגדר בנקודה הזו בשרשרת ה-#include של three
       * (מוגדר רק ב-normal_fragment_begin, שרץ אחרי roughnessmap_fragment).
       * מוכפל ב-gl_FrontFacing מאותה סיבה שמתועדת למעלה על הפונקציה.
       */
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        vec3 mzViewDir = normalize(cameraPosition - vWPos);
        vec3 mzFacedNormal = vWNormal * (gl_FrontFacing ? 1.0 : -1.0);
        float mzFresnel = pow(1.0 - clamp(dot(mzViewDir, normalize(mzFacedNormal)), 0.0, 1.0), 4.0);
        roughnessFactor = mix(roughnessFactor, 0.05, mzFresnel * 0.85);`)
      /*
       * נורמל־זרימה: רעש ערכים תלת-אוקטבי שנגלל לאורך ציר הזרימה, בדיוק כמו
       * בסימולטור השטח — זה מה שגורם לאדוות להיראות כזוחלות עם הזרם.
       * הפרטורבציה מוחלת על vWNormal (מרחב עולם) ומוקרנת בחזרה למרחב המצלמה
       * עם viewMatrix (לא normalMatrix, שאינו קיים כאן) — בדיוק כמו בסימולטור
       * השטח — ואז מוכפלת ב-gl_FrontFacing, ראו את הערת הביקורת על הפונקציה.
       */
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        vec3 mzRippleOffset = vec3((mzRipple - 0.5) * 0.35 * mzTurb, 0.0, (mzFbm3(mzFlowUv * 1.7) - 0.5) * 0.35 * mzTurb);
        vec3 mzRippledWorldNormal = normalize(vWNormal + mzRippleOffset);
        normal = normalize(mat3(viewMatrix) * mzRippledWorldNormal) * (gl_FrontFacing ? 1.0 : -1.0);`)
      /*
       * צבע לפי עומק — עמוק/רדוד/קרקעית רטובה — ומדף קצף שקוצר בעומק נמוך,
       * בדיוק כמו בסימולטור השטח. mzFlowV/mzFlowUv/mzRipple/mzTurb מחושבים
       * כאן, **לפני** color_fragment המקורי, כי גם הם וגם הקצף למטה משמשים גם
       * את normal_fragment_maps שלמעלה — שרץ, בשרשרת ה-#include האמיתית של
       * three, אחרי color_fragment ולא לפניו.
       */
      .replace('#include <color_fragment>', `
        float mzFlowV = vWaterUv.y - uTime * vFlowSpeed * 0.2;
        vec2 mzFlowUv = vec2(vWaterUv.x * 6.0, mzFlowV * 18.0);
        float mzRipple = mzFbm3(mzFlowUv) * 0.6667 + mzFbm3(mzFlowUv * 2.03 + 17.1) * 0.3333;
        float mzTurb = mix(0.85, 1.6, smoothstep(0.6, 1.6, vFlowSpeed));

        #include <color_fragment>
        vec3 mzDeep = vec3(0.02, 0.07, 0.09);
        vec3 mzShallow = vec3(0.10, 0.28, 0.27);
        vec3 mzWetBed = vec3(0.16, 0.22, 0.16);
        float mzDeepMix = smoothstep(0.0, 1.3, vDepth);
        vec3 mzWaterColor = mix(mix(mzWetBed, mzShallow, smoothstep(0.0, 0.35, vDepth)), mzDeep, mzDeepMix);
        float mzBankFoam = 1.0 - smoothstep(0.0, 0.18, vDepth);
        float mzSpeedFoam = smoothstep(1.35, 1.7, vFlowSpeed) * step(0.5, mzRipple);
        float mzStreakFoam = smoothstep(0.72, 0.88, mzFbm3(vec2(vWaterUv.x * 3.0, mzFlowV * 4.0)));
        float mzFoam = clamp(mzBankFoam + mzSpeedFoam * 0.6 + mzStreakFoam * 0.3, 0.0, 1.0) * (1.0 - mzDeepMix * 0.6);
        diffuseColor.rgb = mix(mzWaterColor, vec3(0.92), mzFoam);
        diffuseColor.a = mix(0.4, 0.94, mzDeepMix);`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        /*
         * ניצוץ שמש — sparkle אמיסיבי שנגלל במורד הזרם ומתחדד ב-Fresnel, כדי
         * שיקרא כאור שקורן מן האדוות בלי תלות בכיוון האור עצמו.
         */
        float mzGlintA = mzFbm3(mzFlowUv * 3.1 + uTime * 0.4);
        float mzGlintB = mzFbm3(mzFlowUv * 5.7 - uTime * 0.6 + 4.2);
        float mzGlint = pow(mzGlintA * mzGlintB, 3.0) * pow(mzFresnel, 2.0);
        reflectedLight.directDiffuse += vec3(1.0, 0.96, 0.85) * mzGlint * 2.5;`);
  };

  return material;
}

/**
 * בונה רצועת מים מעל כל אחד מהאפיקים הראשיים בלבד (majorChannels, סדר שטרהלר 0)
 * — רוב מאות האפיקים בגזרה נשארים ואדיות יבשות בכוונה, ראו הספק.
 */
export function buildWater(ctx: WorldContext): THREE.MeshStandardMaterial | null {
  const majorChannels = activeChannelNetwork().majorChannels;
  if (!majorChannels.length) return null;

  const material = createWaterMaterial(ctx);
  ctx.registry.add(material);

  let built = false;
  majorChannels.forEach((channel) => {
    const geometry = buildChannelRibbon(channel.nodes);
    if (!geometry) return;
    built = true;
    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    ctx.registry.add(geometry);
    ctx.scene.add(mesh);
  });

  return built ? material : null;
}
