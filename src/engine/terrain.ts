import * as THREE from 'three';
import { WORLD_HALF_SIZE, WORLD_SIZE_METERS } from './coordinates';
import { SLOPE_SAMPLE_METERS, WATER_CLEARANCE_METERS } from './movement.config';
import { buildChannelNetwork, type ChannelNetwork } from './terrainHydrology';
import { fbm, seededRandom } from './terrainNoise';
import { buildTrailCorridor, type TrailCorridor } from './terrainTrail';
import { MEDITERRANEAN_HILLS, type PeakSpec, type SaddleSpec, type TerrainProfile } from './terrainProfile';

export { fbm, gradientNoise, ridgedNoise, seededRandom, valueNoise } from './terrainNoise';
export * from './terrainProfile';
export type { Channel, ChannelNode, ChannelNetwork } from './terrainHydrology';

const gaussian = (x: number, z: number, cx: number, cz: number, spread: number, height: number) => {
  const dx = x - cx;
  const dz = z - cz;
  return height * Math.exp(-(dx * dx + dz * dz) / (2 * spread * spread));
};

const smoothstep = (edge0: number, edge1: number, value: number) => {
  const t = Math.max(0, Math.min(1, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
};

/**
 * שדה גובה שנבנה מפרופיל.
 *
 * `heightAt` היא הפונקציה שכל המוצר קורא — היא נשארת **אנליטית** בחתימה
 * ‎(x,z)=>number‎, בלי טבלת חיפוש ובלי מצב, כדי שארבעת הצרכנים הבלתי תלויים
 * (תנועה, רצועות השביל, הצבת צמחייה, ציור המפה) ימשיכו לקרוא בדיוק אותו ערך.
 * `baseAt` הוא התבליט לפני חריטת הניקוז, והוא מה שרשת האפיקים נבנתה עליו.
 */
export type HeightField = {
  profile: TerrainProfile;
  baseAt: (x: number, z: number) => number;
  heightAt: (x: number, z: number) => number;
  network: ChannelNetwork;
  /** מסדרון הדרך — קיים רק בגזרה שנסקרה */
  corridor: TrailCorridor | null;
};

/**
 * פריסת המסות והפאזות של הגזרה, לפי ה־seed.
 *
 * **זה מה שהופך seed חדש לעולם חדש ולא לאותו עולם עם רעש אחר.** קודם לכן ה־seed
 * החליף רק את שדות הרעש, בעוד ארבע המסות הגאוסיאניות, האכף ופאזות הגלים נשארו
 * במקומן — ולכן שני seed שונים נתנו שלד גובה כמעט זהה (מתאם 0.84) והחניך יכול
 * היה לזכור «ההר הגדול קדימה־ימינה» ולהעביר את הזיכרון בין ניווטים.
 *
 * הפריסה המפורשת שבפרופיל היא זו שנסקרה מול התוכן, והיא בתוקף **רק ב־seed
 * הסקר**. כל seed אחר מקבל פריסה שנדגמת מאותם טווחים — אותו מספר מסות, אותו
 * טווח גבהים ורדיוסים ואותו מרחק הפרדה מזערי — ולכן רמת הקושי נשמרת אף שהעולם
 * שונה. נקודות ההתחלה והיעד נדגמות אף הן מחדש ‏(`sampleMissionEndpoints`).
 */
export type MassifLayout = {
  peaks: PeakSpec[];
  saddles: SaddleSpec[];
  /**
   * הגלים הארוכים: פאזה, אורך גל ומשרעת.
   *
   * אורך הגל שלהם (‏~2 ק״מ) הוא בסדר הגודל של הגזרה עצמה, ולכן גל כזה מתפקד
   * כמגמה כללית. פאזה אקראית לבדה אינה מספיקה: שני seed שנפלו לפאזה קרובה נותנים
   * מגמה כמעט זהה ומתאם שקופץ ל־0.5. שינוי **אורך הגל** מוציא אותם מפאזה לאורך
   * הגזרה גם כשהם מתחילים באותה נקודה.
   */
  phaseX: number;
  phaseZ: number;
  wavelengthX: number;
  wavelengthZ: number;
  amplitudeX: number;
  amplitudeZ: number;
  /** סיבוב והזזה של תחום הרעש — תנועה קשיחה, ולכן אינה משנה את פילוג השיפועים */
  spin: number;
  shiftX: number;
  shiftZ: number;
  /**
   * הכיפה הרדיאלית: מרכז, סיבוב ויחס צירים.
   *
   * הכיפה היא המגמה שמוציאה את כל הניקוז אל מחוץ לגזרה, ולכן היא חייבת להישאר —
   * אבל היא גם האיבר הגדול ביותר שהיה **משותף לכל ה־seed**, וממנו לבדו נותר מתאם
   * של כ־0.5. הזזת המרכז ומתיחת הצירים משנות אותה בלי לפגוע בתפקיד: השיפוע עדיין
   * פונה החוצה בכל נקודה על הגבול.
   */
  domeX: number;
  domeZ: number;
  domeSpin: number;
  domeAspect: number;
  domeDrop: number;
  /**
   * משקל הכיפה מול **נטייה אזורית** — מישור משופע בכיוון אקראי.
   *
   * שתי כיפות מתואמות זו לזו כמעט לחלוטין ולא משנה כמה עמוקות הן, ולכן כל עוד
   * המגמה היא כיפה בלבד שני seed נשארים דומים. נטייה אזורית ממלאת בדיוק את אותו
   * תפקיד — המים יוצאים מהגזרה בקצה אחד — אבל כיוונה מתפלג אחיד, ולכן התרומה
   * שלה למתאם בין שני seed היא אפס בתוחלת.
   */
  domeWeight: number;
  dipAzimuth: number;
};

/** מרחק ההפרדה המזערי בין שתי מסות, במטרים */
const MIN_MASSIF_SEPARATION = 620;

export function massifLayout(profile: TerrainProfile): MassifLayout {
  if (profile.seed === profile.surveySeed) {
    return {
      peaks: profile.peaks,
      saddles: profile.saddles,
      phaseX: 95,
      phaseZ: -20,
      wavelengthX: profile.rolling.wavelengthX,
      wavelengthZ: profile.rolling.wavelengthZ,
      amplitudeX: profile.rolling.amplitudeX,
      amplitudeZ: profile.rolling.amplitudeZ,
      spin: 0,
      shiftX: 0,
      shiftZ: 0,
      domeX: 0,
      domeZ: 0,
      domeSpin: 0,
      domeAspect: 1,
      domeDrop: profile.domeDropMeters,
      domeWeight: 1,
      dipAzimuth: 0,
    };
  }
  const random = seededRandom(profile.seed ^ 0x5f2a13);
  const heights = profile.peaks.map((peak) => peak.height);
  const spreads = profile.peaks.map((peak) => peak.spread);
  const range = (values: number[]) => [Math.min(...values), Math.max(...values)] as const;
  const [minHeight, maxHeight] = range(heights);
  const [minSpread, maxSpread] = range(spreads);
  // המסות נשארות בתוך 84% מהגזרה: מסה על הגבול נחתכת בכיפה הרדיאלית ומאבדת
  // את הצורה שממנה קוראים אותה.
  const reach = WORLD_HALF_SIZE * 0.84;
  const peaks: PeakSpec[] = [];
  let attempts = 0;
  while (peaks.length < profile.peaks.length && attempts < 4000) {
    attempts += 1;
    const x = (random() - 0.5) * 2 * reach;
    const z = (random() - 0.5) * 2 * reach;
    if (peaks.some((peak) => Math.hypot(peak.x - x, peak.z - z) < MIN_MASSIF_SEPARATION)) continue;
    peaks.push({
      x: Math.round(x),
      z: Math.round(z),
      spread: Math.round(minSpread + random() * (maxSpread - minSpread)),
      height: Math.round(minHeight + random() * (maxHeight - minHeight)),
    });
  }
  // האכף נמתח תמיד בין שתי המסות הגבוהות — שם הוא נקרא, ושם הוא מעבר אמיתי.
  const ranked = peaks
    .map((peak, index) => ({ index, height: peak.height }))
    .sort((a, b) => b.height - a.height);
  const saddles: SaddleSpec[] = profile.saddles.map((spec) => ({
    ...spec,
    from: ranked[0]?.index ?? 0,
    to: ranked[1]?.index ?? 0,
  }));
  return {
    peaks,
    saddles,
    phaseX: Math.round(random() * 4000 - 2000),
    phaseZ: Math.round(random() * 4000 - 2000),
    wavelengthX: Math.round(profile.rolling.wavelengthX * (0.55 + random() * 0.9)),
    wavelengthZ: Math.round(profile.rolling.wavelengthZ * (0.55 + random() * 0.9)),
    amplitudeX: Math.round(profile.rolling.amplitudeX * (0.7 + random() * 0.6)),
    amplitudeZ: Math.round(profile.rolling.amplitudeZ * (0.7 + random() * 0.6)),
    spin: random() * Math.PI * 2,
    shiftX: Math.round(random() * 8000 - 4000),
    shiftZ: Math.round(random() * 8000 - 4000),
    domeX: Math.round((random() - 0.5) * 2 * WORLD_HALF_SIZE * 0.34),
    domeZ: Math.round((random() - 0.5) * 2 * WORLD_HALF_SIZE * 0.34),
    domeSpin: random() * Math.PI,
    domeAspect: 0.7 + random() * 0.7,
    domeDrop: Math.round(profile.domeDropMeters * (0.8 + random() * 0.45)),
    domeWeight: 0,
    dipAzimuth: random() * Math.PI * 2,
  };
}

/**
 * ‏`MITZPAN_NO_TRAIL=1` בונה את הגזרה **בלי** מסדרון הדרך.
 *
 * מתכנן התוואי חייב לראות את השטח הטבעי: אילו מדד את השטח שכבר הוחלק על ידי
 * התוואי הקודם, הוא היה מודד את עבודתו שלו ומדווח שאין מה לחפור.
 */
function trailDisabled() {
  return typeof process !== 'undefined' && process.env?.MITZPAN_NO_TRAIL === '1';
}

export function createHeightField(profile: TerrainProfile): HeightField {
  const { seed } = profile;
  const { macro, erosion, ridge, detail, dissection, terrace, cliff } = profile;
  const layout = massifLayout(profile);
  const { peaks, saddles } = layout;
  const spinCos = Math.cos(layout.spin);
  const spinSin = Math.sin(layout.spin);
  /**
   * תחום הרעש: תנועה קשיחה — סיבוב והזזה — של מערכת הקואורדינטות.
   *
   * תנועה קשיחה היא איזומטריה, ולכן היא **אינה משנה ולו במעלה אחת** את פילוג
   * השיפועים שכויל ב־`L9`, אבל היא מזיזה כל גבעה וכל אפיק למקום אחר.
   */
  const warpX = (x: number, z: number) => (x * spinCos - z * spinSin) + layout.shiftX;
  const warpZ = (x: number, z: number) => (x * spinSin + z * spinCos) + layout.shiftZ;
  const domeCos = Math.cos(layout.domeSpin);
  const domeSin = Math.sin(layout.domeSpin);

  /**
   * מדרוג: שומר על הטווח ‎[0,1]‎ ועל הקצוות, ומעביר שיפוע מהמדפים אל המדרגות.
   * `strength` עד 1 שומר על מונוטוניות (הנגזרת אינה שלילית), ולכן הוא אינו יוצר
   * שקעים חדשים — רק משנה את חלוקת השיפועים.
   */
  const terraced = (value: number) => {
    const omega = Math.PI * 2 * terrace.steps;
    return value + (terrace.strength * Math.sin(omega * value)) / omega;
  };

  /**
   * שדה החשיפה — משמש גם למדרגות הסלע וגם לחישוב `rockExposure`, ולכן הוא מוגדר
   * פעם אחת. אותה נוסחה בשני מקומות הייתה מייצרת כתמי סלע צבועים בלי גיאומטריה.
   */
  const exposureAt = (nx: number, nz: number) => fbm(nx * cliff.frequency, nz * cliff.frequency, 2, seed + 977);

  const baseAt = (x: number, z: number) => {
    const nx = warpX(x, z);
    const nz = warpZ(x, z);
    let height = profile.baseOffset;
    height += layout.amplitudeX * Math.sin((nx + layout.phaseX) / (layout.wavelengthX / (Math.PI * 2)));
    height += layout.amplitudeZ * Math.cos((nz + layout.phaseZ) / (layout.wavelengthZ / (Math.PI * 2)));
    height += (terraced(fbm(nx * macro.frequency, nz * macro.frequency, 5, seed + 101)) - 0.5) * macro.amplitude;
    height += (fbm(nx * erosion.frequency, nz * erosion.frequency, 4, seed + 211) - 0.5) * erosion.amplitude;

    /*
     * ‏Domain warping: זווית הסיבוב של מערכת הקואורדינטות נגזרת משדה רעש בתדר
     * נמוך, ולכן **כיוון הרכס משתנה בין אזורים** במקום להיות שני סינוסים בזווית
     * קבועה גלובלית. זה מה שנותן לכל אזור בגזרה זהות מרחבית משלו, ובלעדיו
     * האוטוקורלציה קורסת כבר ב־140 מ׳ ו«כל הגבעות נראות אותו דבר».
     */
    const warp = (fbm(nx * ridge.warpFrequency, nz * ridge.warpFrequency, 2, seed + 331) - 0.5) * 2 * ridge.warpStrength;
    const cos = Math.cos(warp);
    const sin = Math.sin(warp);
    // הציר הראשון חוצה את הרכס והשני רץ לאורכו; המתיחה על השני היא שהופכת
    // גבשושיות לקו רכס רציף.
    const rx = (nx * cos - nz * sin) * ridge.frequency;
    const rz = ((nx * sin + nz * cos) * ridge.frequency) / ridge.anisotropy;
    /*
     * רעש **חלק** ומתוח, לא ridged.
     *
     * ‏`ridgedNoise` נותן קמט חד בקו הרכס — שיפוע של 42° לאורך כל רכס בגזרה.
     * מערכת רכס־ועמק אמיתית בסקאלה של 300 מ׳ היא גלית: המידע הניווטי הוא
     * **הקו**, לא החדות. הרעש המתוח (`anisotropy`) נותן את הקו, והחלקות שומרת
     * את השיפוע בטווח שהתקציב מרשה.
     */
    height += (fbm(rx, rz, ridge.octaves, seed + 457) - 0.5) * 2 * ridge.amplitude;

    height += (fbm(nx * detail.frequency, nz * detail.frequency, 3, seed + 613) - 0.5) * detail.amplitude;

    /*
     * שכבת הביתור — גבים ושקעים בקנה מידה של 150 מ׳.
     *
     * **רעש חלק ולא ridged.** הגרסה הקודמת השתמשה ב־`ridgedNoise` הפוך, שיוצר
     * קמטים חדים: היא אמנם הוסיפה תבנית, אבל כל קמט הוא מדרון של 30° ומעלה,
     * והיא דחפה 16% מהגזרה מעל סף אי־העבירות. רעש חלק באותה משרעת נותן את אותו
     * הפרש גובה בין גב לשקע — 8–12 מ׳ על פני 40 מ׳, בדיוק מה שהופך את השטח
     * לקריא — בשיפוע של 11°–15° בלבד.
     */
    height += (fbm(nx * dissection.frequency, nz * dissection.frequency, 2, seed + 821) - 0.5) * dissection.amplitude;

    for (let index = 0; index < peaks.length; index += 1) {
      const peak = peaks[index];
      height += gaussian(x, z, peak.x, peak.z, peak.spread, peak.height);
    }

    /*
     * אכף אמיתי: רכס מקשר בין שתי פסגות. לאורך הקו המחבר זהו **מינימום מקומי**
     * (שתי הפסגות עולות לשני הצדדים) ובניצב לו זהו **מקסימום מקומי** — כלומר
     * שני הערכים העצמיים של ההסיאן הפוכים בסימנם, ההגדרה המתמטית של אכף. הגאוסיאן
     * השלילי שהיה כאן קודם היה קערה סגורה, שנקראת במפה כבור ולא כאכף.
     */
    for (let index = 0; index < saddles.length; index += 1) {
      const spec = saddles[index];
      const from = peaks[spec.from];
      const to = peaks[spec.to];
      const axisX = to.x - from.x;
      const axisZ = to.z - from.z;
      const axisLength = Math.hypot(axisX, axisZ) || 1;
      const ux = axisX / axisLength;
      const uz = axisZ / axisLength;
      const midX = (from.x + to.x) / 2;
      const midZ = (from.z + to.z) / 2;
      const dx = x - midX;
      const dz = z - midZ;
      const along = dx * ux + dz * uz;
      const across = -dx * uz + dz * ux;
      height += spec.amplitude * Math.exp(
        -(along * along) / (2 * spec.alongSpread * spec.alongSpread)
        - (across * across) / (2 * spec.acrossSpread * spec.acrossSpread),
      );
    }

    /*
     * מדרגות סלע. בלי איבר מפורש כזה השיפוע המרבי בגזרה לא הגיע ל־43° אפילו
     * פעם אחת, ולכן חסימת המדרון הייתה קוד מת ולתכנון הציר לא היה שום מחיר.
     */
    const exposed = exposureAt(nx, nz);
    height += cliff.amplitude * smoothstep(cliff.threshold, cliff.threshold + cliff.span, exposed);

    // כיפה רדיאלית — המגמה שמבטיחה שכל הניקוז יוצא אל מחוץ לגזרה.
    const ddx = (x - layout.domeX) * domeCos + (z - layout.domeZ) * domeSin;
    const ddz = -(x - layout.domeX) * domeSin + (z - layout.domeZ) * domeCos;
    const radial = (ddx * ddx * layout.domeAspect + (ddz * ddz) / layout.domeAspect)
      / (WORLD_HALF_SIZE * WORLD_HALF_SIZE);
    const dip = ((x * Math.cos(layout.dipAzimuth) + z * Math.sin(layout.dipAzimuth)) / WORLD_HALF_SIZE + 1) / 2;
    height -= layout.domeDrop * (layout.domeWeight * Math.min(1.6, radial) + (1 - layout.domeWeight) * dip * 1.6);

    return height;
  };

  /*
   * רשת הניקוז היא 84% מעלות בניית שדה הגובה (603 מ״ש מתוך 716 שנמדדו). כשהיא
   * כבר קיימת — משוחזרת מהאחסון או משדה גובה קודם של אותה גזרה — היא נלקחת כמות
   * שהיא. השחזור מהצמתים מחזיר `carve` ו־`distanceTo` **זהים ביט־לביט**, ולכן
   * אין כאן קירוב אלא הימנעות מחישוב חוזר של אותו דבר עצמו.
   */
  const network = takePrebuiltNetwork(profile) ?? buildChannelNetwork(baseAt, profile.hydrology, WORLD_HALF_SIZE, seed);
  const carved = (x: number, z: number) => network.carve(x, z, baseAt(x, z));
  /*
   * מסדרון הדרך נסלל **אחרי** האפיקים ורק בגזרה שנסקרה: הוא נחפר לאורך תוואי
   * שנבחר ידנית על קווי פרשת המים של הגזרה הזו, ובגזרה אחרת הוא היה נופל לתוך
   * אפיק. ראו `src/engine/terrainTrail.ts`.
   */
  const corridor = profile.seed === profile.surveySeed && !trailDisabled() ? buildTrailCorridor(carved) : null;
  const heightAt = corridor
    ? (x: number, z: number) => corridor.grade(x, z, carved(x, z))
    : carved;

  return { profile, baseAt, heightAt, network, corridor };
}

/* ------------------------------------------------------- הפרופיל הפעיל */

let activeProfile: TerrainProfile = MEDITERRANEAN_HILLS;
let activeField: HeightField | null = null;
let activeVersion = 0;

/* --------------------------------------------- רשת ניקוז מוכנה מראש */

/**
 * מפתח הזהות של גזרה: פרופיל ו־seed.
 *
 * זה **כל** מה שקובע את התבליט — `createHeightField` אינה קוראת לשום מקור
 * אקראיות מלבד ה־seed — ולכן שתי גזרות עם אותו מפתח זהות ביט־לביט.
 */
export function terrainIdentity(profile: TerrainProfile = activeProfile) {
  return `${profile.id}:${profile.seed}`;
}

let prebuiltNetwork: { identity: string; network: ChannelNetwork } | null = null;

/**
 * התקנת רשת ניקוז שנבנתה כבר — משוחזרת מהאחסון או משדה גובה קודם.
 *
 * נצרכת **פעם אחת**: שדה הגובה מחזיק אותה מכאן ואילך, ורשת שהותקנה לגזרה אחרת
 * לעולם אינה נלקחת, מפני שהמפתח נבדק. זהו הבדל מהותי מהחזקת מטמון «אולי מתאים»:
 * רשת של גזרה אחרת הייתה מציגה ואדי במקום שאין בו ואדי.
 */
export function installChannelNetwork(identity: string, network: ChannelNetwork) {
  prebuiltNetwork = { identity, network };
}

function takePrebuiltNetwork(profile: TerrainProfile) {
  if (!prebuiltNetwork || prebuiltNetwork.identity !== terrainIdentity(profile)) return null;
  const { network } = prebuiltNetwork;
  prebuiltNetwork = null;
  return network;
}

/** רשת הניקוז של הגזרה הפעילה — משמשת את שכבת האחסון לשמירה */
export function activeChannelNetwork() {
  return field().network;
}

/**
 * מונה הגרסה של הגזרה הפעילה.
 *
 * כל מטמון שנגזר מהתבליט — קווי הגובה, רסטר המפה — **חייב** לכלול אותו במפתח.
 * בלי זה החלפת seed מציגה את קווי הגובה של העולם הקודם על שטח חדש, וזו בדיוק
 * הפרדה בין המפה לשטח שהמוצר קיים כדי למנוע.
 */
export function terrainVersion() {
  return activeVersion;
}

function field(): HeightField {
  if (!activeField) activeField = createHeightField(activeProfile);
  return activeField;
}

/**
 * החלפת פרופיל השטח. נקראת **פעם אחת** בתחילת המשימה.
 *
 * ה־seed אינו מועבר כפרמטר ל־`terrainHeight`: הפונקציה מיובאת ישירות בארבעה
 * מקומות בלתי תלויים, והוספת פרמטר הייתה מחייבת עדכון כל אתרי הקריאה ומסכנת
 * חוסר עקביות בין המפה לשטח — בדיוק הנאמנות שהאפיון מגדיר כעיקרון מוביל.
 */
export function setTerrainProfile(profile: TerrainProfile) {
  if (activeField && activeProfile.id === profile.id && activeProfile.seed === profile.seed) return;
  activeProfile = profile;
  activeField = null;
  activeVersion += 1;
}

/** אותו פרופיל עם seed אחר — «ניווט חדש באותו קושי» */
export function setTerrainSeed(seed: number) {
  if (activeField && activeProfile.seed === seed) return;
  activeProfile = { ...activeProfile, seed };
  activeField = null;
  activeVersion += 1;
}

export function currentTerrainProfile() {
  return activeProfile;
}

/** שדה הגובה הפעיל — נדרש לכלי הסקר ולמצב סקירת השטח */
export function currentHeightField() {
  return field();
}

/* --------------------------------------------------------- שדה הגובה */

export function terrainHeight(x: number, z: number) {
  return field().heightAt(x, z);
}

/** התבליט לפני חריטת הניקוז — משמש את כלי הסקר ואת מדידת עומק הערוץ */
export function terrainBaseHeight(x: number, z: number) {
  return field().baseAt(x, z);
}

export function terrainSlopeDegrees(x: number, z: number) {
  const sample = SLOPE_SAMPLE_METERS;
  const heightAt = field().heightAt;
  const dx = (heightAt(x + sample, z) - heightAt(x - sample, z)) / (sample * 2);
  const dz = (heightAt(x, z + sample) - heightAt(x, z - sample)) / (sample * 2);
  return Math.atan(Math.hypot(dx, dz)) * 180 / Math.PI;
}

/**
 * כיוון הפנייה של המדרון (אספקט), במעלות אזימוט: 0 = המדרון פונה צפונה.
 *
 * זהו מחוון הכיוון החזק ביותר בחבל הים־תיכוני — מדרון פונה־צפון לח ומיוער,
 * מדרון פונה־דרום חשוף — ובלעדיו החניך מאבד את היכולת להעריך כיוון בלי מצפן.
 */
export function terrainAspectDegrees(x: number, z: number) {
  const sample = SLOPE_SAMPLE_METERS;
  const heightAt = field().heightAt;
  const dx = (heightAt(x + sample, z) - heightAt(x - sample, z)) / (sample * 2);
  const dz = (heightAt(x, z + sample) - heightAt(x, z - sample)) / (sample * 2);
  // המדרון פונה אל **מורד** השיפוע, ולכן הגרדיאנט נלקח בסימן הפוך.
  return ((Math.atan2(-dx, dz) * 180) / Math.PI + 360) % 360;
}

/** ‎+1‎ למדרון שפונה צפונה מלא, ‎-1‎ לדרומי מלא */
export function northness(x: number, z: number) {
  return Math.cos((terrainAspectDegrees(x, z) * Math.PI) / 180);
}

export type TerrainRelief = { slopeDegrees: number; northness: number };

/**
 * שיפוע ואספקט מהתבליט **החרוט**, משדה־גובה אחד ומגרדיאנט אחד.
 *
 * ‏`terrainSlopeDegrees` ו־`northness` מחשבות בדיוק את אותם ארבעה הפרשים מרכזיים,
 * וכל צרכן שצריך את שניהם שילם שמונה קריאות `heightAt` במקום ארבע. ברסטר המפה זה
 * היה שלוש עשרה קריאות לפיקסל במקום חמש, על 30 אלף פיקסלים.
 *
 * הערכים המוחזרים זהים לאלה של שתי הפונקציות הנפרדות — אותה נוסחה, אותן נקודות
 * דגימה. בניגוד ל־`terrainRelief`, שדוגם את תבליט הבסיס בכוונה עבור שכבת
 * הקישוט, כאן נדגם השדה המלא, ולכן זהו הערך המתאים למפה ולתנועה.
 */
export function terrainReliefCarved(x: number, z: number): TerrainRelief {
  const sample = SLOPE_SAMPLE_METERS;
  const heightAt = field().heightAt;
  const dx = (heightAt(x + sample, z) - heightAt(x - sample, z)) / (sample * 2);
  const dz = (heightAt(x, z + sample) - heightAt(x, z - sample)) / (sample * 2);
  return {
    slopeDegrees: (Math.atan(Math.hypot(dx, dz)) * 180) / Math.PI,
    // `northness` היא הקוסינוס של האספקט, ולכן היא נגזרת ישירות מאותו גרדיאנט.
    northness: Math.cos(Math.atan2(-dx, dz)),
  };
}

/**
 * שיפוע ואספקט **מתבליט הבסיס**, לפני חריטת הניקוז ולפני מסדרון הדרך.
 *
 * זהו הסמפלר של שכבת הקישוט, והוא מקורב במכוון. `terrainSlopeDegrees` ו־
 * `terrainAspectDegrees` דוגמות יחד את שדה הגובה המלא שמונה פעמים, וכל דגימה
 * כזו עולה פי שלושה וחצי מדגימת הבסיס מפני שהיא עוברת דרך חריטת האפיקים. עבור
 * ההחלטה «האם לשים כאן אלומת עשב» ההפרש בין השניים חסר משמעות — ובקרקעית האפיק,
 * המקום היחיד שבו הוא גדול, הצמחייה נשללת ממילא לפי `channelDistance`.
 *
 * ⚠️ **אינו מתאים לתנועה, למפה או לגיאומטריית השטח.** שם נדרש הגובה החרוט
 * עצמו — ראו `terrainSlopeDegrees`.
 */
export function terrainRelief(x: number, z: number): TerrainRelief {
  const sample = SLOPE_SAMPLE_METERS;
  const baseAt = field().baseAt;
  const dx = (baseAt(x + sample, z) - baseAt(x - sample, z)) / (sample * 2);
  const dz = (baseAt(x, z + sample) - baseAt(x, z - sample)) / (sample * 2);
  const gradient = Math.hypot(dx, dz);
  return {
    slopeDegrees: (Math.atan(gradient) * 180) / Math.PI,
    northness: gradient < 1e-6 ? 0 : Math.cos(Math.atan2(-dx, dz)),
  };
}

/* ------------------------------------------------------- רשת הניקוז */

/**
 * רוחב רצועת ההשפעה של הערוץ, במטרים — הרוחב שבתוכו הערוץ עדיין נקרא כערוץ
 * בצביעה, בצמחייה ובמפה.
 */
export const CHANNEL_INFLUENCE_METERS = 34;

/** חצי הרוחב של הליבה הלחה בקרקעית הערוץ, במטרים */
export const CHANNEL_CORE_HALF_WIDTH = 4;

/** המרחק לציר הערוץ הקרוב, במטרים */
export function channelDistance(x: number, z: number) {
  return field().network.distanceTo(x, z);
}

/** עומק המים באפיקים הראשיים בלבד, במטרים — 0 אם הנקודה יבשה */
export function channelSubmersionDepth(x: number, z: number) {
  const waterSurface = field().network.majorChannelWaterSurfaceAt(x, z, WATER_CLEARANCE_METERS);
  if (Number.isNaN(waterSurface)) return 0;
  return Math.max(0, waterSurface - terrainHeight(x, z));
}

/** 1 על ציר הערוץ ו־0 מעבר ל־`CHANNEL_INFLUENCE_METERS` ממנו, עם מעבר רך */
export function channelProximity(x: number, z: number) {
  const distance = channelDistance(x, z);
  if (!Number.isFinite(distance) || distance >= CHANNEL_INFLUENCE_METERS) return 0;
  return 1 - smoothstep(0, CHANNEL_INFLUENCE_METERS, distance);
}

/** קווי כל הערוצים בגזרה — המפה, מצב הסקירה וכלי המדידה קוראים מכאן */
export function channelPolylines() {
  return field().network.channels.map((channel) => ({
    order: channel.order,
    points: channel.nodes.map((node) => ({ x: node.x, z: node.z })),
  }));
}

/* ------------------------------------------- צפיפות היער וחשיפת הסלע */

/**
 * צפיפות היער בנקודה, 0..1. מקור אמת יחיד לפיזור העצים, לשיח הצפוף ולמקדם
 * הגברת הסחיפה.
 */
export function forestDensity(x: number, z: number) {
  const { forestFrequency } = activeProfile.vegetation;
  return fbm(x * forestFrequency + 12, z * forestFrequency - 4, 3, activeProfile.seed + 733);
}

/**
 * קו היער כמסכת הסתברות רציפה עם מעבר חד.
 *
 * קודם לכן הסף נבדק מול `fbm + random()*0.29`, כלומר הגבול נמרח לרצועה מקרית
 * ברוחב מאות מטרים ולא היה בעולם שום קו יער — הגבול הליניארי החד ביותר שקיים
 * בשטח אמיתי ואחת מנקודות הציון החזקות בניווט.
 */
export function forestMask(x: number, z: number) {
  const { treeLineLow, treeLineHigh } = activeProfile.vegetation;
  return smoothstep(treeLineLow, treeLineHigh, forestDensity(x, z));
}

/**
 * מקדם חשיפת הסלע, 0..0.86 — **מקור אמת יחיד** לצביעת הקרקע, להצבת הסלעים
 * ולשלילת הצמחייה. קודם לכן הנוסחה חיה רק בתוך `terrainColor`, ולכן היו כתמי
 * סלע צבועים בלי סלעים וסלעים תלת־ממדיים באמצע מדשאה.
 */
export function rockExposure(x: number, z: number, slope = terrainSlopeDegrees(x, z)) {
  const { cliff } = activeProfile;
  const exposed = fbm(x * cliff.frequency, z * cliff.frequency, 2, activeProfile.seed + 977);
  return Math.max(0, Math.min(0.86, (slope - 23) / 26 + (exposed - 0.72) * 0.8));
}

/* ------------------------------------------------------------ צביעה */

const COLOR_LOW = new THREE.Color('#9aae86');
const COLOR_GRASS = new THREE.Color('#b0bb8c');
const COLOR_DRY_GRASS = new THREE.Color('#d2c294');
const COLOR_EARTH = new THREE.Color('#c2a87e');
const COLOR_ROCK = new THREE.Color('#bab3a3');
const COLOR_PALE_ROCK = new THREE.Color('#d0c7ae');
const COLOR_GRAVEL = new THREE.Color('#dbd2ba');
const COLOR_MOIST_CORE = new THREE.Color('#a49d83');

/**
 * פלטת **גוון** בלומיננס גבוה ולא צבע מלא.
 *
 * הצבע הזה מוכפל בטקסטורת האלבדו ובצבע החומר, ושלושתם יחד קבעו אלבדו אפקטיבי של
 * כ־2% — קרקע ים־תיכונית יבשה אמיתית היא 0.15–0.25. התוצאה הייתה תמונה שטוחה
 * ודחוסה שבה ההפרש בין פאה מוארת לפאה מוצללת, הרמז העיקרי לקריאת מיקרו־תבליט,
 * הצטמצם לכמה יחידות sRGB.
 */
export function terrainColor(x: number, z: number, height: number, slope: number, aspectNorthness?: number) {
  const moisture = fbm(x * 0.011 + 20, z * 0.011 - 12, 3, activeProfile.seed + 149);
  const exposure = rockExposure(x, z, slope);
  const [, heightMax] = activeProfile.heightRange;
  let color: THREE.Color;

  if (height < 0) color = COLOR_LOW.clone().lerp(COLOR_GRASS, THREE.MathUtils.clamp((height + 40) / 40, 0, 1));
  else if (height < heightMax * 0.45) {
    color = COLOR_GRASS.clone().lerp(COLOR_DRY_GRASS, (height / (heightMax * 0.45)) * 0.75 + (1 - moisture) * 0.25);
  } else {
    color = COLOR_DRY_GRASS.clone().lerp(COLOR_EARTH, THREE.MathUtils.clamp((height - heightMax * 0.45) / (heightMax * 0.6), 0, 1));
  }
  if (exposure > 0) color.lerp(COLOR_ROCK, exposure);
  if (height > heightMax * 0.8 && slope > 34) color.lerp(COLOR_PALE_ROCK, 0.24);

  /*
   * אספקט: מדרון פונה־צפון ירוק ולח, מדרון פונה־דרום חשוף ובהיר. זהו המחוון
   * שמאפשר לחניך להעריך כיוון גם בלי מצפן.
   */
  const facing = aspectNorthness ?? 0;
  if (facing > 0) color.lerp(COLOR_GRASS, 0.2 * facing);
  else if (facing < 0) color.lerp(COLOR_PALE_ROCK, 0.16 * -facing);

  /**
   * הערוץ נצבע כפס חלוקי נחל בהיר עם ליבה לחה כהה, בדיוק כפי שוואדי נקרא
   * מלמעלה ומהפסגה. בלי זה ערוץ הניקוז קיים בתבליט אך בלתי קריא בעין, והבקשה
   * שהממשק מציג לחניך ("הערוץ יישאר מימין") אינה ניתנת לביצוע.
   */
  const distance = channelDistance(x, z);
  if (distance < CHANNEL_INFLUENCE_METERS) {
    const nearChannel = 1 - smoothstep(0, CHANNEL_INFLUENCE_METERS, distance);
    color.lerp(COLOR_GRAVEL, nearChannel * 0.55);
    if (distance < CHANNEL_CORE_HALF_WIDTH) {
      color.lerp(COLOR_MOIST_CORE, (1 - distance / CHANNEL_CORE_HALF_WIDTH) * 0.35);
    }
  }

  color.multiplyScalar(0.95 + fbm(x * 0.045, z * 0.045, 2, activeProfile.seed + 53) * 0.1);
  return color;
}

/** השיפוע שמעליו `aSlope` רווי ב־1 */
export const SLOPE_ATTRIBUTE_MAX_DEGREES = 55;

/** טווח הגובה שעליו נפרש `aHeight`, במטרים */
export function heightAttributeRange(): [number, number] {
  return activeProfile.heightRange;
}

/* =============================================== רשת הדגימה של הגזרה */

/**
 * חלוקת רשת הדגימה של כל הגזרה.
 *
 * זהו **בדיוק** הסריג שאריחי השטח באיכות מלאה יושבים עליו: 10 אריחים בציר
 * בחלוקה של 40 (`TERRAIN_CHUNKS.full` ב־`src/engine/world/context.ts`) הם 400
 * מקטעים על פני 3,000 מ׳, כלומר 7.5 מ׳ בין קודקודים. ההצמדה הזו היא כל העניין:
 * כל קודקוד שאריח מבקש הוא נקודת סריג, ולכן הדגימה נעשית **פעם אחת לגזרה**
 * ולא פעם אחת לכל בניית עולם.
 */
export const TERRAIN_LATTICE_SEGMENTS = 400;

/** המרווח בין נקודות הסריג, במטרים */
export const LATTICE_STEP_METERS = WORLD_SIZE_METERS / TERRAIN_LATTICE_SEGMENTS;

/**
 * רוחב הסריג בנקודות — 401 קודקודים ועוד טבעת שוליים אחת מכל צד.
 *
 * טבעת השוליים נדרשת מפני שהשיפוע בקודקוד נגזר בהפרשים מרכזיים, ולכן קודקוד על
 * שפת הגזרה זקוק לשכן שנמצא **מחוץ** לגזרה.
 */
const LATTICE_STRIDE = TERRAIN_LATTICE_SEGMENTS + 3;

/** מיקום נקודת סריג בעולם, לפי אינדקס בציר */
const latticeCoordinate = (index: number) => -WORLD_HALF_SIZE + (index - 1) * LATTICE_STEP_METERS;

/** האינדקס בציר של קואורדינטת עולם, או ‎-1‎ אם היא אינה על הסריג */
function latticeIndexOf(value: number) {
  const raw = (value + WORLD_HALF_SIZE) / LATTICE_STEP_METERS + 1;
  const index = Math.round(raw);
  if (Math.abs(raw - index) > 1e-6 || index < 0 || index >= LATTICE_STRIDE) return -1;
  return index;
}

/**
 * טבלת הדגימות של הגזרה הפעילה.
 *
 * **מטמון ולא קירוב.** כל ערך בטבלה הוא הערך שהפונקציה האנליטית מחזירה באותה
 * נקודה בדיוק, נדגם בדיוק פעם אחת. הטבלה נבנית **בהדרגה** — כל אריח ממלא את מה
 * שהוא צריך — ולכן הכניסה הראשונה למשימה אינה משלמת ולו מילישנייה יותר מקודם,
 * וכל כניסה נוספת לאותה גזרה משלמת אפס.
 *
 * ‏`filled` הוא שדה ביטים: ‎1‎ = הגובה נדגם, ‎2‎ = הצבע נדגם.
 */
type TerrainLattice = {
  version: number;
  heights: Float32Array;
  colors: Float32Array;
  filled: Uint8Array;
  heightCount: number;
  colorCount: number;
};

const LATTICE_CELLS = LATTICE_STRIDE * LATTICE_STRIDE;
/** הצבע נדגם רק בקודקודים עצמם, ולא בטבעת השוליים */
const LATTICE_COLOR_CELLS = (TERRAIN_LATTICE_SEGMENTS + 1) * (TERRAIN_LATTICE_SEGMENTS + 1);

let lattice: TerrainLattice | null = null;
let pendingLattice: { identity: string; heights: Float32Array; colors: Float32Array } | null = null;

function latticeFor(): TerrainLattice {
  if (lattice && lattice.version === activeVersion) return lattice;
  /*
   * סריג שנקרא מהאחסון נכנס לתוקף רק כשהגזרה הפעילה היא הגזרה שממנה הוא נשמר.
   * הבדיקה יושבת כאן ולא ברגע הקריאה, מפני שהקריאה מהאחסון היא אסינכרונית
   * ועשויה להסתיים לפני שהמשימה — ולכן הפרופיל — נבחרה.
   */
  if (pendingLattice && pendingLattice.identity === terrainIdentity()) {
    lattice = {
      version: activeVersion,
      heights: pendingLattice.heights,
      colors: pendingLattice.colors,
      filled: new Uint8Array(LATTICE_CELLS).fill(3),
      heightCount: LATTICE_CELLS,
      colorCount: LATTICE_COLOR_CELLS,
    };
    pendingLattice = null;
    return lattice;
  }
  lattice = {
    version: activeVersion,
    heights: new Float32Array(LATTICE_CELLS),
    colors: new Float32Array(LATTICE_CELLS * 3),
    filled: new Uint8Array(LATTICE_CELLS),
    heightCount: 0,
    colorCount: 0,
  };
  return lattice;
}

function latticeHeight(grid: TerrainLattice, ix: number, iz: number) {
  const cell = iz * LATTICE_STRIDE + ix;
  if ((grid.filled[cell] & 1) === 0) {
    grid.heights[cell] = field().heightAt(latticeCoordinate(ix), latticeCoordinate(iz));
    grid.filled[cell] |= 1;
    grid.heightCount += 1;
  }
  return grid.heights[cell];
}

function latticeColorInto(
  grid: TerrainLattice,
  cell: number,
  x: number,
  z: number,
  height: number,
  slope: number,
  facing: number,
  target: Float32Array,
  offset: number,
) {
  if ((grid.filled[cell] & 2) === 0) {
    const color = terrainColor(x, z, height, slope, facing);
    grid.colors[cell * 3] = color.r;
    grid.colors[cell * 3 + 1] = color.g;
    grid.colors[cell * 3 + 2] = color.b;
    grid.filled[cell] |= 2;
    grid.colorCount += 1;
  }
  target[offset] = grid.colors[cell * 3];
  target[offset + 1] = grid.colors[cell * 3 + 1];
  target[offset + 2] = grid.colors[cell * 3 + 2];
}

/** חלק הסריג שכבר נדגם, ‎0..1‎ — שכבת האחסון שומרת רק סריג שלם */
export function latticeCompletion() {
  const grid = latticeFor();
  return (grid.heightCount + grid.colorCount) / (LATTICE_CELLS + LATTICE_COLOR_CELLS);
}

/** הסריג הפעיל כמערכים גולמיים, לשמירה באחסון */
export function latticeSnapshot() {
  const grid = latticeFor();
  return { heights: grid.heights, colors: grid.colors };
}

/**
 * התקנת סריג שנקרא מהאחסון.
 *
 * מסומן כמלא במלואו: המערכים הגיעו מגזרה עם אותו מפתח זהות ואותו מזהה בנייה,
 * ולכן כל ערך בהם הוא בדיוק מה שהדגימה החיה הייתה מחזירה. מידה שאינה תואמת
 * נדחית — קובץ אחסון מגרסה עם חלוקת סריג אחרת אינו מותקן חלקית.
 */
export function installTerrainLattice(identity: string, heights: Float32Array, colors: Float32Array) {
  if (heights.length !== LATTICE_CELLS || colors.length !== LATTICE_CELLS * 3) return false;
  pendingLattice = { identity, heights, colors };
  // הגזרה כבר פעילה: אין למה להמתין.
  if (identity === terrainIdentity() && (!lattice || lattice.version !== activeVersion)) latticeFor();
  return true;
}

/* ------------------------------------------------- גיאומטריית השטח */

/**
 * אריח שטח אחד.
 *
 * **חלוקה ל־chunks היא חובה מעל קילומטר רבוע** לפי תקציב הביצועים: mesh יחיד
 * שפרוש על 9 קמ״ר מקבל bounding sphere שמכסה את כל העולם, ולכן ה־frustum culling
 * לעולם אינו מסלק אותו, וכל 300 אלף המשולשים מרונדרים בכל פריים גם כשרובם
 * מאחורי הגב.
 */
export type TerrainChunkBounds = {
  minX: number;
  minZ: number;
  size: number;
  segments: number;
};

export function terrainChunkGrid(chunksPerAxis: number, segments: number): TerrainChunkBounds[] {
  const size = WORLD_SIZE_METERS / chunksPerAxis;
  const chunks: TerrainChunkBounds[] = [];
  for (let iz = 0; iz < chunksPerAxis; iz += 1) {
    for (let ix = 0; ix < chunksPerAxis; ix += 1) {
      chunks.push({
        minX: -WORLD_HALF_SIZE + ix * size,
        minZ: -WORLD_HALF_SIZE + iz * size,
        size,
        segments,
      });
    }
  }
  return chunks;
}

/**
 * גיאומטריה של אריח אחד.
 *
 * שדה הגובה נדגם **פעם אחת לקודקוד** לתוך מערך עם טבעת שוליים, והשיפוע נגזר
 * ממנו בהפרשים מרכזיים. קודם לכן כל קודקוד עלה חמש קריאות `terrainHeight`
 * (אחת לגובה וארבע ל־`terrainSlopeDegrees`), וזה היה הגורם המרכזי ל־218 מ״ש של
 * חסימת main thread בכל כניסה למשימה.
 */
export function createTerrainChunkGeometry(chunk: TerrainChunkBounds) {
  const { minX, minZ, size, segments } = chunk;
  const step = size / segments;
  const stride = segments + 3;
  const heights = new Float32Array(stride * stride);
  /*
   * אריח שיושב על סריג הגזרה — כלומר כל אריח באיכות מלאה — נדגם דרך הסריג,
   * ולכן קודקוד שכבר נדגם בבניית עולם קודמת אינו נדגם שוב. אריח שאינו על הסריג
   * (התצוגה המקדימה בתפריט, כלי הסקר) נדגם ישירות, בדיוק כמו קודם.
   */
  const baseIX = Math.abs(step - LATTICE_STEP_METERS) < 1e-9 ? latticeIndexOf(minX) : -1;
  const baseIZ = baseIX < 0 ? -1 : latticeIndexOf(minZ);
  const onLattice = baseIX >= 1 && baseIZ >= 1
    && baseIX + segments + 1 < LATTICE_STRIDE
    && baseIZ + segments + 1 < LATTICE_STRIDE;
  const grid = onLattice ? latticeFor() : null;

  const sample = field().heightAt;
  for (let iz = 0; iz < stride; iz += 1) {
    const z = minZ + (iz - 1) * step;
    for (let ix = 0; ix < stride; ix += 1) {
      heights[iz * stride + ix] = grid
        ? latticeHeight(grid, baseIX + ix - 1, baseIZ + iz - 1)
        : sample(minX + (ix - 1) * step, z);
    }
  }

  const count = (segments + 1) * (segments + 1);
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const uvs = new Float32Array(count * 2);
  const slopes = new Float32Array(count);
  const heightAttribute = new Float32Array(count);
  const [heightMin, heightMax] = activeProfile.heightRange;
  const heightSpan = heightMax - heightMin;

  for (let iz = 0; iz <= segments; iz += 1) {
    const z = minZ + iz * step;
    for (let ix = 0; ix <= segments; ix += 1) {
      const x = minX + ix * step;
      const gridIndex = (iz + 1) * stride + (ix + 1);
      const height = heights[gridIndex];
      const dx = (heights[gridIndex + 1] - heights[gridIndex - 1]) / (step * 2);
      const dz = (heights[gridIndex + stride] - heights[gridIndex - stride]) / (step * 2);
      const slope = (Math.atan(Math.hypot(dx, dz)) * 180) / Math.PI;
      const facing = Math.hypot(dx, dz) < 1e-6 ? 0 : Math.cos(Math.atan2(-dx, dz));
      const vertex = iz * (segments + 1) + ix;
      positions[vertex * 3] = x;
      positions[vertex * 3 + 1] = height;
      positions[vertex * 3 + 2] = z;
      if (grid) {
        latticeColorInto(grid, (baseIZ + iz) * LATTICE_STRIDE + (baseIX + ix), x, z, height, slope, facing, colors, vertex * 3);
      } else {
        const color = terrainColor(x, z, height, slope, facing);
        colors[vertex * 3] = color.r;
        colors[vertex * 3 + 1] = color.g;
        colors[vertex * 3 + 2] = color.b;
      }
      // ה־UV נגזר מקואורדינטות **עולם** ולא מקואורדינטות אריח, אחרת דפוס
      // הטקסטורה היה נחתך בכל תפר בין אריחים.
      uvs[vertex * 2] = (x + WORLD_HALF_SIZE) / WORLD_SIZE_METERS;
      uvs[vertex * 2 + 1] = (z + WORLD_HALF_SIZE) / WORLD_SIZE_METERS;
      slopes[vertex] = Math.min(1, slope / SLOPE_ATTRIBUTE_MAX_DEGREES);
      heightAttribute[vertex] = Math.max(0, Math.min(1, (height - heightMin) / heightSpan));
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setAttribute('aSlope', new THREE.BufferAttribute(slopes, 1));
  geometry.setAttribute('aHeight', new THREE.BufferAttribute(heightAttribute, 1));
  // עותק חדש מתבנית משותפת: מפת האינדקסים תלויה **רק** ב־`segments`, ולכן היא
  // נבנית פעם אחת ולא מאה. עותק ולא שיתוף — `geometry.dispose()` מוחק את מאגר
  // ה־GPU של האטריביוט, ואריח שמשוחרר היה מוחק את האינדקס של כל השאר.
  geometry.setIndex(new THREE.BufferAttribute(chunkIndexTemplate(segments).slice(), 1));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

/**
 * מפת האינדקסים של אריח, לפי מספר המקטעים.
 *
 * בגזרה מלאה זו אותה מפה בדיוק ב־100 אריחים: 9,600 אינדקסים שנדחפו למערך
 * JavaScript רגיל ואז הומרו לטיפוס — כמיליון פעולות `push` בכל בניית עולם, על
 * נתון שאינו תלוי כלל בתבליט.
 */
const indexTemplates = new Map<number, Uint16Array | Uint32Array>();

function chunkIndexTemplate(segments: number) {
  const cached = indexTemplates.get(segments);
  if (cached) return cached;
  const row = segments + 1;
  const template = row * row > 65535
    ? new Uint32Array(segments * segments * 6)
    : new Uint16Array(segments * segments * 6);
  let cursor = 0;
  for (let iz = 0; iz < segments; iz += 1) {
    for (let ix = 0; ix < segments; ix += 1) {
      const a = iz * row + ix;
      const c = a + row;
      template[cursor] = a;
      template[cursor + 1] = c;
      template[cursor + 2] = a + 1;
      template[cursor + 3] = a + 1;
      template[cursor + 4] = c;
      template[cursor + 5] = c + 1;
      cursor += 6;
    }
  }
  indexTemplates.set(segments, template);
  return template;
}

/** גיאומטריה של כל העולם באריח אחד — משמש את כלי הסקר ואת בדיקות התפר */
export function createTerrainGeometry(segments = 192) {
  return createTerrainChunkGeometry({ minX: -WORLD_HALF_SIZE, minZ: -WORLD_HALF_SIZE, size: WORLD_SIZE_METERS, segments });
}

/* ---------------------------------------------- תאימות לשמות הקודמים */

/** @deprecated השם הישן של `channelProximity`, כשהיה ואדי יחיד בגזרה */
export const wadiProximity = channelProximity;

/** @deprecated השם הישן של `CHANNEL_INFLUENCE_METERS` */
export const WADI_INFLUENCE_METERS = CHANNEL_INFLUENCE_METERS;

/** @deprecated השם הישן של `CHANNEL_CORE_HALF_WIDTH` */
export const WADI_CORE_HALF_WIDTH = CHANNEL_CORE_HALF_WIDTH;
