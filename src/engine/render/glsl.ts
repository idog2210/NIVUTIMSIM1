/**
 * ספריית GLSL משותפת לחומרי העולם.
 *
 * הקבצים כאן אינם שיידר שלם אלא **מקטעים** שמוזרקים אל תוך `onBeforeCompile` של
 * חומרי three. הם מרוכזים במקום אחד מפני שאותה פונקציה בדיוק — הדגימה נטולת
 * החזרתיות, הרעש והרוח — נדרשת בקרקע, בסלעים ובצמחייה, ושכפול שלה היה מייצר
 * גרסאות שמתפצלות: קרקע שנעה ברוח בתדר אחד ועשב שנע באחר.
 *
 * כל השמות מקבלים תחילית `mz` כדי שלא יתנגשו בשמות של three עצמה.
 */

/** פונקציות hash זולות (Dave Hoskins, ‏CC0) — הבסיס לרעש ולדגימה נטולת החזרתיות */
export const GLSL_HASH = /* glsl */ `
float mzHash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
vec2 mzHash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}
vec3 mzHash32(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yxz + 33.33);
  return fract((p3.xxy + p3.yzz) * p3.zyx);
}
`;

/**
 * רעש ערכים ו־fbm.
 *
 * מספר האוקטבות קבוע בשם הפונקציה ולא פרמטר: לולאה עם חסם משתנה מונעת מהמהדר
 * לפרוס אותה, וזהו קוד שרץ פר־פרגמנט על כל המסך.
 */
export const GLSL_NOISE = /* glsl */ `
float mzValueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mzHash12(i),                  mzHash12(i + vec2(1.0, 0.0)), u.x),
    mix(mzHash12(i + vec2(0.0, 1.0)), mzHash12(i + vec2(1.0, 1.0)), u.x),
    u.y);
}
float mzFbm2(vec2 p) {
  return mzValueNoise(p) * 0.6667 + mzValueNoise(p * 2.03 + 17.1) * 0.3333;
}
float mzFbm3(vec2 p) {
  float v = mzValueNoise(p) * 0.5714;
  v += mzValueNoise(p * 2.03 + 17.1) * 0.2857;
  v += mzValueNoise(p * 4.11 - 8.3) * 0.1429;
  return v;
}
float mzFbm4(vec2 p) {
  float v = mzValueNoise(p) * 0.5333;
  v += mzValueNoise(p * 2.03 + 17.1) * 0.2667;
  v += mzValueNoise(p * 4.11 - 8.3) * 0.1333;
  v += mzValueNoise(p * 8.07 + 3.9) * 0.0667;
  return v;
}
`;

/**
 * דגימה נטולת חזרתיות (‏stochastic / hex‑tiling‎).
 *
 * **זו התשובה לדפוס האריח שנקרא על המדרון.** אריח של 3 מ׳ על גזרה של 3 ק״מ חוזר
 * אלף פעם, וכל עין קולטת את המקצב הזה מיד — ומה שגרוע יותר, היא קוראת אותו כתבנית
 * שטח אמיתית. הפתרון הוא רשת משולשים במרחב ה־UV: כל צומת מגריל **הזזה וסיבוב**
 * משלו לטקסטורה, וכל פרגמנט מערבב את שלושת הצמתים של המשולש שהוא נמצא בו. התוצאה
 * היא אותה טקסטורה, בלי שום מחזוריות נראית, בשלוש דגימות.
 *
 * המשקלים מוחדדים בחזקה רביעית: בלעדיה כל פרגמנט הוא ממוצע של שלוש דגימות בלתי
 * מתואמות, והממוצע מוחק את הניגודיות — הקרקע נראית מטושטשת. עם החידוד רוב שטח
 * המשולש מציג דגימה אחת, ורק רצועה צרה סביב הקצוות מערבבת.
 *
 * ‏`textureGrad` ולא `texture`: אחרי הסיבוב וההזזה הנגזרות של ה־UV אינן רציפות בין
 * תאים, ובחירת ה־mip האוטומטית הייתה מייצרת קו תפר חד בכל גבול תא.
 */
export const GLSL_NO_TILE = /* glsl */ `
void mzTriGrid(vec2 uv, out vec3 w, out vec2 v1, out vec2 v2, out vec2 v3) {
  // הטיית מרחב ה־UV לרשת משולשים שווי־צלעות
  vec2 skewed = mat2(1.0, 0.0, -0.57735027, 1.15470054) * (uv * 3.464);
  vec2 base = floor(skewed);
  vec3 t = vec3(fract(skewed), 0.0);
  t.z = 1.0 - t.x - t.y;
  if (t.z > 0.0) {
    w = vec3(t.z, t.y, t.x);
    v1 = base;
    v2 = base + vec2(0.0, 1.0);
    v3 = base + vec2(1.0, 0.0);
  } else {
    w = vec3(-t.z, 1.0 - t.y, 1.0 - t.x);
    v1 = base + vec2(1.0, 1.0);
    v2 = base + vec2(1.0, 0.0);
    v3 = base + vec2(0.0, 1.0);
  }
  // חידוד: שומר על הניגודיות של הטקסטורה במקום למרוח שלוש דגימות זו על זו
  w = w * w;
  w = w * w;
  w /= (w.x + w.y + w.z);
}

vec4 mzTileTap(sampler2D tex, vec2 cell, vec2 uv, vec2 ddx, vec2 ddy) {
  vec3 h = mzHash32(cell);
  float a = h.z * 6.2831853;
  float s = sin(a);
  float c = cos(a);
  mat2 rot = mat2(c, s, -s, c);
  return textureGrad(tex, rot * uv + h.xy, rot * ddx, rot * ddy);
}

vec3 mzNoTile(sampler2D tex, vec2 uv, vec2 ddx, vec2 ddy) {
  vec3 w;
  vec2 v1, v2, v3;
  mzTriGrid(uv, w, v1, v2, v3);
  return w.x * mzTileTap(tex, v1, uv, ddx, ddy).rgb
       + w.y * mzTileTap(tex, v2, uv, ddx, ddy).rgb
       + w.z * mzTileTap(tex, v3, uv, ddx, ddy).rgb;
}

/**
 * אותה דגימה למפת נורמלים, עם סיבוב הפוך על וקטור הנורמל עצמו.
 *
 * בלי הסיבוב ההפוך כיוון התאורה של כל תא היה שונה: אותה גבשושית הייתה מוארת
 * משמאל בתא אחד ומימין בשכן, וזה נקרא כרעש ולא כתבליט.
 */
vec3 mzTileTapNormal(sampler2D tex, vec2 cell, vec2 uv, vec2 ddx, vec2 ddy) {
  vec3 h = mzHash32(cell);
  float a = h.z * 6.2831853;
  float s = sin(a);
  float c = cos(a);
  mat2 rot = mat2(c, s, -s, c);
  vec3 n = textureGrad(tex, rot * uv + h.xy, rot * ddx, rot * ddy).xyz * 2.0 - 1.0;
  n.xy = mat2(c, -s, s, c) * n.xy;
  return n;
}

vec3 mzNoTileNormal(sampler2D tex, vec2 uv, vec2 ddx, vec2 ddy) {
  vec3 w;
  vec2 v1, v2, v3;
  mzTriGrid(uv, w, v1, v2, v3);
  return w.x * mzTileTapNormal(tex, v1, uv, ddx, ddy)
       + w.y * mzTileTapNormal(tex, v2, uv, ddx, ddy)
       + w.z * mzTileTapNormal(tex, v3, uv, ddx, ddy);
}
`;

/** לומיננס במרחב הליניארי — מקדמי Rec. 709 */
export const GLSL_LUMA = /* glsl */ `
const vec3 MZ_LUMA = vec3(0.2126, 0.7152, 0.0722);
float mzLuma(vec3 c) { return dot(c, MZ_LUMA); }
`;

/**
 * צל עננים על השטח.
 *
 * **הפרט היחיד שנותן לשטח פתוח קנה מידה.** מדרון של קילומטר בתאורה אחידה נקרא
 * כמשטח צבוע: אין בו דבר שמעיד על גודלו ואין בו תנועה. כתמי צל רכים שנעים על פניו
 * בקצב איטי הם מה שהופך אותו לנוף — הם מגלים את התבליט בכל מעבר, נותנים לעין
 * סימוכין לגודל, וקושרים את השמיים לקרקע.
 *
 * הפונקציה משתמשת באותו רעש שממנו נבנים העננים בכיפה, ולכן הכתמים בקרקע ובשמיים
 * הם בני אותה משפחה — אף שאינם מיושרים גיאומטרית זה לזה.
 */
export const GLSL_CLOUD_SHADOW = /* glsl */ `
float mzCloudShadow(vec2 worldXz, float time, float scale, float strength) {
  vec2 p = worldXz * scale + vec2(time * 0.0042, time * 0.0017);
  vec2 warp = vec2(mzFbm2(p * 0.5 + 3.1), mzFbm2(p * 0.5 - 8.4)) - 0.5;
  float n = mzFbm3(p + warp * 1.4);
  // אותו smoothstep שמגדיר את הענן בכיפה, כדי שהצל יהיה בגודל של ענן ולא של כתם
  float cloud = smoothstep(0.44, 0.70, n);
  return 1.0 - cloud * strength;
}
`;

/**
 * הזזת רוח לצמחייה, במרחב העולם.
 *
 * הרוח היא **גל שנע בשטח** ולא רעידה מקומית: אותו gust עובר על כל המדרון ומגיע
 * לעץ הבא כמה שניות אחר כך, וזה מה שהופך אלפי מופעים עצמאיים ליער אחד. `sway`
 * הוא 0 בבסיס הצמח ו־1 בקצהו, כך שהגזע נשאר נטוע.
 */
export const GLSL_WIND = /* glsl */ `
vec3 mzWindOffset(vec3 worldPosition, float sway, float time, float strength, vec2 direction) {
  float along = dot(worldPosition.xz, direction);
  // שני גלים באורכי גל שונים — הראשון gust ארוך, השני רעד עלים מהיר
  float gust = sin(along * 0.021 - time * 0.9) * 0.65
             + sin(along * 0.071 + time * 1.7) * 0.35;
  float flutter = sin(time * 5.3 + worldPosition.x * 0.9 + worldPosition.z * 0.7) * 0.22;
  float amount = (gust + flutter) * strength * sway * sway;
  return vec3(direction.x * amount, -abs(amount) * 0.22, direction.y * amount);
}
`;
