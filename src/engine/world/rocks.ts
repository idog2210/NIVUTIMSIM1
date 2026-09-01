import * as THREE from 'three';
import { WORLD_HALF_SIZE } from '../coordinates';
import { GLSL_HASH, GLSL_LUMA, GLSL_NOISE, GLSL_NO_TILE } from '../render/glsl';
import { measureMeanLinearLuminance } from '../render/textureStats';
import { currentTerrainProfile, fbm, rockExposure, seededRandom, terrainHeight, terrainRelief, terrainSlopeDegrees } from '../terrain';
import { buildChunkedInstances } from './chunking';
import { registerColliders } from './colliders';
import type { WorldContext } from './context';
import { buildLocalScatter } from './detailScatter';
import { STEP_HEIGHT_METERS } from '../movement.config';

/** כמה מהרדיוס החזותי של הסלע נחשב לרדיוס ההתנגשות שלו. ⚠️ ערך מימוש, מיובא
 * ישירות מהקבוע המקביל בסימולטור השטח (ImprovedRocks.tsx: ROCK_RADIUS_FACTOR). */
const ROCK_COLLIDER_RADIUS_FACTOR = 0.8;

/** סלעים קטנים נחתכים במרחק; הסלעים הגדולים משמשים לעיתים כפרט זיהוי ולכן נשארים */
export const SMALL_ROCK_HIDE_DISTANCE_METERS = 280;

/**
 * חשיפת הסלע המזערית להצבת סלע.
 *
 * **זהו התיקון המרכזי בפיזור.** קודם לכן 170 סלעים הוצבו בקואורדינטות אקראיות
 * אחידות ללא שום תנאי שטח, בעוד `terrainColor` כבר חישב בדיוק היכן השטח הוא סלע
 * חשוף — ולכן היו בגזרה כתמי סלע צבועים בלי סלעים, וסלעים תלת־ממדיים באמצע
 * מדשאה שטוחה. `rockExposure` הוא מקור אמת אחד לשלושתם: הצביעה, ההצבה ושלילת
 * הצמחייה.
 */
export const MIN_ROCK_EXPOSURE = 0.35;

/** כמה מטרים סביב עוגן שסלעי האשכול מתפזרים. ⚠️ ערך מימוש, מיובא ישירות מהקבוע
 * המקביל בסימולטור השטח (ImprovedRocks.tsx, jitter מרחבי 3.6 מ׳). */
const CLUSTER_JITTER_METERS = 3.6;
/** סף חשיפת הסלע שמעליו אשכול נחשב "צפוף" ומקבל עד 4 סלעים נוספים במקום עד 3.
 * ⚠️ ערך מימוש: מקביל ל-zoneBoost>0.4 בסימולטור השטח, מותאם ל-rockExposure הקיים כאן. */
const CLUSTER_DENSE_EXPOSURE = 0.4;

/** מספרי הסלעים בגזרה של 9 קמ״ר, לפני מכפיל הצפיפות של הפרופיל */
export const SMALL_ROCK_COUNT = 1250;
export const LARGE_ROCK_COUNT = 420;

/** סלעי עוגן: פרטים בודדים בקוטר 4–6 מ׳ על קווי רכס בולטים */
export const ANCHOR_ROCK_COUNT = 4;

/**
 * אריח הטקסטורה על הסלע, במטרים.
 *
 * ההיטל הוא **תלת־מישורי במרחב העולם**, ולכן צפיפות הטקסלים זהה בסלע בקוטר 30
 * ס״מ ובסלע בקוטר 6 מ׳, ואין תפר UV על גוף קמור. כמו כן שני סלעים שכנים לעולם
 * אינם מציגים את אותו קטע טקסטורה, גם כשהם חולקים גיאומטריה.
 */
export const ROCK_TEXTURE_TILE_METERS = 2.8;

/** אלבדו היעד של הסלע — אבן גיר יבשה, בהירה מהקרקע שסביבה */
export const ROCK_ALBEDO_TARGET = 0.23;

type RockPlacement = {
  x: number;
  z: number;
  y: number;
  rotationX: number;
  rotationY: number;
  rotationZ: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  saturation: number;
  lightness: number;
};

/**
 * גוף סלע מעוות ברעש.
 *
 * גוף אפלטוני חשוף — דודקהדרון או איקוסהדרון — נקרא מיד כצורה גיאומטרית: כל
 * פאותיו זהות בגודלן והצללית שלו סימטרית. אותו גוף עם הזזה לאורך הנורמל לפי שדה
 * רעש מקבל בליטות, שקעים ומישורי שבירה שאינם חוזרים על עצמם, וכל וריאנט נראה
 * כאבן אחרת אף שכולם נבנו מאותו קוד.
 */
export function createRockGeometry(variant: number, detail: number, roughness: number, flat: boolean) {
  const geometry = new THREE.IcosahedronGeometry(1, detail);
  const position = geometry.getAttribute('position') as THREE.BufferAttribute;
  const seed = 13.77 * (variant + 1);
  const point = new THREE.Vector3();
  for (let index = 0; index < position.count; index += 1) {
    point.fromBufferAttribute(position, index);
    const normal = point.clone().normalize();
    // שלוש תדירויות: גוש, מישורי שבירה וחספוס. יחד הן נותנות סלע ולא כדור רועש.
    let displacement = Math.sin(point.x * 1.9 + seed) * Math.cos(point.y * 1.6 - seed * 0.7) * 0.5;
    displacement += Math.sin(point.z * 3.4 - seed * 1.3) * Math.cos(point.x * 2.8 + seed * 0.4) * 0.28;
    displacement += Math.sin(point.y * 6.1 + seed * 2.1) * Math.cos(point.z * 5.3 - seed) * 0.13;
    point.addScaledVector(normal, displacement * roughness);
    position.setXYZ(index, point.x, point.y, point.z);
  }
  position.needsUpdate = true;
  // ‏flat: סלע גירני נשבר במישורים. חלק: בזלת מעוגלת או אבן שגולגלה באפיק.
  if (flat) {
    const nonIndexed = geometry.toNonIndexed();
    geometry.dispose();
    nonIndexed.computeVertexNormals();
    nonIndexed.computeBoundingSphere();
    return nonIndexed;
  }
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

/**
 * חומר הסלע — היטל תלת־מישורי במרחב העולם.
 *
 * ‏UV של גוף אפלטוני נמתח בקטבים ונקרע בתפר, ובגוף מעוות הבעיה מחמירה. היטל לפי
 * שלושת מישורי העולם פותר את שניהם, ובנוסף הוא מה שמאפשר לכל המופעים לחלוק
 * גיאומטריה אחת בלי שייראו כמו העתקים: כל סלע דוגם קטע אחר של הטקסטורה לפי
 * מיקומו בעולם.
 */
function createRockMaterial(ctx: WorldContext) {
  const albedoPath = './assets/textures/terrain/albedo.jpg';
  const albedo = ctx.textures.load(albedoPath, 1, 1, true);
  const uniforms = {
    uRockScale: { value: 1 / ROCK_TEXTURE_TILE_METERS },
    uRockGain: { value: ROCK_ALBEDO_TARGET / 0.12 },
    /** גוון החזזית שמצטבר על פאות פונות־מעלה */
    uLichen: { value: new THREE.Color('#8d9268') },
  };
  ctx.textures.whenLoaded(albedoPath, (texture) => {
    uniforms.uRockGain.value = ROCK_ALBEDO_TARGET / measureMeanLinearLuminance(texture);
  });

  const material = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.88,
    metalness: 0,
    map: albedo,
  });

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        varying vec3 vRockWorld;
        varying vec3 vRockNormal;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        mat4 mzModel = modelMatrix;
        #ifdef USE_INSTANCING
          mzModel = modelMatrix * instanceMatrix;
        #endif
        vRockWorld = ( mzModel * vec4( transformed, 1.0 ) ).xyz;
        vRockNormal = normalize( mat3( mzModel ) * objectNormal );`);

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vRockWorld;
        varying vec3 vRockNormal;
        uniform float uRockScale;
        uniform float uRockGain;
        uniform vec3 uLichen;
        ${GLSL_HASH}
        ${GLSL_NOISE}
        ${GLSL_LUMA}
        ${GLSL_NO_TILE}`)
      .replace('#include <map_fragment>', `
        vec3 mzBlend = abs( normalize( vRockNormal ) );
        // חזקה שלישית מצמצמת את רצועת המעבר בין המישורים: מיזוג רחב נותן טשטוש
        // בדיוק על הקצוות, שם צפויה החדות הגדולה ביותר.
        mzBlend = mzBlend * mzBlend * mzBlend;
        mzBlend /= ( mzBlend.x + mzBlend.y + mzBlend.z );
        vec2 mzUvX = vRockWorld.zy * uRockScale;
        vec2 mzUvY = vRockWorld.xz * uRockScale;
        vec2 mzUvZ = vRockWorld.xy * uRockScale;
        vec3 mzRockTexel =
            texture2D( map, mzUvX ).rgb * mzBlend.x
          + texture2D( map, mzUvY ).rgb * mzBlend.y
          + texture2D( map, mzUvZ ).rgb * mzBlend.z;

        float mzRockLuma = mzLuma( mzRockTexel );
        vec3 mzRockChroma = ( mzRockTexel - mzRockLuma ) * 0.45;

        /*
         * חזזית: היא צומחת על פאות פונות־מעלה ומצטברת בשקעים, ולכן היא מסמנת את
         * הכיוון של הסלע. בלעדיה סלע הוא גוש אחיד, ואיתו הוא מקבל «ראש» ו«צד».
         */
        float mzUpFacing = smoothstep( 0.25, 0.9, normalize( vRockNormal ).y );
        float mzLichenPatch = smoothstep( 0.46, 0.72, mzFbm3( vRockWorld.xz * 0.55 + vRockWorld.y * 0.2 ) );
        float mzLichenMask = mzUpFacing * mzLichenPatch * 0.55;

        vec3 mzRockColour = diffuseColor.rgb * mzRockLuma * uRockGain + mzRockChroma;
        diffuseColor.rgb = mix( mzRockColour, uLichen * mzRockLuma * uRockGain * 1.25, mzLichenMask );`);
  };

  ctx.registry.add(material);
  return material;
}

function makeRockPlacement(
  x: number,
  z: number,
  random: () => number,
  group: { radius: number; base: number; spanX: number; spanY: number; spanZ: number },
): RockPlacement {
  const scaleY = 0.35 + random() * group.spanY;
  return {
    x,
    z,
    // הסלע שקוע בקרקע ולא מונח עליה: גוף שנוגע בדיוק במשיק נראה מודבק.
    y: terrainHeight(x, z) - group.radius * scaleY * 0.3,
    rotationX: random() * 0.7,
    rotationY: random() * Math.PI,
    rotationZ: random() * 0.7,
    scaleX: group.base + random() * group.spanX,
    scaleY,
    scaleZ: group.base + random() * group.spanZ,
    saturation: 0.06 + random() * 0.07,
    lightness: 0.66 + random() * 0.22,
  };
}

export function buildRocks(ctx: WorldContext) {
  const profile = currentTerrainProfile();
  const random = seededRandom(profile.seed ^ 8321);
  const span = WORLD_HALF_SIZE * 2 * 0.97;
  const material = createRockMaterial(ctx);

  const matrix = new THREE.Matrix4();
  const quaternion = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const euler = new THREE.Euler();
  const color = new THREE.Color();

  const density = profile.vegetation.rockDensity;
  const groups = [
    {
      name: 'small',
      count: ctx.scaledCount(Math.round(SMALL_ROCK_COUNT * density)),
      radius: 1.65,
      base: 0.6,
      spanX: 1.2,
      spanY: 0.65,
      spanZ: 1.35,
      // סלע קטן נשבר במישורים — ‎flat shading‎ עם פירוט נמוך
      geometry: scaled(createRockGeometry(1, 1, 0.32, true), 1.65),
      hide: SMALL_ROCK_HIDE_DISTANCE_METERS as number | undefined,
    },
    {
      name: 'large',
      count: ctx.scaledCount(Math.round(LARGE_ROCK_COUNT * density)),
      radius: 3.2,
      base: 1.0,
      spanX: 1.0,
      spanY: 0.75,
      spanZ: 1.1,
      geometry: scaled(createRockGeometry(2, 2, 0.26, false), 3.2),
      hide: undefined,
    },
  ];

  groups.forEach((group) => {
    const placements: RockPlacement[] = [];
    let attempts = 0;
    while (placements.length < group.count && attempts < group.count * 40) {
      attempts += 1;
      const x = (random() - 0.5) * span;
      const z = (random() - 0.5) * span;
      const exposure = rockExposure(x, z);
      if (exposure <= MIN_ROCK_EXPOSURE) continue;
      placements.push(makeRockPlacement(x, z, random, group));
      /*
       * אשכול, לא בודד. כל עוגן שהתקבל מוליד 0–3 (או 0–4 באזור צפוף) סלעים
       * נוספים בקרבתו, בלי לבחון אותם שוב מול הסף — בדיוק כמו בסימולטור השטח,
       * שם זה מה שהופך סלעים בודדים למקבצי בליטות טבעיים. תקציב group.count
       * נשמר: הלולאה הפנימית עוצרת ברגע שהוא מתמלא.
       */
      const dense = exposure > CLUSTER_DENSE_EXPOSURE;
      const clusterExtra = Math.floor(random() * (dense ? 4 : 3));
      for (let member = 0; member < clusterExtra && placements.length < group.count; member += 1) {
        const jitterX = x + (random() - 0.5) * 2 * CLUSTER_JITTER_METERS;
        const jitterZ = z + (random() - 0.5) * 2 * CLUSTER_JITTER_METERS;
        placements.push(makeRockPlacement(jitterX, jitterZ, random, group));
      }
    }
    buildChunkedInstances(ctx, {
      items: placements,
      positionOf: (rock) => rock,
      geometry: group.geometry,
      material,
      hideBeyondMeters: group.hide,
      write: (rock, index, mesh) => {
        euler.set(rock.rotationX, rock.rotationY, rock.rotationZ);
        quaternion.setFromEuler(euler);
        scale.set(rock.scaleX, rock.scaleY, rock.scaleZ);
        matrix.compose(new THREE.Vector3(rock.x, rock.y, rock.z), quaternion, scale);
        mesh.setMatrixAt(index, matrix);
        mesh.setColorAt(index, color.setHSL(0.1, rock.saturation, rock.lightness));
      },
    });
    registerColliders(`rocks-${group.name}`, placements.map((rock) => {
      const exposedHeight = group.radius * rock.scaleY * 0.7;
      return {
        x: rock.x,
        z: rock.z,
        radius: group.radius * ((rock.scaleX + rock.scaleZ) / 2) * ROCK_COLLIDER_RADIUS_FACTOR,
        topY: terrainHeight(rock.x, rock.z) + exposedHeight,
        climbable: exposedHeight < STEP_HEIGHT_METERS,
      };
    }));
  });

  buildAnchorRocks(ctx, material, random);
  buildPebbles(ctx, material);
}

/** מקנה־מידה על הגיאומטריה עצמה, כך שמטריצת המופע נושאת רק את היחס ולא את הגודל */
function scaled(geometry: THREE.BufferGeometry, factor: number) {
  geometry.scale(factor, factor, factor);
  geometry.computeBoundingSphere();
  return geometry;
}

/**
 * חלוקי אבן בטווח הקרוב.
 *
 * הקרקע נצבעת ומקבלת נורמלים, אבל היא נשארת **משטח**: בטווח של עשרה מטרים העין
 * מצפה לגופים שמטילים צל ומפרים את קו המשטח, ובלעדיהם המדרון נקרא כתמונה מתוחה
 * ולא כשטח שאפשר לדרוך עליו. אלה גם הפרטים שנעלמים ראשונים בכל מנוע, ולכן נוכחותם
 * היא בדיוק מה שמבדיל בין «סצנה» לבין «מקום».
 */
function buildPebbles(ctx: WorldContext, material: THREE.Material) {
  const profile = currentTerrainProfile();
  const matrix = new THREE.Matrix4();
  const quaternion = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const euler = new THREE.Euler();
  const color = new THREE.Color();

  buildLocalScatter<{ x: number; z: number; y: number; size: number; flat: number; rx: number; ry: number; rz: number; tint: number }>(ctx, {
    cellMeters: 12,
    radiusCells: 3,
    perCell: Math.max(8, ctx.scaledCount(Math.round(60 * profile.vegetation.rockDensity))),
    seed: profile.seed ^ 0x2c19,
    cellsPerFrame: 2,
    firstPassCells: 12,
    geometry: scaled(createRockGeometry(5, 1, 0.36, true), 0.17),
    material,
    castShadow: true,
    receiveShadow: true,
    itemHeight: 0.4,
    create: (x, z, random) => {
      const { slopeDegrees: slope } = terrainRelief(x, z);
      if (slope > 38) return null;
      // חלוקים נאספים בשקעים ובאפיקים ונשטפים ממדרון תלול — ולכן חשיפת הסלע
      // מגדילה את הסיכוי במקום לפסול אותו.
      const exposure = rockExposure(x, z, slope);
      /*
       * הפיזור **מקובץ** ולא אחיד. חלוקים אחידים על פני המדרון נקראים מיד כפריטים
       * שהונחו אחד־אחד, מפני שבטבע אבן נשטפת אל שקע או נשארת במקום שממנו נשברה —
       * ולכן היא תמיד בחברת אבנים אחרות. שדה רעש בסקאלה של ~3 מ׳ נותן בדיוק את
       * הכתמים האלה בלי לשנות את סך המופעים.
       */
      const patch = fbm(x * 0.33 + 41.2, z * 0.33 - 17.6, 2, 0x4d2b);
      if (random() > (0.1 + exposure * 0.75) * (0.35 + patch * 1.5)) return null;
      return {
        x,
        z,
        // הגובה החרוט נדגם אחרון, רק למועמד שהתקבל — ראו את ההערה ב־buildGrassBand
        y: terrainHeight(x, z) - 0.055,
        size: 0.34 + random() * 1.05,
        flat: 0.32 + random() * 0.4,
        rx: random() * Math.PI,
        ry: random() * Math.PI,
        rz: random() * Math.PI,
        tint: random(),
      };
    },
    write: (pebble, index, mesh) => {
      euler.set(pebble.rx, pebble.ry, pebble.rz);
      quaternion.setFromEuler(euler);
      scale.set(pebble.size, pebble.size * pebble.flat, pebble.size * (0.8 + pebble.tint * 0.4));
      matrix.compose(new THREE.Vector3(pebble.x, pebble.y, pebble.z), quaternion, scale);
      mesh.setMatrixAt(index, matrix);
      mesh.setColorAt(index, color.setHSL(0.09, 0.05 + pebble.tint * 0.08, 0.42 + pebble.tint * 0.3));
    },
  });
}

/**
 * סלעי עוגן — «הסלע הגדול שעל הרכס».
 *
 * פרט נקודתי בקוטר 4–6 מ׳ שנראה מרחוק, יושב על קו רכס בשטח פתוח, ורחוק מספיק
 * משאר הסלעים כדי שיהיה **בודד**. פרט שאינו בודד אינו יכול לשמש נקודת ציון.
 */
function buildAnchorRocks(ctx: WorldContext, material: THREE.Material, random: () => number) {
  const span = WORLD_HALF_SIZE * 2 * 0.75;
  const chosen: RockPlacement[] = [];
  let attempts = 0;
  while (chosen.length < ANCHOR_ROCK_COUNT && attempts < 40000) {
    attempts += 1;
    const x = (random() - 0.5) * span;
    const z = (random() - 0.5) * span;
    const slope = terrainSlopeDegrees(x, z);
    if (slope > 16) continue;
    // על קו רכס: הנקודה גבוהה מכל שכנותיה ברדיוס 45 מ׳ בשמונה כיוונים.
    const here = terrainHeight(x, z);
    let onRidge = true;
    for (let angle = 0; angle < 8 && onRidge; angle += 1) {
      const radians = (angle / 8) * Math.PI * 2;
      if (terrainHeight(x + Math.cos(radians) * 45, z + Math.sin(radians) * 45) > here) onRidge = false;
    }
    if (!onRidge) continue;
    if (chosen.some((rock) => Math.hypot(rock.x - x, rock.z - z) < 500)) continue;
    const scaleY = 0.8 + random() * 0.4;
    chosen.push({
      x,
      z,
      y: here - 0.6,
      rotationX: random() * 0.4,
      rotationY: random() * Math.PI,
      rotationZ: random() * 0.4,
      scaleX: 0.85 + random() * 0.3,
      scaleY,
      scaleZ: 0.85 + random() * 0.3,
      saturation: 0.08,
      lightness: 0.74,
    });
  }
  if (!chosen.length) return;

  const matrix = new THREE.Matrix4();
  const quaternion = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const euler = new THREE.Euler();
  const color = new THREE.Color();
  buildChunkedInstances(ctx, {
    items: chosen,
    positionOf: (rock) => rock,
    // קוטר 5 מ׳ — בטווח 4–6 מ׳ שהמשימה מגדירה לסלע עוגן.
    geometry: scaled(createRockGeometry(7, 2, 0.22, false), 2.5),
    material,
    write: (rock, index, mesh) => {
      euler.set(rock.rotationX, rock.rotationY, rock.rotationZ);
      quaternion.setFromEuler(euler);
      scale.set(rock.scaleX, rock.scaleY, rock.scaleZ);
      matrix.compose(new THREE.Vector3(rock.x, rock.y, rock.z), quaternion, scale);
      mesh.setMatrixAt(index, matrix);
      mesh.setColorAt(index, color.setHSL(0.1, rock.saturation, rock.lightness));
    },
  });
  registerColliders('rocks-anchor', chosen.map((rock) => {
    const exposedHeight = 2.5 * rock.scaleY - 0.6;
    return {
      x: rock.x,
      z: rock.z,
      radius: 2.5 * ((rock.scaleX + rock.scaleZ) / 2) * ROCK_COLLIDER_RADIUS_FACTOR,
      topY: terrainHeight(rock.x, rock.z) + exposedHeight,
      climbable: exposedHeight < STEP_HEIGHT_METERS,
    };
  }));
}
