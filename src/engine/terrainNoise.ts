/**
 * שכבת הרעש של שדה הגובה.
 *
 * הופרדה מ־`terrain.ts` מפני ששלוש שכבות שונות צורכות אותה — התבליט עצמו, מסכת
 * היער וחשיפת הסלע — וכל אחת מהן נבדקת בנפרד.
 *
 * **המעבר מ־value noise ל־gradient noise אינו ליטוש.** רעש ערכים על סריג יוצר
 * מקסימות ומינימות **על צמתי הסריג עצמו**, כלומר דפוס מרובע מיושר לצירים שנקרא
 * בשטח כמערכת רכסים מלאכותית בזווית קבועה. gradient noise מאפס את הערך בכל צומת
 * ונושא את המידע בשיפוע, ולכן אין לו כיוון מועדף.
 */

/** מחולל אקראי דטרמיניסטי (LCG) — אותו seed מחזיר בדיוק אותה סדרה */
export function seededRandom(seed: number) {
  let value = seed >>> 0;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 4294967296;
  };
}

/** ערבול שלמים (xxhash-style) — דטרמיניסטי, ללא תלות ב־Math.sin */
export function hashInt(ix: number, iz: number, seed: number) {
  let h = Math.imul(ix | 0, 0x27d4eb2d) ^ Math.imul(iz | 0, 0x165667b1) ^ Math.imul(seed | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

const TAU = Math.PI * 2;

/** האינטרפולציה החמישית של Perlin — נגזרת ראשונה ושנייה מתאפסות בצמתים */
const quintic = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

/**
 * gradient noise דו־ממדי בטווח [0,1] עם תוחלת 0.5.
 *
 * הערך בצומת הוא 0.5 בדיוק; מה שנושא את הצורה הוא כיוון הגרדיאנט האקראי בצומת,
 * ולכן אין למקסימות מיקום קבוע ביחס לסריג.
 */
export function gradientNoise(x: number, z: number, seed = 0) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const u = quintic(fx);
  const w = quintic(fz);

  const dot = (cx: number, cz: number) => {
    const angle = (hashInt(cx, cz, seed) / 4294967296) * TAU;
    return Math.cos(angle) * (x - cx) + Math.sin(angle) * (z - cz);
  };

  const n00 = dot(ix, iz);
  const n10 = dot(ix + 1, iz);
  const n01 = dot(ix, iz + 1);
  const n11 = dot(ix + 1, iz + 1);
  const nx0 = n00 + (n10 - n00) * u;
  const nx1 = n01 + (n11 - n01) * u;
  // טווח Perlin דו־ממדי הוא ±√2/2, ולכן 0.7071 ממרכז אותו בדיוק על [0,1].
  return (nx0 + (nx1 - nx0) * w) * 0.7071 + 0.5;
}

/**
 * ‏value noise — נשמר לצורך תאימות לצרכנים שאינם התבליט (ובדיקות ותיקות).
 * התבליט עצמו כבר אינו משתמש בו.
 */
export function valueNoise(x: number, z: number, seed = 0) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const u = quintic(x - ix);
  const w = quintic(z - iz);
  const at = (cx: number, cz: number) => hashInt(cx, cz, seed) / 4294967296;
  const a = at(ix, iz);
  const b = at(ix + 1, iz);
  const c = at(ix, iz + 1);
  const d = at(ix + 1, iz + 1);
  return (a + (b - a) * u) + ((c + (d - c) * u) - (a + (b - a) * u)) * w;
}

/** סכום אוקטבות של gradient noise, מנורמל ל־[0,1] סביב 0.5 */
export function fbm(x: number, z: number, octaves = 5, seed = 0) {
  let value = 0;
  let amplitude = 0.5;
  let frequency = 1;
  let normalizer = 0;
  for (let octave = 0; octave < octaves; octave += 1) {
    value += gradientNoise(x * frequency, z * frequency, seed + octave * 7919) * amplitude;
    normalizer += amplitude;
    amplitude *= 0.5;
    frequency *= 2.03;
  }
  return value / normalizer;
}

/**
 * ‏ridged multifractal: ‎1 − |2·noise − 1|‎ בכמה אוקטבות.
 *
 * זו הפונקציה שמייצרת **קווי רכס חדים** במקום גלים סינוסואידליים: הערך מגיע ל־1
 * בדיוק בקו שבו הרעש חוצה את 0.5, ויורד לשני הצדדים — כלומר קו רכס אמיתי עם
 * שלוחות היורדות ממנו, וזה מה שמאפשר לחניך לזהות «שלוחה» כקו עלייה.
 */
export function ridgedNoise(x: number, z: number, octaves = 3, seed = 0) {
  let value = 0;
  let amplitude = 0.5;
  let frequency = 1;
  let normalizer = 0;
  let weight = 1;
  for (let octave = 0; octave < octaves; octave += 1) {
    const signal = 1 - Math.abs(2 * gradientNoise(x * frequency, z * frequency, seed + octave * 6367) - 1);
    // שקלול לפי האוקטבה הקודמת — מרכז את הפירוט אל קווי הרכס ולא פורש אותו אחיד.
    const shaped = signal * signal * weight;
    weight = Math.max(0, Math.min(1, shaped * 1.6));
    value += shaped * amplitude;
    normalizer += amplitude;
    amplitude *= 0.55;
    frequency *= 2.17;
  }
  return value / normalizer;
}
