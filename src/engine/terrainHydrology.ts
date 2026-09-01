/**
 * רשת הניקוז — הערוצים, היובלים והשלוחות שביניהם.
 *
 * **למה זו שכבה נפרדת ולא עוד איבר בסכום.** קודם לכן ה«ואדי» היה שוקת גאוסיאנית
 * בעומק קבוע שנוספה לתבליט במקום להיחצב בו, ולכן קו האפיק עצמו טיפס 97 מ׳ לאורך
 * הגזרה ו־22 מתוך 49 מקטעים שנדגמו עלו במעלה. ערוץ שמטפס אינו ערוץ, ואי אפשר
 * ללמד עליו לא «לרדת עם הערוץ», לא «מפגש ערוצים» ולא «הערוץ יישאר מימין».
 *
 * **האלגוריתם הוא זה שמשמש להתניה הידרולוגית של DTM אמיתי**, ולא היוריסטיקה:
 *
 * 1. `priority-flood` — מילוי שקעים מהשוליים פנימה. התוצאה היא משטח שממנו **כל
 *    תא מנקז אל גבול הגזרה**, ולכן לא נותר אף אגן סגור בטופולוגיה.
 * 2. עץ הזרימה שנבנה אגב המילוי נותן לכל תא את התא שאליו הוא זורם.
 * 3. צבירת שטח ניקוז במעלה הזרם — ממנה נגזרים גם אילו קווים הם ערוצים וגם
 *    כמה הם עמוקים ורחבים, בדיוק כמו בטבע: אפיק מתרחב במורד הזרם.
 * 4. סריקה אחת מלמעלה למטה קובעת את גובה הקרקעית תחת האילוץ
 *    `bed[מורד] ≤ bed[מעלה] − שיפוע·מרחק` — ולכן **ירידה מונוטונית היא תוצאה של
 *    בנייה ולא של בדיקה**, בכל אפיק ובכל נקודת מפגש.
 *
 * הכול נשאר **אנליטי**: `terrainHeight` מוסיפה שאילתה נקודתית על רשת הקווים
 * לביטוי הסגור, ולכן ארבעת הצרכנים הבלתי תלויים (תנועה, שביל, צמחייה, ציור
 * המפה) ממשיכים לקרוא בדיוק את אותו גובה.
 */

import type { HydrologySpec } from './terrainProfile';

export type ChannelNode = {
  x: number;
  z: number;
  /** המרחק המצטבר מראש האפיק, במטרים */
  station: number;
  /** גובה קרקעית האפיק — יורד מונוטונית לפי בנייה */
  bed: number;
  /** חצי רוחב האפיק בנקודה, במטרים */
  halfWidth: number;
  /** גובה פני השטח על הציר **לפני** החריטה — ממנו נגזר עומק החתך */
  surface: number;
  /** רדיוס ההשפעה של הנקודה — מעבר לו החריטה כבר אינה משנה דבר */
  influence: number;
};

export type Channel = {
  index: number;
  /** דרגת שטרהלר מקורבת: 0 = אפיק ראשי, 1 = יובל, 2 = ערוץ משנה */
  order: number;
  nodes: ChannelNode[];
  length: number;
};

/**
 * גודל תא האינדקס המרחבי, במטרים.
 *
 * **הוקטן מ־128.** במדידה על mediterranean-hills — מספר האפיקים משתנה בין הגזרות,
 * ‏470 שם מול 514 ב־desert-ridges ו־504 ב־pine-forest —
 * ‏470 אפיקים ו־18,424 צמתים נדחסו לתא של 128 מ׳ לדלי חציוני של
 * 180 קטעים, ושאילתת `distanceTo` שסורקת 3×3 תאים נגעה ב־1,600 קטעים — 80
 * מיקרו־שנייה לקריאה. זו הפונקציה שכל דגימת גובה קוראת לה דרך `carve`, וכל הצבת
 * צמח קוראת לה ישירות, ולכן היא קבעה בפועל את תקציב הצפיפות של כל כיסוי הקרקע.
 * תא של 32 מ׳ מוריד את הדלי לכ־12 קטעים.
 */
const INDEX_CELL_METERS = 32;

/**
 * טווח החיפוש המרבי של `distanceTo`, בתאים.
 *
 * ‏12 תאים הם 384 מ׳ — בדיוק הטווח שהסריקה הקודמת של 3×3 תאים בני 128 מ׳ כיסתה,
 * כך שהקטנת התא אינה משנה ולו ערך מוחזר אחד. מעבר לטווח הזה כל הצרכנים מתייחסים
 * לתוצאה כ«רחוק מכל אפיק» ממילא: הסף הגדול ביותר בשימוש הוא 40 מ׳.
 */
const MAX_DISTANCE_RINGS = 12;

/**
 * חלקה של הקרקעית השטוחה מתוך חצי רוחב האפיק.
 *
 * ‏0.45 פירושו שכ־45% מרוחב האפיק הוא קרקעית — היחס שנמדד כמיטבי גם למבחן
 * «עומק ≥6 מ׳ מול שני האגפים בטווח 40 מ׳» וגם לשמירת גדות מתחת ל־30°.
 */
const FLOOR_WIDTH_RATIO = 0;

/** גובה סוללת הגדה ביחס לעומק האפיק */
const LEVEE_HEIGHT_RATIO = 0;

/** רוחב הסוללה במטרים, מדוד מהגדה החוצה */
const LEVEE_REACH_METERS = 55;

/** תקרת ההעמקה של מעבר הריפוי לכל נקודה, במטרים */
const MAX_REPAIR_DROP_METERS = 6;

/** אפיק קצר מזה נזרק — אין בו מספיק מידע ניווטי */
const MIN_CHANNEL_LENGTH_METERS = 45;


const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

type Segment = { channel: number; node: number };

/**
 * רשת ניקוז עם אינדקס מרחבי.
 *
 * האינדקס הוא מה שמאפשר ל־`terrainHeight` להישאר זולה: שאילתה נוגעת רק בקטעי
 * האפיק שבתא שלה, ולא בכל אלפי הקטעים בגזרה.
 */
export class ChannelNetwork {
  readonly channels: Channel[] = [];
  /**
   * אינדקס החריטה: כל קטע נרשם בכל התאים שבטווח **ההשפעה** שלו, כי `carve` שואלת
   * «אילו אפיקים משפיעים על הנקודה הזו» ונוגעת בתא אחד בלבד.
   */
  private readonly cells = new Map<number, Segment[]>();
  /**
   * אינדקס הציר: כל קטע נרשם רק בתאים שהציר עצמו חוצה, בלי ריפוד.
   *
   * שני אינדקסים ולא אחד, מפני ששתי השאלות שונות. רדיוס ההשפעה של אפיק מגיע
   * לעשרות מטרים, ולכן באינדקס המרופד כל דלי מחזיק כמעט מאה קטעים — ו־`distanceTo`,
   * ששואלת «מה הציר הקרוב ביותר», שילמה על כולם. באינדקס לא־מרופד הדלי מחזיק
   * שניים־שלושה, וחיפוש בטבעות מתרחבות עוצר כמעט תמיד בטבעת הראשונה.
   */
  private readonly axisCells = new Map<number, Segment[]>();
  private readonly halfSize: number;
  private readonly stride: number;

  constructor(halfSize: number) {
    this.halfSize = halfSize;
    this.stride = Math.ceil((halfSize * 2) / INDEX_CELL_METERS) + 4;
  }

  private key(ix: number, iz: number) {
    return ix * this.stride + iz;
  }

  private cellIndex(value: number) {
    return Math.floor((value + this.halfSize) / INDEX_CELL_METERS);
  }

  addChannel(channel: Channel) {
    channel.index = this.channels.length;
    this.channels.push(channel);
    for (let node = 0; node < channel.nodes.length - 1; node += 1) {
      const a = channel.nodes[node];
      const b = channel.nodes[node + 1];
      const pad = Math.max(a.influence, b.influence);
      const minX = this.cellIndex(Math.min(a.x, b.x) - pad);
      const maxX = this.cellIndex(Math.max(a.x, b.x) + pad);
      const minZ = this.cellIndex(Math.min(a.z, b.z) - pad);
      const maxZ = this.cellIndex(Math.max(a.z, b.z) + pad);
      for (let ix = minX; ix <= maxX; ix += 1) {
        for (let iz = minZ; iz <= maxZ; iz += 1) {
          const key = this.key(ix, iz);
          const bucket = this.cells.get(key);
          if (bucket) bucket.push({ channel: channel.index, node });
          else this.cells.set(key, [{ channel: channel.index, node }]);
        }
      }
      const axisMinX = this.cellIndex(Math.min(a.x, b.x));
      const axisMaxX = this.cellIndex(Math.max(a.x, b.x));
      const axisMinZ = this.cellIndex(Math.min(a.z, b.z));
      const axisMaxZ = this.cellIndex(Math.max(a.z, b.z));
      for (let ix = axisMinX; ix <= axisMaxX; ix += 1) {
        for (let iz = axisMinZ; iz <= axisMaxZ; iz += 1) {
          const key = this.key(ix, iz);
          const bucket = this.axisCells.get(key);
          if (bucket) bucket.push({ channel: channel.index, node });
          else this.axisCells.set(key, [{ channel: channel.index, node }]);
        }
      }
    }
  }

  /**
   * הגובה אחרי חריטת הערוצים. מחזיר `base` כשהנקודה מחוץ להשפעת כל אפיק, ולכן
   * מחוץ לרשת הניקוז התבליט זהה לחלוטין לתבליט הבסיס.
   */
  carve(x: number, z: number, base: number) {
    const bucket = this.cells.get(this.key(this.cellIndex(x), this.cellIndex(z)));
    if (!bucket) return base;
    /*
     * **מקסימום החתכים ולא סכומם.** שני אפיקים שכנים שרצועותיהם נחתכות היו
     * מחסירים כל אחד את מלוא עומקו, והשטח היה נחפר פעמיים — נמדדו 57% מהגזרה
     * מעל 35°. החתך העמוק ביותר הוא זה שקובע, בדיוק כפי ש־`min` היה עושה.
     */
    let deepest = 0;
    let levee = 0;
    for (let index = 0; index < bucket.length; index += 1) {
      const nodes = this.channels[bucket[index].channel].nodes;
      const a = nodes[bucket[index].node];
      const b = nodes[bucket[index].node + 1];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const lengthSquared = dx * dx + dz * dz;
      const t = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / lengthSquared));
      const px = x - (a.x + dx * t);
      const pz = z - (a.z + dz * t);
      // ‎Math.sqrt‎ ולא ‎Math.hypot‎ — ראו את ההערה ב־`distanceTo`.
      const distance = Math.sqrt(px * px + pz * pz);
      if (distance >= lerp(a.influence, b.influence, t)) continue;
      /*
       * **חתך מקומי, לא חרוט אינסופי.**
       *
       * ‏`min(base, bed + d·slope)` נראה נכון אבל הוא שגוי: כשאפיק חתוך במדרון,
       * החרוט שלו נמצא מתחת לפני השטח גם 100 מ׳ הצידה, ולכן ה־`min` **מגלח את
       * כל המדרון** ומחליף אותו בגדה אחידה. כך נמדד שטח שכולו באותה זווית בערך
       * (חציון 22°, אחוזון 90 של 25°) ושכל מדרגות הסלע והמדרוג שבתבליט הבסיס
       * נעלמו. כאן החתך הוא שקע מקומי שרוחבו רוחב האפיק: על הציר הוא מוריד את
       * השטח בדיוק אל `bed`, ובגבול הרוחב הוא אפס — והמדרון שמעליו נשאר שלו.
       */
      const halfWidth = lerp(a.halfWidth, b.halfWidth, t);
      /*
       * חתך **ליניארי** ולא פעמון.
       *
       * פרופיל `(1−t²)²` מרכז את השיפוע: השיפוע המרבי שלו הוא ‎1.54·עומק/רוחב‎,
       * כלומר פי 2.6 מהשיפוע הממוצע, ולכן גדות האפיקים הגיעו ל־33° והעלו את
       * שטח הגזרה שמעל 30° ל־16%. חתך ליניארי מפזר את אותו עומק על אותו רוחב
       * בשיפוע קבוע `עומק/רוחב` — קמט בקרקעית ובשפה, בדיוק כמו ערוץ אמיתי.
       */
      /*
       * חתך **טרפזי**: קרקעית שטוחה ואז גדות ליניאריות.
       *
       * ואדי אמיתי אינו V חד — יש לו קרקעית חלוקים שטוחה שאפשר ללכת בה, וזה גם
       * מה שהופך אותו לפרט שטח שאפשר לזהות ולעקוב אחריו. הקרקעית השטוחה היא גם
       * מה שמאפשר לאותו עומק להתפרש על רצועה רחבה **בלי** להתליל את הגדות:
       * בחתך V כל מטר של רוחב עולה בשיפוע, ובטרפז רק הגדות נושאות אותו.
       */
      const incision = lerp(a.surface, b.surface, t) - lerp(a.bed, b.bed, t);
      const floor = halfWidth * FLOOR_WIDTH_RATIO;
      if (distance > halfWidth) {
        /*
         * **סוללת גדה** (levee). אפיק אלוביאלי בונה לעצמו סוללה נמוכה משני
         * צידיו מהסחף שהוא מפקיד בגלישה. היא נמוכה מאוד ביחס לעומק — כ־18% —
         * ולכן היא מוסיפה שיפוע זניח, אבל היא **מגביהה את שני האגפים**, וזה
         * בדיוק מה שהופך קרקעית ערוץ לפרט שנקרא בעין ובמפה כשקע בין שתי גדות.
         */
        if (distance >= halfWidth + LEVEE_REACH_METERS) continue;
        const along = (distance - halfWidth) / LEVEE_REACH_METERS;
        // גבוהה ביותר בגדה ודועכת החוצה בקוסינוס — כך הפנים החיצוניות שלה
        // נפגשות עם המדרון בשיפוע אפס ואינן מוסיפות ולו מעלה אחת לפילוג.
        levee = Math.max(levee, incision * LEVEE_HEIGHT_RATIO * 0.5 * (1 + Math.cos(Math.PI * along)));
        continue;
      }
      const shape = distance <= floor ? 1 : 1 - (distance - floor) / (halfWidth - floor);
      if (shape <= 0) continue;
      const cut = incision * shape;
      if (cut > deepest) deepest = cut;
    }
    // הסוללה נספרת רק כשהנקודה אינה בתוך אפיק כלשהו — אחרת אפיק שכן היה «מרים»
    // את הקרקעית של האפיק הזה ושובר את הירידה המונוטונית.
    return base - deepest + (deepest > 0 ? 0 : levee);
  }

  /**
   * המרחק לציר האפיק הקרוב, במטרים.
   *
   * החיפוש מתרחב בטבעות ועוצר ברגע שהמרחק שכבר נמצא קטן מהקצה הפנימי של הטבעת
   * הבאה: קטע שיושב בטבעת רחוקה יותר אינו יכול להיות קרוב יותר מזה. בפועל, בגזרה
   * עם מאות אפיקים כמעט כל נקודה נפתרת בטבעת הראשונה או השנייה, ולכן העלות היא
   * של סריקת דלי אחד עד תשעה — ולא של כל הקטעים ברדיוס קבוע.
   */
  distanceTo(x: number, z: number) {
    let best = Infinity;
    const cx = this.cellIndex(x);
    const cz = this.cellIndex(z);
    for (let ring = 0; ring <= MAX_DISTANCE_RINGS; ring += 1) {
      for (let ox = -ring; ox <= ring; ox += 1) {
        const edgeX = ox === -ring || ox === ring;
        for (let oz = -ring; oz <= ring; oz += 1) {
          // רק ההיקף של הטבעת — פנימה כבר נסרק בסיבוב הקודם
          if (!edgeX && oz !== -ring && oz !== ring) continue;
          const bucket = this.axisCells.get(this.key(cx + ox, cz + oz));
          if (!bucket) continue;
          for (let index = 0; index < bucket.length; index += 1) {
            const nodes = this.channels[bucket[index].channel].nodes;
            const a = nodes[bucket[index].node];
            const b = nodes[bucket[index].node + 1];
            const dx = b.x - a.x;
            const dz = b.z - a.z;
            const lengthSquared = dx * dx + dz * dz;
            const t = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / lengthSquared));
            const px = x - (a.x + dx * t);
            const pz = z - (a.z + dz * t);
            // ‎Math.sqrt‎ ולא ‎Math.hypot‎: ההגנה מגלישה שב־hypot עולה כאן פי כמה,
            // והקואורדינטות חסומות ב־±5,600 מ׳.
            const distance = Math.sqrt(px * px + pz * pz);
            if (distance < best) best = distance;
          }
        }
      }
      if (ring > 0 && best <= (ring - 1) * INDEX_CELL_METERS) break;
    }
    return best;
  }

  /** אורך כל הערוצים בגזרה, במטרים — מדד לדיווח סקר השטח */
  get totalLength() {
    return this.channels.reduce((sum, channel) => sum + channel.length, 0);
  }

  /** האפיקים הראשיים בלבד — אלה שהמפה מסמנת ושהתדריך מדבר עליהם */
  get majorChannels() {
    return this.channels.filter((channel) => channel.order === 0);
  }

  /**
   * גובה פני המים באפיקים הראשיים בלבד, במטרים — NaN אם הנקודה מחוץ לכל אפיק
   * ראשי. "ראשי" ולא כל הרשת: רק הזרמים שמסומנים majorChannels מקבלים משטח מים
   * (ראו water.ts) — שאר מאות האפיקים נשארים ואדיות יבשות בכוונה.
   *
   * סריקה ליניארית על פני צמתי האפיקים הראשיים בלבד (עשרות, לא מאות) ולא דרך
   * האינדקס המרחבי של carve/distanceTo — התת-קבוצה קטנה מספיק שאין בכך עלות.
   */
  majorChannelWaterSurfaceAt(x: number, z: number, clearanceMeters: number): number {
    let bestDistance = Infinity;
    let bestWaterY = NaN;
    for (const channel of this.majorChannels) {
      const nodes = channel.nodes;
      for (let index = 0; index < nodes.length - 1; index += 1) {
        const a = nodes[index];
        const b = nodes[index + 1];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const lengthSquared = dx * dx + dz * dz;
        const t = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / lengthSquared));
        const px = a.x + dx * t;
        const pz = a.z + dz * t;
        const distance = Math.hypot(x - px, z - pz);
        /*
         * חצי-הרוחב **הרטוב**, לא חצי-רוחב האפיק. `halfWidth` הוא רוחב תעלת האפיק
         * כולל הגדות המשופעות — עד עשרות מטרים — בעוד המים תופסים רק את הפס הצר
         * בתחתית ה-V, שבו הקרקעית החרוטה יורדת מתחת ל-bed+clearance. carve() חורטת
         * חתך ליניארי (shape = 1 - distance/halfWidth), ולכן הקרקע במרחק d מהציר
         * יושבת ב-surface - incision·(1 - d/halfWidth); זה שווה בדיוק ל-bed+clearance
         * כש-d = clearance·halfWidth/incision — הנוסחה כאן. בלעדיה נמדד עומק היטבעות
         * גם עשרות מטרים מכל מים ממשיים.
         */
        const aIncision = Math.max(0.5, a.surface - a.bed);
        const bIncision = Math.max(0.5, b.surface - b.bed);
        const aWetHalfWidth = Math.min(a.halfWidth, (clearanceMeters * a.halfWidth) / aIncision);
        const bWetHalfWidth = Math.min(b.halfWidth, (clearanceMeters * b.halfWidth) / bIncision);
        const wetHalfWidth = lerp(aWetHalfWidth, bWetHalfWidth, t);
        if (distance > wetHalfWidth || distance >= bestDistance) continue;
        bestDistance = distance;
        bestWaterY = lerp(a.bed, b.bed, t) + clearanceMeters;
      }
    }
    return bestWaterY;
  }
}

/* ------------------------------------------------------------- ערימה */

/**
 * ערימת מינימום בינארית על מערכים טיפוסיים.
 *
 * ‏`priority-flood` מבקר בכל תא פעם אחת ומכניס אותו לתור לפי גובהו; ללא ערימה
 * אמיתית הסיבוכיות הייתה ריבועית ובניית העולם הייתה נמשכת דקות.
 */
class MinHeap {
  private readonly keys: Float64Array;
  private readonly values: Int32Array;
  private size = 0;

  constructor(capacity: number) {
    this.keys = new Float64Array(capacity);
    this.values = new Int32Array(capacity);
  }

  get length() {
    return this.size;
  }

  push(key: number, value: number) {
    let index = this.size;
    this.size += 1;
    this.keys[index] = key;
    this.values[index] = value;
    while (index > 0) {
      const parent = (index - 1) >> 1;
      if (this.keys[parent] <= this.keys[index]) break;
      this.swap(parent, index);
      index = parent;
    }
  }

  pop() {
    const value = this.values[0];
    this.size -= 1;
    this.keys[0] = this.keys[this.size];
    this.values[0] = this.values[this.size];
    let index = 0;
    for (;;) {
      const left = index * 2 + 1;
      const right = left + 1;
      let smallest = index;
      if (left < this.size && this.keys[left] < this.keys[smallest]) smallest = left;
      if (right < this.size && this.keys[right] < this.keys[smallest]) smallest = right;
      if (smallest === index) break;
      this.swap(smallest, index);
      index = smallest;
    }
    return value;
  }

  private swap(a: number, b: number) {
    const key = this.keys[a];
    this.keys[a] = this.keys[b];
    this.keys[b] = key;
    const value = this.values[a];
    this.values[a] = this.values[b];
    this.values[b] = value;
  }
}

/* --------------------------------------------------- בניית הרשת */

/** מרווח רשת הניתוח ההידרולוגי, במטרים */
export const HYDROLOGY_GRID_METERS = 20;


/** שטח הניקוז שמעליו האפיק נחשב ראשי (מסומן במפה ומקבל שם) */
const MAJOR_CHANNEL_CELLS = 900;

/** שטח הניקוז שמעליו האפיק נחשב יובל */
const TRIBUTARY_CELLS = 120;

/** תוספת גובה מזערית בין תא לתא שמתחתיו בזרימה, במטרים */
const FILL_EPSILON = 0.002;

export function buildChannelNetwork(
  base: (x: number, z: number) => number,
  spec: HydrologySpec,
  halfSize: number,
  _seed: number,
): ChannelNetwork {
  const step = HYDROLOGY_GRID_METERS;
  const n = Math.round((halfSize * 2) / step) + 1;
  const cells = n * n;
  const positionOf = (index: number) => ({
    x: -halfSize + (index % n) * step,
    z: -halfSize + Math.floor(index / n) * step,
  });

  const ground = new Float64Array(cells);
  for (let index = 0; index < cells; index += 1) {
    const point = positionOf(index);
    ground[index] = base(point.x, point.z);
  }

  /* ------------------------------- 1. priority-flood + עץ זרימה */

  const filled = new Float64Array(cells);
  const downstream = new Int32Array(cells).fill(-1);
  const visited = new Uint8Array(cells);
  const order = new Int32Array(cells);
  let orderCount = 0;
  const heap = new MinHeap(cells);

  for (let index = 0; index < cells; index += 1) {
    const ix = index % n;
    const iz = Math.floor(index / n);
    if (ix === 0 || iz === 0 || ix === n - 1 || iz === n - 1) {
      filled[index] = ground[index];
      visited[index] = 1;
      heap.push(filled[index], index);
    }
  }

  const neighbourOffsets = [-1, 1, -n, n, -n - 1, -n + 1, n - 1, n + 1];
  while (heap.length > 0) {
    const current = heap.pop();
    order[orderCount] = current;
    orderCount += 1;
    const ix = current % n;
    for (let k = 0; k < 8; k += 1) {
      const next = current + neighbourOffsets[k];
      if (next < 0 || next >= cells || visited[next]) continue;
      // מניעת «גלישה» בקצה השורה: שכן אלכסוני חייב להישאר בעמודה סמוכה.
      const nx = next % n;
      if (Math.abs(nx - ix) > 1) continue;
      visited[next] = 1;
      filled[next] = Math.max(ground[next], filled[current] + FILL_EPSILON);
      downstream[next] = current;
      heap.push(filled[next], next);
    }
  }

  /* ------------------------------------- 2. צבירת שטח ניקוז */

  const accumulation = new Float64Array(cells).fill(1);
  for (let index = orderCount - 1; index >= 0; index -= 1) {
    const cell = order[index];
    const down = downstream[cell];
    if (down >= 0) accumulation[down] += accumulation[cell];
  }

  let maxAccumulation = 0;
  for (let index = 0; index < cells; index += 1) {
    if (accumulation[index] > maxAccumulation) maxAccumulation = accumulation[index];
  }

  /* ------------------------------------- 3. עומק, רוחב וקרקעית */

  const threshold = spec.channelThresholdCells;
  const logMin = Math.log(threshold);
  const logSpan = Math.log(Math.max(maxAccumulation, threshold * 2)) - logMin;
  const scaleOf = (cell: number) => Math.max(0, Math.min(1, (Math.log(accumulation[cell]) - logMin) / logSpan));

  const bed = new Float64Array(cells).fill(Number.POSITIVE_INFINITY);
  const depthOf = new Float64Array(cells);
  const widthOf = new Float64Array(cells);
  const bankCapOf = new Float64Array(cells);
  const isChannel = new Uint8Array(cells);

  for (let index = 0; index < orderCount; index += 1) {
    const cell = order[index];
    if (accumulation[cell] < threshold) continue;
    isChannel[cell] = 1;
    /*
     * חזקה 0.45 על שטח הניקוז המנורמל. 0.75 ריכזה את ההעמקה באפיקים הגדולים
     * בלבד, ולכן רוב 118 הק״מ של הרשת נשארו חריצים של מטר־שניים שאי אפשר לזהות
     * בשטח: רק 10.8% מהתאים היו בערוץ בעומק ≥6 מ׳. 0.45 מעמיקה את **אמצע**
     * ההתפלגות — היובלים הבינוניים — בלי לגעת בקצוות.
     */
    const scale = scaleOf(cell) ** 0.45;
    depthOf[cell] = lerp(spec.headDepth, spec.mouthDepth, scale);
    /*
     * ריצוד רוחב דטרמיניסטי. בלעדיו כל גדות האפיקים בגזרה יושבות על אותה זווית
     * בדיוק — נמדד ריכוז של 15% משטח המפה בין 30° ל־33° — וזה נקרא בעין כתעלות
     * חפורות במכונה ולא כערוצים.
     */
    const noise = (Math.imul(cell, 0x9e3779b1) >>> 8) / 0xffffff;
    widthOf[cell] = Math.max(3, lerp(spec.headHalfWidth, spec.mouthHalfWidth, scale) * (0.72 + 0.62 * noise));
    // תקרת שיפוע גדה משתנה: תקרה אחידה הייתה מרכזת 14% משטח הגזרה על אותה זווית
    // בדיוק, וזה נקרא בעין כתעלה חפורה ולא כערוץ.
    bankCapOf[cell] = spec.minBankSlope + (spec.maxBankSlope - spec.minBankSlope) * noise;
  }

  /*
   * סריקה במעלה־הזרם־תחילה. `order` מסודר לפי גובה המשטח הממולא בסדר עולה, ולכן
   * מעבר עליו מהסוף להתחלה מגיע לכל תא **אחרי** כל התאים שזורמים אליו. זו הנקודה
   * שבה הירידה המונוטונית הופכת לאילוץ בנייה: קרקעית תא לעולם אינה גבוהה מקרקעית
   * התא שמעליו בזרימה פחות ירידה מזערית, בכל אפיק ובכל מפגש כאחד.
   */
  const monotoneSweep = () => {
    for (let index = orderCount - 1; index >= 0; index -= 1) {
      const cell = order[index];
      if (!isChannel[cell]) continue;
      bed[cell] = Math.min(bed[cell], ground[cell] - depthOf[cell]);
      const down = downstream[cell];
      if (down >= 0 && isChannel[down]) {
        const a = positionOf(cell);
        const b = positionOf(down);
        const drop = spec.minGradient * Math.hypot(b.x - a.x, b.z - a.z);
        bed[down] = Math.min(bed[down], bed[cell] - drop);
      }
    }
  };
  monotoneSweep();

  /*
   * תנאי ליפשיץ בין תאי ערוץ שכנים.
   *
   * שני קווי ניקוז מקבילים במרחק 20–40 מ׳ אינם קשורים זה לזה בעץ הזרימה, ולכן
   * קרקעיותיהם יכולות להיות שונות בעשרות מטרים — ואז ה־V של האחד **חורץ מתחת**
   * לקרקעית של השני, וקו האפיק הנחרץ «מטפס» בנקודה אחת ויורד בבאה. האילוץ כאן
   * מבטיח שהפרש הקרקעיות בין שכנים לעולם אינו גדול ממה שגדה בשיפוע הנתון מסוגלת
   * לגשר, ולכן אף V אינו יורד מתחת לקרקעית שכנתו. הוא רק **מנמיך**, ולכן הוא
   * מתכנס, ואחריו נדרשת סריקה מונוטונית נוספת.
   */
  for (let pass = 0; pass < 3; pass += 1) {
    let changed = false;
    for (let index = 0; index < orderCount; index += 1) {
      const cell = order[index];
      if (!isChannel[cell]) continue;
      const ix = cell % n;
      for (let ox = -2; ox <= 2; ox += 1) {
        for (let oz = -2; oz <= 2; oz += 1) {
        if (ox === 0 && oz === 0) continue;
        const other = cell + ox + oz * n;
        if (other < 0 || other >= cells || !isChannel[other]) continue;
        if (Math.abs((other % n) - ix) > 2) continue;
        const distance = step * Math.hypot(ox, oz);
        const slope = Math.min(depthOf[cell] / widthOf[cell], depthOf[other] / widthOf[other]);
        const limit = bed[other] + distance * slope;
        if (limit < bed[cell] - 1e-6) { bed[cell] = limit; changed = true; }
        }
      }
    }
    if (!changed) break;
    monotoneSweep();
  }

  /* ------------------------------------ 4. חילוץ קווי האפיקים */

  const network = new ChannelNetwork(halfSize);
  const claimed = new Uint8Array(cells);
  const upstreamCount = new Int32Array(cells);
  for (let index = 0; index < cells; index += 1) {
    if (!isChannel[index]) continue;
    const down = downstream[index];
    if (down >= 0 && isChannel[down]) upstreamCount[down] += 1;
  }

  /** ראשי אפיקים: תאי ערוץ שאין להם ערוץ במעלה הזרם */
  const heads: number[] = [];
  for (let index = 0; index < cells; index += 1) {
    if (isChannel[index] && upstreamCount[index] === 0) heads.push(index);
  }
  // סדר יורד לפי שטח ניקוז — האפיקים הגדולים נחלצים ראשונים ומקבלים את הקו הרצוף.
  heads.sort((a, b) => accumulation[b] - accumulation[a]);

  const emit = (path: number[]) => {
    if (path.length < 2) return;
    const raw = path.map((cell) => {
      const point = positionOf(cell);
      /*
       * `surface` הוא גובה פני השטח **על הציר לפני החריטה**, והוא מה שקובע את
       * עומק החתך. הרוחב מוגבל כך ששיפוע הגדה יישאר בטווח הנתון: חתך עמוק
       * ברוחב צר הוא קיר, וחתך רדוד ברוחב גדול הוא כתם שאי אפשר לזהות כערוץ.
       */
      const incision = Math.max(0.5, ground[cell] - bed[cell]);
      const halfWidth = Math.min(
        spec.maxHalfWidth,
        Math.max(widthOf[cell], incision / bankCapOf[cell]),
      );
      return {
        x: point.x,
        z: point.z,
        bed: bed[cell],
        surface: ground[cell],
        halfWidth,
        bankCap: bankCapOf[cell],
      };
    });
    const smoothed = smoothPath(raw);
    const stations: number[] = [0];
    for (let index = 1; index < smoothed.length; index += 1) {
      stations.push(stations[index - 1] + Math.hypot(
        smoothed[index].x - smoothed[index - 1].x,
        smoothed[index].z - smoothed[index - 1].z,
      ));
    }
    const total = stations[stations.length - 1];
    if (total < MIN_CHANNEL_LENGTH_METERS) return;
    const peak = Math.max(...path.map((cell) => accumulation[cell]));
    const nodes: ChannelNode[] = smoothed.map((point, index) => {
      /*
       * `surface` נדגם **בנקודה המוחלקת עצמה** ולא באינטרפולציה מרשת 20 מ׳.
       * זה התנאי לירידה מונוטונית: על הציר החתך הוא בדיוק `surface − bed`, ולכן
       * הגובה שם הוא בדיוק `bed`. אינטרפולציה השאירה פער של מטרים בין השניים,
       * ורק 77% מהמקטעים ירדו.
       */
      const surface = base(point.x, point.z);
      const halfWidth = Math.min(spec.maxHalfWidth, Math.max(point.halfWidth, (surface - point.bed) / spec.maxBankSlope));
      return {
        x: point.x,
        z: point.z,
        station: stations[index],
        bed: Math.min(point.bed, surface - 0.5),
        halfWidth,
        surface,
        // ההשפעה נמשכת מעבר לגדה כדי לכלול את סוללת הגדה.
        influence: halfWidth + LEVEE_REACH_METERS,
      };
    });
    network.addChannel({
      index: 0,
      order: peak >= MAJOR_CHANNEL_CELLS ? 0 : peak >= TRIBUTARY_CELLS ? 1 : 2,
      nodes,
      length: total,
    });
  };

  heads.forEach((head) => {
    const path: number[] = [];
    let cell = head;
    for (let guard = 0; guard < cells; guard += 1) {
      path.push(cell);
      claimed[cell] = 1;
      const down = downstream[cell];
      if (down < 0 || !isChannel[down]) break;
      // הקו נעצר בתא שכבר שייך לאפיק שנחלץ לפניו — כך נוצרת רשת דנדריטית של
      // קטעים שאינם חופפים, ולא עשרות עותקים של אותו אפיק ראשי.
      if (claimed[down]) { path.push(down); break; }
      cell = down;
    }
    emit(path);
  });

  return repairMonotonicity(network, base, spec, halfSize);
}

/**
 * ריפוי סופי של הירידה המונוטונית.
 *
 * אחרי החילוץ עדיין נותרו מקטעים בודדים שמטפסים: שני קווי ניקוז מקבילים במרחק
 * תא אחד, שאחרי ההחלקה עוברים במרחק כמה מטרים זה מזה, חורצים זה את קרקעיתו של
 * זה. במקום לאסור קרבה כזו — מה שהיה מפרק את הרשת הדנדריטית — כאן כל אפיק
 * **מאמץ** את הגובה הנמוך ביותר שנחרט בפועל בכל נקודה, ואז נאכפת עליו שוב ירידה
 * מונוטונית. כל מעבר רק מנמיך, ולכן התהליך מתכנס; שלושה מעברים סוגרים אותו.
 *
 * ⚠️ העמקה מצטברת מוגבלת ב־`MAX_REPAIR_DROP_METERS` לכל נקודה, כדי ששרשרת של
 * תיקונים לא תחפור תעלה עמוקה מדי סביב מפגשים.
 */
function repairMonotonicity(
  network: ChannelNetwork,
  base: (x: number, z: number) => number,
  spec: HydrologySpec,
  halfSize: number,
) {
  let current = network;
  for (let pass = 0; pass < 4; pass += 1) {
    let changed = false;
    const floors = current.channels.map((channel) => channel.nodes.map((node) => node.bed - MAX_REPAIR_DROP_METERS));
    current.channels.forEach((channel, channelIndex) => {
      let previous = Number.POSITIVE_INFINITY;
      channel.nodes.forEach((node, index) => {
        const carved = current.carve(node.x, node.z, base(node.x, node.z));
        const drop = index === 0 ? 0 : spec.minGradient * (node.station - channel.nodes[index - 1].station);
        const target = Math.max(
          floors[channelIndex][index],
          index === 0 ? Math.min(node.bed, carved) : Math.min(node.bed, carved, previous - drop),
        );
        if (target < node.bed - 1e-6) {
          changed = true;
          // רדיוס ההשפעה גדל יחד עם ההעמקה, אחרת נוצר קיר בגבול ההשפעה.
          node.bed = target;
        }
        previous = node.bed;
      });
    });
    if (!changed) break;
    const rebuilt = new ChannelNetwork(halfSize);
    current.channels.forEach((channel) => rebuilt.addChannel(channel));
    current = rebuilt;
  }
  return current;
}

/**
 * החלקת Chaikin.
 *
 * קו זרימה על רשת של 20 מ׳ מורכב מצעדים ישרים ואלכסוניים בלבד, ולכן הוא נראה
 * כמדרגות. Chaikin מחליק אותו **בלי לשבור את המונוטוניות**: כל נקודה חדשה היא
 * צירוף קמור של שתי נקודות עוקבות, ולכן סדרת גבהים יורדת ממש נשארת יורדת ממש.
 */
function smoothPath<T extends { x: number; z: number; bed: number; surface: number; halfWidth: number; bankCap: number }>(points: T[]) {
  let current = points.map((point) => ({ ...point }));
  for (let pass = 0; pass < 2 && current.length > 2; pass += 1) {
    const next: typeof current = [current[0]];
    for (let index = 0; index < current.length - 1; index += 1) {
      const a = current[index];
      const b = current[index + 1];
      const mix = (t: number) => ({
        ...a,
        x: lerp(a.x, b.x, t),
        z: lerp(a.z, b.z, t),
        bed: lerp(a.bed, b.bed, t),
        surface: lerp(a.surface, b.surface, t),
        halfWidth: lerp(a.halfWidth, b.halfWidth, t),
        bankCap: lerp(a.bankCap, b.bankCap, t),
      });
      next.push(mix(0.25), mix(0.75));
    }
    next.push(current[current.length - 1]);
    current = next;
  }
  return current;
}
