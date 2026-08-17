/**
 * מטמון הגזרה — הקומה שמחברת בין התבליט לאחסון.
 *
 * שני חישובים שולטים בזמן הכניסה למשימה, ושניהם פונקציה של הפרופיל וה־seed
 * בלבד:
 *
 * | חישוב | נמדד | מה מחליף אותו |
 * |---|---:|---|
 * | `buildChannelNetwork` | ‎603 מ״ש | שחזור מהצמתים, ‎52 מ״ש |
 * | דגימת ‎162 אלף נקודות סריג | ‎1,736 מ״ש | קריאה ממערך, ‎~5 מ״ש |
 *
 * **אין כאן ולו קירוב אחד.** הצמתים המשוחזרים מחזירים `carve` ו־`distanceTo`
 * זהים למקור — נאכף ב־`terrainCache.spec.ts` כשוויון מדויק על 4,000 נקודות —
 * והסריג מחזיק בדיוק את הערכים שהדגימה החיה מחזירה באותן נקודות. הגרפיקה,
 * התבליט והעבירות אינם משתנים; מה שמשתנה הוא זמן ההמתנה בלבד.
 *
 * ## מה מבטיח שהמטמון אינו מיושן
 *
 * מפתח הרשומה הוא `identity@buildId`:
 *
 * - `identity` הוא הפרופיל וה־seed, כלומר זהות הגזרה.
 * - `buildId` הוא גיבוב של **קוד מקור התבליט עצמו**, שנקבע בזמן הבנייה
 *   ‏(`__TERRAIN_BUILD_ID__`, ראו `vite.config.ts`). כל עריכה ב־`terrain.ts`,
 *   ב־`terrainHydrology.ts`, ברעש, במסדרון הדרך או בקובצי הפרופילים משנה אותו,
 *   ולכן רשומה שנשמרה מקוד ישן לעולם אינה נקראת. הרשימה כוללת גם את מודולי
 *   המטמון עצמם, מפני ששינוי **פורמט** השמירה פוסל רשומה בדיוק כמו שינוי בחשבון
 *   התבליט. זו הסיבה שהמנגנון אינו נשען על מספר גרסה שמישהו צריך לזכור להעלות.
 */

import { WORLD_HALF_SIZE } from './coordinates';
import {
  activeChannelNetwork,
  installChannelNetwork,
  installTerrainLattice,
  latticeCompletion,
  latticeSnapshot,
  terrainIdentity,
} from './terrain';
import { ChannelNetwork, type Channel } from './terrainHydrology';
import { readBake, writeBake } from './terrainStore';

/** מספר השדות המספריים בצומת אפיק */
const NODE_FIELDS = 7;

/**
 * מזהה הבנייה של קוד התבליט.
 *
 * ‏`typeof` ולא קריאה ישירה: הבדיקות ותסריטי הסקר רצים דרך esbuild בלי ה־define
 * של Vite, ושם המזהה פשוט אינו קיים. במצב הזה אין אחסון מתמיד — וזה בדיוק מה
 * שנכון לתסריט שמודד את התבליט.
 */
export const TERRAIN_BUILD_ID = typeof __TERRAIN_BUILD_ID__ === 'string' ? __TERRAIN_BUILD_ID__ : '';

const bakeKey = (identity: string) => `${identity}@${TERRAIN_BUILD_ID}`;

/** גזרות שכבר נשמרו בהרצה הזו — כדי לא לכתוב שלושה מגה־בייט פעמיים */
const persisted = new Set<string>();

/* ------------------------------------------------------- סריאליזציה */

export function packChannels(channels: readonly Channel[]) {
  let nodeCount = 0;
  for (const channel of channels) nodeCount += channel.nodes.length;
  /*
   * ‏`Float64` ולא `Float32` לצמתים.
   *
   * ‏Float32 עלה חצי מגה־בייט פחות, והחזיר `carve` שנבדל מהמקור ב־1.1 מיקרון.
   * המספר עצמו חסר משמעות — אבל ההבטחה של השכבה הזו היא שגזרה שנקראה מהאחסון
   * **אינה ניתנת להבחנה** מגזרה שחושבה, וברגע שמותר לה להיות «כמעט», אין יותר
   * קו שמפריד בין מטמון לקירוב. הבדיקה ב־`terrainCache.spec.ts` דורשת שוויון
   * מדויק בדיוק מהסיבה הזו.
   */
  const channelNodes = new Float64Array(nodeCount * NODE_FIELDS);
  const channelStarts = new Int32Array(channels.length + 1);
  const channelOrders = new Int32Array(channels.length);
  const channelLengths = new Float64Array(channels.length);
  let cursor = 0;
  channels.forEach((channel, index) => {
    channelStarts[index] = cursor;
    channelOrders[index] = channel.order;
    channelLengths[index] = channel.length;
    for (const node of channel.nodes) {
      channelNodes[cursor * NODE_FIELDS] = node.x;
      channelNodes[cursor * NODE_FIELDS + 1] = node.z;
      channelNodes[cursor * NODE_FIELDS + 2] = node.station;
      channelNodes[cursor * NODE_FIELDS + 3] = node.bed;
      channelNodes[cursor * NODE_FIELDS + 4] = node.halfWidth;
      channelNodes[cursor * NODE_FIELDS + 5] = node.surface;
      channelNodes[cursor * NODE_FIELDS + 6] = node.influence;
      cursor += 1;
    }
  });
  channelStarts[channels.length] = cursor;
  return { channelNodes, channelStarts, channelOrders, channelLengths };
}

/** רשת הניקוז כמערכים גולמיים — הצורה שנשמרת ונקראת מהאחסון */
export type PackedChannels = {
  channelNodes: Float64Array;
  channelStarts: Int32Array;
  channelOrders: Int32Array;
  channelLengths: Float64Array;
};

export function unpackChannels(bake: PackedChannels): ChannelNetwork | null {
  const { channelNodes, channelStarts, channelOrders, channelLengths } = bake;
  const count = channelOrders.length;
  if (channelStarts.length !== count + 1) return null;
  if (channelNodes.length !== channelStarts[count] * NODE_FIELDS) return null;
  const network = new ChannelNetwork(WORLD_HALF_SIZE);
  for (let index = 0; index < count; index += 1) {
    const from = channelStarts[index];
    const to = channelStarts[index + 1];
    if (to <= from) return null;
    const nodes = [];
    for (let node = from; node < to; node += 1) {
      const at = node * NODE_FIELDS;
      nodes.push({
        x: channelNodes[at],
        z: channelNodes[at + 1],
        station: channelNodes[at + 2],
        bed: channelNodes[at + 3],
        halfWidth: channelNodes[at + 4],
        surface: channelNodes[at + 5],
        influence: channelNodes[at + 6],
      });
    }
    network.addChannel({ index, order: channelOrders[index], length: channelLengths[index], nodes });
  }
  return network;
}

/* ------------------------------------------------------------ קריאה */

export type PrimeResult = 'hit' | 'miss' | 'unavailable';

/**
 * טעינת גזרה שמורה, אם קיימת.
 *
 * נקראת **לפני** שמשהו נוגע בתבליט. התוצאה מותקנת כ«ממתינה»: היא נכנסת לתוקף
 * ברגע שהגזרה עם אותה זהות נעשית פעילה, ואם המשתמש בחר גזרה אחרת היא פשוט
 * אינה נלקחת. כך אין תלות בסדר שבין קריאה אסינכרונית לבחירת המשימה.
 */
export async function primeTerrainCache(identity: string): Promise<PrimeResult> {
  if (!TERRAIN_BUILD_ID) return 'unavailable';
  const bake = await readBake(bakeKey(identity));
  if (!bake || bake.buildId !== TERRAIN_BUILD_ID || bake.identity !== identity) return 'miss';
  /*
   * בדיקת טיפוס ולא רק בדיקת אורך. מזהה הבנייה כבר פוסל פורמט ישן, אבל רשומה
   * ב־IndexedDB היא הדבר היחיד כאן שהגיע מהרצה קודמת ואינו בשליטת הקוד הזה;
   * מערך ברוחב אחר היה נקרא בלי להתלונן ומחזיר תבליט שנבדל מהמפה.
   */
  if (!(bake.channelNodes instanceof Float64Array) || !(bake.heights instanceof Float32Array)) return 'miss';
  const network = unpackChannels(bake);
  if (!network) return 'miss';
  if (!installTerrainLattice(identity, bake.heights, bake.colors)) return 'miss';
  installChannelNetwork(identity, network);
  // גזרה שהגיעה מהאחסון כבר שמורה; אין לכתוב אותה בחזרה.
  persisted.add(bakeKey(identity));
  return 'hit';
}

/* ------------------------------------------------------------ כתיבה */

const idle = (task: () => void) => {
  if (typeof requestIdleCallback === 'function') requestIdleCallback(() => task(), { timeout: 4000 });
  else setTimeout(task, 500);
};

/**
 * שמירת הגזרה הפעילה, ברגע שהיא שלמה.
 *
 * נקראת בסיום בניית השטח. שני תנאים: הסריג נדגם במלואו — גזרה שנבנתה בתצוגה
 * מקדימה בלבד אינה שלמה ואסור לשמור אותה — והרשומה טרם נכתבה בהרצה הזו.
 * הכתיבה עצמה נדחית לזמן סרק, מפני שהיא מתרחשת בדיוק כשהחניך מתחיל לנוע.
 */
export function persistActiveTerrain() {
  if (!TERRAIN_BUILD_ID) return;
  const identity = terrainIdentity();
  const key = bakeKey(identity);
  if (persisted.has(key) || latticeCompletion() < 1) return;
  persisted.add(key);
  idle(() => {
    const { heights, colors } = latticeSnapshot();
    void writeBake({
      key,
      identity,
      buildId: TERRAIN_BUILD_ID,
      savedAt: Date.now(),
      heights,
      colors,
      ...packChannels(activeChannelNetwork().channels),
    });
  });
}
