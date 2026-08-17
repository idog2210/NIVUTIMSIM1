/**
 * אחסון מתמיד של גזרה מחושבת.
 *
 * הגזרה היא פונקציה דטרמיניסטית של הפרופיל ושל ה־seed בלבד, ובנייתה עולה כשתי
 * שניות של main thread: כ־600 מ״ש לרשת הניקוז וכ־1,700 מ״ש לדגימת 162 אלף נקודות
 * הסריג. אין שום סיבה לשלם את זה יותר מפעם אחת לכל התקנה — התוצאה אינה תלויה
 * בשום דבר שמשתנה בין הרצות.
 *
 * ‏IndexedDB ולא localStorage: המטען הוא כשלושה וחצי מגה־בייט של מערכים מוקלדים,
 * ו־IndexedDB שומר אותם כמות שהם דרך אלגוריתם השכפול המובנה — בלי המרה ל־Base64
 * ובלי `JSON.parse` על מיליוני מספרים. ‏localStorage היה גם חורג ממכסת ה־5MB
 * וגם חוסם את ה־main thread בכתיבה.
 *
 * שכבה זו אינה יודעת דבר על תבליט: היא קוראת וכותבת רשומה. ההחלטה מה תקף ומה
 * מיושן נמצאת ב־`terrainCache.ts`.
 */

const DATABASE_NAME = 'mitzpan-terrain';
const DATABASE_VERSION = 1;
const STORE_NAME = 'bakes';

/**
 * כמה גזרות נשמרות במקביל.
 *
 * «ניווט חדש באותו קושי» מגריל seed משעון הקיר, ולכן כל לחיצה יוצרת גזרה חדשה.
 * בלי תקרה האחסון היה גדל בשלושה מגה־בייט ללחיצה עד שהדפדפן מתחיל למחוק
 * בעצמו — ואז הוא מוחק לפי שיקוליו, כולל את גזרת האימון הקבועה שהיא היחידה
 * שבאמת חוזרת. שלוש רשומות מחזיקות את גזרת האימון ואת שתי הגזרות האחרונות.
 */
const MAX_ENTRIES = 3;

export type TerrainBake = {
  /** מפתח הרשומה: זהות הגזרה ומזהה הבנייה */
  key: string;
  identity: string;
  buildId: string;
  savedAt: number;
  heights: Float32Array;
  colors: Float32Array;
  /**
   * צמתי רשת הניקוז — שבעה מספרים לצומת, ברצף.
   *
   * ‏64 ביט ולא 32: ראו את הנימוק ב־`packChannels`. ההפרש בנפח הוא חצי מגה־בייט,
   * וההפרש בתוצאה הוא בין «זהה» ל«כמעט».
   */
  channelNodes: Float64Array;
  /** אינדקס הצומת הראשון של כל אפיק, ועוד ערך סוגר */
  channelStarts: Int32Array;
  channelOrders: Int32Array;
  channelLengths: Float64Array;
};

function openDatabase(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') {
      resolve(null);
      return;
    }
    let request: IDBOpenDBRequest;
    try {
      request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    } catch {
      // מצב פרטי בדפדפנים מסוימים חוסם את IndexedDB לגמרי.
      resolve(null);
      return;
    }
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        database.createObjectStore(STORE_NAME, { keyPath: 'key' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => resolve(null);
    request.onblocked = () => resolve(null);
  });
}

function finish<T>(transaction: IDBTransaction, value: () => T): Promise<T | null> {
  return new Promise((resolve) => {
    transaction.oncomplete = () => resolve(value());
    transaction.onerror = () => resolve(null);
    transaction.onabort = () => resolve(null);
  });
}

/** הרשומה השמורה למפתח, או `null` כשאין כזו ובכל תקלת אחסון */
export async function readBake(key: string): Promise<TerrainBake | null> {
  const database = await openDatabase();
  if (!database) return null;
  try {
    const transaction = database.transaction(STORE_NAME, 'readonly');
    const request = transaction.objectStore(STORE_NAME).get(key);
    const bake = await finish(transaction, () => (request.result as TerrainBake | undefined) ?? null);
    return bake ?? null;
  } catch {
    return null;
  } finally {
    database.close();
  }
}

/**
 * כתיבת רשומה ופינוי הישנות.
 *
 * הפינוי נעשה באותה טרנזקציה: שתי טרנזקציות נפרדות היו יכולות להשאיר את
 * האחסון מעל התקרה אם השנייה נכשלה.
 */
export async function writeBake(bake: TerrainBake): Promise<boolean> {
  const database = await openDatabase();
  if (!database) return false;
  try {
    const transaction = database.transaction(STORE_NAME, 'readwrite');
    const store = transaction.objectStore(STORE_NAME);
    store.put(bake);
    const listing = store.getAll();
    listing.onsuccess = () => {
      const entries = (listing.result as TerrainBake[])
        .sort((a, b) => b.savedAt - a.savedAt)
        .slice(MAX_ENTRIES);
      entries.forEach((entry) => store.delete(entry.key));
    };
    return (await finish(transaction, () => true)) ?? false;
  } catch {
    // מכסת אחסון מלאה — הגזרה תיבנה מחדש בהרצה הבאה, וזו התנהגות תקינה.
    return false;
  } finally {
    database.close();
  }
}

/** מחיקת כל הגזרות השמורות — נחשף במסך ההגדרות */
export async function clearBakes(): Promise<boolean> {
  const database = await openDatabase();
  if (!database) return false;
  try {
    const transaction = database.transaction(STORE_NAME, 'readwrite');
    transaction.objectStore(STORE_NAME).clear();
    return (await finish(transaction, () => true)) ?? false;
  } catch {
    return false;
  } finally {
    database.close();
  }
}
