import * as THREE from 'three';
import { GLSL_CLOUD_SHADOW, GLSL_HASH, GLSL_LUMA, GLSL_NOISE, GLSL_NO_TILE } from '../render/glsl';
import { measureMeanLinearLuminance } from '../render/textureStats';
import { createTerrainChunkGeometry, terrainChunkGrid } from '../terrain';
import { persistActiveTerrain } from '../terrainCache';
import { TERRAIN_CHUNKS, type WorldContext } from './context';

/**
 * חיפוי הקרקע — דגימה נטולת חזרתיות עם שכבות לפי שיפוע, גובה ולחות.
 *
 * הגרסה הקודמת דגמה את אותה טקסטורה באריח של 3.3 מ׳ על גזרה של 3 ק״מ, כלומר
 * כאלף חזרות לאורך הציר. אריח שחוזר הוא לא רק פגם אסתטי: העין קוראת מקצב סדיר
 * כתבנית שטח, והמדרון מקבל «פסים» שאינם קיימים בתבליט. שכבת מאקרו בהכפלה לא
 * פתרה את זה — היא רק שינתה את הבהירות של הדפוס, לא את הדפוס עצמו.
 *
 * כאן כל דגימה עוברת דרך `mzNoTile`: רשת משולשים במרחב ה־UV שבה כל צומת מגריל
 * הזזה **וסיבוב** לטקסטורה. אין מחזוריות בשום סקאלה, וגם הכיווניות של החצץ
 * משתנה בין אזורים.
 *
 * ⚠️ ערכי האריח, הפלטה והמסכות הם החלטה ויזואלית שלא אומתה מול חומר הקורס.
 */

/** אריח הפירוט הקרוב, במטרים — מה שנקרא ליד הרגליים */
export const FINE_TILE_METERS = 2.4;

/**
 * אריח הפירוט הגס, במטרים.
 *
 * גדול פי חמישה מהקרוב בכוונה: סלע וחצץ נקראים בגושים ולא בגרגרים, והדגימה הזו
 * משמשת גם כשכבת שבירה בסקאלה בינונית על קרקע שטוחה. אותן שלוש דגימות
 * משרתות את שני התפקידים ולכן אינן עולות דבר נוסף.
 */
export const COARSE_TILE_METERS = 13;

/**
 * אריח מפת החספוס, במטרים. **גס יותר מהאלבדו בכוונה**: בתדר של 2.4 מ׳ שינויי
 * החספוס הופכים לנצנוץ ספקולרי מנוקד שנראה כמו קרקע רטובה.
 */
export const ROUGHNESS_TILE_METERS = 7.5;

/**
 * אלבדו היעד של הקרקע בפלטה ניטרלית.
 *
 * ‏0.24 הוא אמצע הטווח של קרקע ים־תיכונית יבשה (0.15–0.25). הערך הזה, ולא
 * הבהירות הגולמית של הצילום, הוא מה שקובע כמה אור הקרקע מחזירה — ראו
 * `measureMeanLinearLuminance`.
 */
export const SURFACE_ALBEDO_TARGET = 0.185;

/**
 * כמה מהצבע המקורי של הצילום נשמר מעבר לפלטה.
 *
 * ‏0 = הצילום תורם בהירות בלבד והצבע כולו מהפלטה; 1 = הצבע החום של החצץ מבליע
 * את הפלטה. 0.55 משאיר את הגוונים החמים של האבנים הבודדות בלי שהם ישתלטו על
 * ההבחנה בין מדרון עשב למדרון סלע.
 */
export const CHROMA_KEEP = 0.55;

/** גבולות מסכת הסלע על השיפוע המנורמל (0..1 מול 0..55°) */
export const ROCK_MASK_START = 0.36;
export const ROCK_MASK_END = 0.62;

/** עוצמת מפת הנורמלים הראשית ושכבת המיקרו הפרוצדורלית */
export const TERRAIN_NORMAL_SCALE = 0.85;
export const MICRO_NORMAL_STRENGTH = 1.5;

/**
 * המרחקים שבהם פרטי הנורמל דועכים, במטרים.
 *
 * מעבר להם הפרט הוא תת־פיקסלי, וכל מה שהוא מוסיף הוא ריצוד ספקולרי בין פריימים.
 * דעיכה מפורשת נותנת מדרון רחוק חלק ורגוע — בדיוק מה שמאפשר לקרוא ממנו את קו
 * הרכס.
 */
export const MICRO_FADE_METERS: [number, number] = [14, 55];
export const NORMAL_FADE_METERS: [number, number] = [120, 620];

/**
 * גווני השכבות — מכפילים סביב 1.0 על הפלטה שנצרבה בצבעי הקודקוד.
 *
 * מכפיל ולא צבע מוחלט: הפלטה של `terrainColor` נושאת את המידע הניווטי (ערוץ,
 * אספקט, חשיפת סלע), והשכבות כאן מוסיפות עליה גיוון מקומי בלי למחוק אותו.
 */
export const LUSH_TINT: [number, number, number] = [0.66, 0.95, 0.48];
export const PARCHED_TINT: [number, number, number] = [1.06, 0.96, 0.64];
export const ROCK_TINT: [number, number, number] = [1.02, 0.97, 0.88];

export function buildTerrainMesh(ctx: WorldContext) {
  // ה־repeat נשאר 1 על הטקסטורות עצמן: כל הדגימות מחושבות בשיידר מקואורדינטת
  // עולם במטרים, ולכן אין תפר בין אריחי הגיאומטריה ואין תלות בגודל הגזרה.
  const albedoPath = './assets/textures/terrain/albedo.jpg';
  const albedo = ctx.textures.load(albedoPath, 1, 1, true);
  const normal = ctx.textures.load('./assets/textures/terrain/normal.jpg', 1, 1);
  const roughness = ctx.textures.load('./assets/textures/terrain/roughness.jpg', 1, 1);

  const uniforms = {
    uFineScale: { value: 1 / FINE_TILE_METERS },
    uCoarseScale: { value: 1 / COARSE_TILE_METERS },
    uRoughScale: { value: 1 / ROUGHNESS_TILE_METERS },
    /** מתעדכן ברגע שהתמונה נטענת; 0.12 הוא ערך הביניים עד אז */
    uSurfaceGain: { value: SURFACE_ALBEDO_TARGET / 0.12 },
    uChromaKeep: { value: CHROMA_KEEP },
    uLushTint: { value: new THREE.Color(...LUSH_TINT) },
    uParchedTint: { value: new THREE.Color(...PARCHED_TINT) },
    uRockTint: { value: new THREE.Color(...ROCK_TINT) },
    uMicroStrength: { value: MICRO_NORMAL_STRENGTH },
    uTime: { value: 0 },
  };

  const clockStart = performance.now();
  ctx.onFrame(() => {
    uniforms.uTime.value = (performance.now() - clockStart) / 1000;
  });

  ctx.textures.whenLoaded(albedoPath, (texture) => {
    uniforms.uSurfaceGain.value = SURFACE_ALBEDO_TARGET / measureMeanLinearLuminance(texture);
  });

  const material = new THREE.MeshStandardMaterial({
    // ‎0xffffff‎: הצבע מגיע מצבעי הקודקוד ומהשכבות בשיידר. צבע חומר נוסף היה גורם
    // מוכפל שלישי שמכהה את כל השטח.
    color: '#ffffff',
    vertexColors: true,
    roughness: 1,
    metalness: 0,
    map: albedo,
    normalMap: normal,
    roughnessMap: roughness,
    normalScale: new THREE.Vector2(TERRAIN_NORMAL_SCALE, TERRAIN_NORMAL_SCALE),
  });

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float aSlope;
        attribute float aHeight;
        varying float vSlopeNorm;
        varying float vHeightNorm;
        varying vec3 vTerrainWorld;
        varying float vTerrainDepth;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vSlopeNorm = aSlope;
        vHeightNorm = aHeight;
        vec4 mzWorld = modelMatrix * vec4( transformed, 1.0 );
        vTerrainWorld = mzWorld.xyz;
        vTerrainDepth = -( viewMatrix * mzWorld ).z;`);

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying float vSlopeNorm;
        varying float vHeightNorm;
        varying vec3 vTerrainWorld;
        varying float vTerrainDepth;
        uniform float uFineScale;
        uniform float uCoarseScale;
        uniform float uRoughScale;
        uniform float uSurfaceGain;
        uniform float uChromaKeep;
        uniform vec3 uLushTint;
        uniform vec3 uParchedTint;
        uniform vec3 uRockTint;
        uniform float uMicroStrength;
        uniform float uTime;
        ${GLSL_HASH}
        ${GLSL_NOISE}
        ${GLSL_LUMA}
        ${GLSL_NO_TILE}
        ${GLSL_CLOUD_SHADOW}`)
      /*
       * הצבע. סדר הפעולות: פירוט מהטקסטורה → שכבות לפי שיפוע → כתמי כיסוי
       * בסקאלות שונות → נרמול לאלבדו היעד.
       */
      .replace('#include <map_fragment>', `
        vec2 mzWorldUv = vTerrainWorld.xz;
        vec2 mzDdx = dFdx( mzWorldUv );
        vec2 mzDdy = dFdy( mzWorldUv );

        vec3 mzFine = mzNoTile( map, mzWorldUv * uFineScale, mzDdx * uFineScale, mzDdy * uFineScale );
        vec3 mzCoarse = mzNoTile( map, mzWorldUv * uCoarseScale, mzDdx * uCoarseScale, mzDdy * uCoarseScale );

        float mzRock = smoothstep( ${ROCK_MASK_START.toFixed(2)}, ${ROCK_MASK_END.toFixed(2)}, vSlopeNorm );
        vec3 mzTexel = mix( mzFine, mzCoarse, mzRock );

        // הדגימה הגסה משמשת פעם שנייה כשכבת שבירה בסקאלה של 13 מ׳ על שטח מתון,
        // בלי ולו דגימה אחת נוספת. על מדרון סלעי היא כבר הטקסטורה עצמה ולכן
        // תרומתה מבוטלת שם. מנורמלת סביב 1.0 — שכבה שמכפילה ישירות בבהירות
        // הצילום הייתה מכהה או מבהירה את השטח בפי שניים ומייצרת כתמים.
        float mzCoarseNorm = mzLuma( mzCoarse ) * uSurfaceGain / ${SURFACE_ALBEDO_TARGET.toFixed(3)};
        float mzBreakup = mix( mix( 1.0, mzCoarseNorm, 0.26 ), 1.0, mzRock );

        // כתמי כיסוי: שתי סקאלות שמפרקות את אחידות המדרון ומייצרות «אזורים»
        // שאפשר לזכור — לא רק שטח שנמשך.
        float mzPatch = mzFbm3( mzWorldUv * 0.0094 + 31.7 );
        float mzRegion = mzFbm2( mzWorldUv * 0.0017 - 12.4 );
        float mzCover = mzPatch * 0.62 + mzRegion * 0.38;
        float mzLush = smoothstep( 0.44, 0.71, mzCover ) * ( 1.0 - mzRock );
        float mzParched = smoothstep( 0.44, 0.73, 1.0 - mzCover ) * ( 1.0 - mzRock );
        float mzMottle = mzFbm2( mzWorldUv * 0.115 ) - 0.5;

        vec3 mzPalette = diffuseColor.rgb;
        mzPalette *= mix( vec3( 1.0 ), uLushTint, mzLush );
        mzPalette *= mix( vec3( 1.0 ), uParchedTint, mzParched );
        mzPalette *= mix( vec3( 1.0 ), uRockTint, mzRock );
        mzPalette *= 1.0 + mzMottle * 0.28;

        /*
         * הצילום הוא חצץ בניגודיות גבוהה — אבנים לבנות על עפר חום. בכיסוי צמחי
         * האבנים האלה **מכוסות**, ולכן עוצמת הפירוט נדחסת לפי הכיסוי במקום
         * שכל מדרון ייראה כמחפורת חצץ.
         */
        float mzTexLuma = mzLuma( mzTexel );
        float mzDetailRaw = mzTexLuma * uSurfaceGain;
        float mzDetailWeight = mix( 0.88, 0.62, mzLush ) * mix( 1.0, 1.2, mzRock );
        float mzDetail = mix( 1.0, mzDetailRaw, mzDetailWeight ) * mzBreakup;
        vec3 mzChroma = ( mzTexel - mzTexLuma ) * mix( 1.0, 0.5, mzLush );
        vec3 mzSurface = max( vec3( 0.0 ), mzPalette * mzDetail + mzChroma * uChromaKeep );
        /*
         * צל העננים מוחל על האלבדו ולא על האור הישיר. פיזית זהו קירוב, אך הוא
         * זול — אין מפת צל נוספת ואין מעבר רינדור נוסף — ובטווח שנבחר, עד 22%
         * האפלה, הוא בלתי ניתן להבחנה מהדבר האמיתי: מילוי השמיים ממילא מרכך כל
         * צל ענן בשטח פתוח.
         */
        diffuseColor.rgb = mzSurface * mzCloudShadow( mzWorldUv, uTime, 0.0017, 0.22 );`)
      .replace('#include <roughnessmap_fragment>', `
        float roughnessFactor = roughness;
        // חספוס: אבן חשופה מבריקה מעט יותר מקרקע עשבית, וכתם לח בערוץ כהה וחלק.
        float mzRoughTexel = texture2D( roughnessMap, mzWorldUv * uRoughScale ).g;
        roughnessFactor *= mix( 0.86 + mzRoughTexel * 0.16, 0.66 + mzRoughTexel * 0.2, mzRock );`)
      .replace('#include <normal_fragment_maps>', `
        vec3 mapN = mzNoTileNormal( normalMap, mzWorldUv * uFineScale, mzDdx * uFineScale, mzDdy * uFineScale );
        // דעיכת פרטים לפי מרחק: מעבר לטווח הזה הגבשושית תת־פיקסלית ומייצרת ריצוד.
        float mzNormalFade = 1.0 - smoothstep( ${NORMAL_FADE_METERS[0].toFixed(1)}, ${NORMAL_FADE_METERS[1].toFixed(1)}, vTerrainDepth );
        mapN.xy *= normalScale * mzNormalFade;

        /*
         * שכבת מיקרו־תבליט **פרוצדורלית** ולא טקסטורה נוספת: בתדר של פחות ממטר
         * כל אריח נראה, ורעש שנדגם מקואורדינטת עולם לעולם אינו חוזר. הגרדיאנט
         * נלקח בסימן הפוך, כמו בכל שדה גובה.
         */
        float mzMicroFade = ( 1.0 - smoothstep( ${MICRO_FADE_METERS[0].toFixed(1)}, ${MICRO_FADE_METERS[1].toFixed(1)}, vTerrainDepth ) ) * uMicroStrength;
        float mzM0 = mzValueNoise( mzWorldUv * 1.7 );
        float mzMx = mzValueNoise( ( mzWorldUv + vec2( 0.3, 0.0 ) ) * 1.7 );
        float mzMz = mzValueNoise( ( mzWorldUv + vec2( 0.0, 0.3 ) ) * 1.7 );
        mapN.xy -= vec2( mzMx - mzM0, mzMz - mzM0 ) * mzMicroFade;

        /*
         * שכבת תבליט בסקאלה של ~5 מ׳ — גלים, שקעים רדודים ומדרגות קטנות.
         *
         * **זו השכבה שמסתירה את פאות הגריד.** מש השטח מחולק כל 7.5 מ׳, ובגובה עין
         * של 1.7 מ׳ המשולשים האלה נקראים בבירור ככתמים משולשים על קרקע שטוחה —
         * «רצפה» ולא שטח. הפרעה בתדר שקרוב לתדר הגריד, אך אינה מיושרת אליו,
         * שוברת את הקריאה הזו בלי להוסיף ולו קודקוד אחד. היא דועכת רחוק יותר
         * מהמיקרו, מפני שבסקאלה הזו היא עדיין מעל גודל הפיקסל במאות מטרים.
         */
        float mzMesoFade = 1.0 - smoothstep( 60.0, 340.0, vTerrainDepth );
        float mzS0 = mzFbm2( mzWorldUv * 0.21 );
        float mzSx = mzFbm2( ( mzWorldUv + vec2( 1.6, 0.0 ) ) * 0.21 );
        float mzSz = mzFbm2( ( mzWorldUv + vec2( 0.0, 1.6 ) ) * 0.21 );
        mapN.xy -= vec2( mzSx - mzS0, mzSz - mzS0 ) * mzMesoFade * 2.6;

        normal = normalize( tbn * normalize( mapN ) );`);
  };

  /*
   * אריח לכל תא רשת, כל אחד עם bounding sphere משלו. זו הדרישה שבתקציב
   * הביצועים מעל קילומטר רבוע: mesh יחיד על 9 קמ״ר לעולם אינו נחתך מהפריסטום,
   * ולכן כל השטח מרונדר בכל פריים גם כשרובו מאחורי הגב.
   */
  const { chunks, segments } = TERRAIN_CHUNKS[ctx.quality];
  const grid = terrainChunkGrid(chunks, segments);
  const meshes: THREE.Mesh[] = [];

  /*
   * בנייה מדורגת. האריחים הקרובים לנקודת ההתחלה נבנים ראשונים ובאותו פריים,
   * והשאר נבנים על פני הפריימים הבאים — כך החניך רואה שטח מיד, ה־main thread
   * אינו נחסם לחצי שנייה, ומסך הטעינה מציג התקדמות אמיתית ולא ספינר.
   */
  const start = ctx.mission.start;
  const ordered = [...grid].sort((a, b) => {
    const distance = (chunk: typeof a) => Math.hypot(chunk.minX + chunk.size / 2 - start.x, chunk.minZ + chunk.size / 2 - start.z);
    return distance(a) - distance(b);
  });

  const addChunk = (bounds: (typeof ordered)[number]) => {
    const mesh = new THREE.Mesh(createTerrainChunkGeometry(bounds), material);
    mesh.receiveShadow = true;
    // הרכס מטיל צל על עצמו ועל השלוחה שמאחוריו — בדיוק כמו בסימולטור השטח, ובדיוק
    // הרמז שההערה על SHADOW_CAMERA_HALF_SPAN ב-lighting.ts מכנה "הרמז החזותי החזק
    // ביותר לזיהוי גבשושיות וגדודיות". תקציב מפת הצל (±150 מ׳ סביב השחקן) כבר מוגבל
    // לאריחים הקרובים בזכות ה-chunking, כך שזה אינו מחזיר את בעיית ה-mesh-יחיד
    // שה-chunking נבנה כדי למנוע.
    mesh.castShadow = true;
    // החומר משותף לכל האריחים ולכן נרשם פעם אחת בלבד, אחרי הלולאה.
    ctx.registry.add(mesh.geometry);
    ctx.scene.add(mesh);
    meshes.push(mesh);
  };

  const immediate = Math.min(ordered.length, IMMEDIATE_CHUNKS[ctx.quality]);
  for (let index = 0; index < immediate; index += 1) addChunk(ordered[index]);
  ctx.onProgress?.(immediate / ordered.length);

  let next = immediate;
  if (next < ordered.length) {
    ctx.onFrame(() => {
      if (next >= ordered.length) return;
      const until = Math.min(ordered.length, next + CHUNKS_PER_FRAME);
      for (; next < until; next += 1) addChunk(ordered[next]);
      ctx.onProgress?.(next / ordered.length);
      // האריח האחרון השלים את סריג הדגימה של הגזרה. מכאן הוא שווה שמירה:
      // הכניסה הבאה לאותה גזרה — ניסיון חוזר, או הפעלה חדשה של האפליקציה —
      // תקרא אותו מהאחסון במקום לדגום 162 אלף נקודות מחדש.
      if (next >= ordered.length) persistActiveTerrain();
    });
  } else {
    persistActiveTerrain();
  }

  ctx.registry.add(material);
  return meshes;
}

/** כמה אריחים נבנים מיד, לפני הפריים הראשון */
const IMMEDIATE_CHUNKS: Record<'preview' | 'full', number> = { preview: 36, full: 9 };

/** כמה אריחים נבנים בכל פריים אחרי הראשון */
const CHUNKS_PER_FRAME = 2;
