import * as THREE from 'three';

/**
 * כרטיסי הצמחייה — **אטלס** של וריאנטים, שנוצר בקוד ולא נטען מקובץ.
 *
 * שני דורות של תיקון מתועדים כאן, ושניהם על אותה שאלה: כמה פעמים חוזר על עצמו
 * אותו פיקסל בעולם.
 *
 * הדור הראשון: כרטיסי הצמרת דגמו את `twig-albedo.jpg`, שהוא אטלס של פוליהייבן —
 * ענף אחד קטן בפינה, ולצידו איצטרובלים, קליפה וקש. כל כרטיס בעולם הציג את האטלס
 * כולו, ולכן העצים נראו כמקלות עם כתמים כהים.
 *
 * הדור השני, שזהו תיקונו: הכרטיס אמנם צויר כענף אמיתי — אבל **ענף אחד**. עם 28
 * כרטיסים לצמרת ו־4,306 עצים בגזרה, אותו ציור בדיוק הופיע כ־120 אלף פעם. העין
 * אינה סופרת עצים, אבל היא קולטת מיד שכל הצמרות בנויות מאותה חתיכה — וזו התחושה
 * של «חורש שהודבק מאובייקט אחד».
 *
 * כאן כל מין מקבל **תשעה ענפים שונים** באטלס אחד: שלד אחר, צפיפות אחרת, גוון
 * אחר, ומחטים מתות או איצטרובל בחלקם. כל כרטיס בצמרת מקבל אריח אחר (`aCardTile`),
 * וכל עץ מסובב את כל ההקצאה שלו באריח אחד או יותר (`aTileShift`), כך שגם שני עצים
 * שכנים שחולקים גיאומטריה אינם מציגים את אותו סידור. העלות: טקסטורה אחת גדולה
 * יותר, אפס קריאות ציור נוספות ואפס משולשים נוספים.
 *
 * ⚠️ הצורות והצבעים הם החלטה ויזואלית שלא אומתה מול חומר הקורס.
 */

/**
 * מרחב הציור של אריח, ביחידות.
 *
 * כל פונקציות הציור עובדות בריבוע של 512 יחידות **ללא תלות** ברזולוציה בפועל:
 * הקנבס מקבל `scale` לפני כל אריח. כך אפשר לתת לכל סוג את הרזולוציה שהוא באמת
 * צריך בלי לגעת בקוד הציור.
 */
const TILE_PIXELS = 512;

/**
 * רזולוציית האריח בפועל, לכל סוג.
 *
 * שבעה אטלסים ב־512 לאריח היו 53MB בזיכרון ה־GPU. שניים מהם אינם צריכים את
 * הרזולוציה הזו כלל: הצמרות הרחוקות נראות רק מעבר ל־180 מ׳, שם עץ תופס פחות
 * מ־40 פיקסלים, והפרחים הם פרט של עשרה סנטימטרים שנראה מטרים ספורים. ‏256
 * לאריח בשניהם חוסך 12MB בלי הפרש נראה לעין.
 */
const ATLAS_TILE_PIXELS: Record<string, number> = {
  pine: 512,
  oak: 512,
  grass: 512,
  shrub: 512,
  'pine-crown': 256,
  'oak-crown': 256,
  flower: 256,
};

/** כמה טבעות פיקסלים הצבע מורחב אל תוך השטח השקוף */
const DILATE_RINGS = 6;

/**
 * שוליים פנימיים בדגימת האריח, כחלק מרוחבו.
 *
 * ברמות ה־mip הנמוכות דגימה אחת מכסה כמה אריחים, וצבע של ענף שכן זולג פנימה.
 * הזזה של שני פיקסלים פנימה (מתוך 512) מרחיקה את הדגימה מהתפר בלי שהצללית תיפגע.
 */
export const TILE_INSET = 0.004;

export type FoliageKind = 'pine' | 'oak' | 'grass' | 'shrub' | 'flower' | 'pine-crown' | 'oak-crown';

/**
 * פריסת האטלס לכל סוג.
 *
 * ‏3×3 לכרטיסי הענף — שם החזרתיות בולטת ביותר, מפני שכרטיס ענף נראה מקרוב ובעשרות
 * עותקים על אותו עץ. ‏2×2 לצמרות הרחוקות, לעשב ולשיחים; אלה נראים או מרחוק או
 * בגודל קטן, ושם ארבעה וריאנטים מספיקים כדי שהעין לא תזהה חזרה.
 */
const ATLAS_TILES_PER_ROW: Record<FoliageKind, number> = {
  pine: 3,
  oak: 3,
  'pine-crown': 2,
  'oak-crown': 2,
  grass: 2,
  shrub: 2,
  flower: 2,
};

export type FoliageAtlas = {
  texture: THREE.Texture;
  tilesPerRow: number;
  tileCount: number;
};

const cache = new Map<FoliageKind, HTMLCanvasElement>();

/**
 * אטלס כרטיסים לצמחייה.
 *
 * הקנבס נשמר במטמון ברמת המודול — ציור אטלס עולה עשרות מילישניות והמנוע נבנה
 * מחדש בכל ניסיון — אבל ה־`CanvasTexture` נוצר בכל פעם מחדש, כך שה־dispose של
 * מנוע אחד אינו הורג את הטקסטורה של המנוע הבא.
 */
export function foliageAtlas(kind: FoliageKind, anisotropy: number): FoliageAtlas {
  const tilesPerRow = ATLAS_TILES_PER_ROW[kind];
  let canvas = cache.get(kind);
  if (!canvas) {
    canvas = drawAtlas(kind, tilesPerRow);
    cache.set(kind, canvas);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = anisotropy;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  return { texture, tilesPerRow, tileCount: tilesPerRow * tilesPerRow };
}

/** מנקה את המטמון — קיים עבור הבדיקות בלבד */
export function clearFoliageCache() {
  cache.clear();
}

/* ------------------------------------------------------------- הציור */

function drawAtlas(kind: FoliageKind, tilesPerRow: number) {
  const pixels = ATLAS_TILE_PIXELS[kind] ?? TILE_PIXELS;
  const canvas = document.createElement('canvas');
  canvas.width = pixels * tilesPerRow;
  canvas.height = pixels * tilesPerRow;
  const context = canvas.getContext('2d');
  if (!context) return canvas;
  context.clearRect(0, 0, canvas.width, canvas.height);

  for (let tile = 0; tile < tilesPerRow * tilesPerRow; tile += 1) {
    context.save();
    context.translate((tile % tilesPerRow) * pixels, Math.floor(tile / tilesPerRow) * pixels);
    context.scale(pixels / TILE_PIXELS, pixels / TILE_PIXELS);
    // חיתוך לאריח: משיכה שגולשת החוצה הייתה מופיעה על ענף אחר לגמרי.
    context.beginPath();
    context.rect(0, 0, TILE_PIXELS, TILE_PIXELS);
    context.clip();
    context.lineCap = 'round';
    context.lineJoin = 'round';
    const random = mulberry32(KIND_SEED[kind] + tile * 0x9e3779b9);
    if (kind === 'pine') drawPineSpray(context, random);
    else if (kind === 'oak') drawBroadleafSpray(context, random);
    else if (kind === 'grass') drawGrassTuft(context, random);
    else if (kind === 'shrub') drawShrubMass(context, random);
    else if (kind === 'pine-crown') drawCrownImpostor(context, random, 'pine');
    else if (kind === 'oak-crown') drawCrownImpostor(context, random, 'oak');
    else drawFlowerTuft(context, random);
    context.restore();
  }

  dilateAlpha(context, canvas.width, canvas.height);
  return canvas;
}

const KIND_SEED: Record<FoliageKind, number> = {
  pine: 0x51a3,
  oak: 0x2c77,
  grass: 0x9e14,
  shrub: 0x40bd,
  flower: 0x77e2,
  'pine-crown': 0x1d55,
  'oak-crown': 0x6ba9,
};

const S = TILE_PIXELS;

type Branch = { x0: number; y0: number; x1: number; y1: number; bow: number; depth: number };

/**
 * שלד ענף בשני דורות הסתעפות.
 *
 * דור אחד נותן «מטאטא»: כל הענפים יוצאים מנקודה אחת ומתפרשׂים כמניפה, וזו צורה
 * שלא קיימת בטבע. הסתעפות שנייה — ענפון שיוצא מאמצע ענף ולא מבסיסו — היא מה
 * שנותן לצללית את הפיצול הבלתי־סדיר שהעין מזהה כענף אמיתי.
 *
 * הכרטיס יושב בעולם כשרוחבו בכיוון הרדיאלי מהגזע החוצה, ולכן הציר הראשי אופקי
 * ובסיסו בקצה השמאלי.
 */
function buildBranchSkeleton(random: () => number, options: {
  primaries: number;
  primaryLength: [number, number];
  spread: number;
  secondaryChance: number;
}) {
  /*
   * הענף נשאר בתוך תיבה שמשאירה שוליים לעלים עצמם.
   *
   * **בלי החסימה הזו הצללית נחתכת בקו ישר בגבול האריח**, וקו ישר הוא בדיוק מה
   * שחושף לעין שהצמרת בנויה ממלבנים. השוליים רחבים כדי הפיזור של המחט או העלה
   * סביב הענף, ולא רק כדי עובי הענף.
   */
  const minX = S * 0.05;
  const maxX = S * 0.87;
  const minY = S * 0.13;
  const maxY = S * 0.87;
  const clampX = (value: number) => Math.max(minX, Math.min(maxX, value));
  const clampY = (value: number) => Math.max(minY, Math.min(maxY, value));

  const branches: Branch[] = [];
  const rootX = S * 0.06;
  const rootY = S * 0.5;
  for (let index = 0; index < options.primaries; index += 1) {
    const angle = (index / Math.max(1, options.primaries - 1) - 0.5) * options.spread + (random() - 0.5) * 0.26;
    const length = S * (options.primaryLength[0] + random() * (options.primaryLength[1] - options.primaryLength[0]));
    const x0 = rootX + random() * S * 0.07;
    const y0 = rootY + (random() - 0.5) * S * 0.1;
    const primary: Branch = {
      x0,
      y0,
      x1: clampX(x0 + Math.cos(angle) * length + S * 0.12),
      y1: clampY(y0 + Math.sin(angle) * length),
      bow: (random() - 0.5) * S * 0.07,
      depth: 0,
    };
    branches.push(primary);

    const secondaries = random() < options.secondaryChance ? 2 + Math.floor(random() * 3) : 1;
    for (let sub = 0; sub < secondaries; sub += 1) {
      // הענפון יוצא מאמצע הענף ולא מבסיסו — זו ההסתעפות שמפרקת את המניפה
      const t = 0.3 + random() * 0.55;
      const bx = primary.x0 + (primary.x1 - primary.x0) * t;
      const by = primary.y0 + (primary.y1 - primary.y0) * t;
      const side = random() < 0.5 ? -1 : 1;
      const subAngle = angle + side * (0.4 + random() * 0.7);
      const subLength = length * (0.28 + random() * 0.34);
      branches.push({
        x0: bx,
        y0: by,
        x1: clampX(bx + Math.cos(subAngle) * subLength),
        y1: clampY(by + Math.sin(subAngle) * subLength),
        bow: (random() - 0.5) * S * 0.04,
        depth: 1,
      });
    }
  }
  return branches;
}

function strokeBranches(context: CanvasRenderingContext2D, branches: Branch[], colour: string) {
  context.strokeStyle = colour;
  branches.forEach((branch) => {
    context.lineWidth = S * (branch.depth === 0 ? 0.0075 : 0.0042);
    context.beginPath();
    context.moveTo(branch.x0, branch.y0);
    context.quadraticCurveTo((branch.x0 + branch.x1) / 2, (branch.y0 + branch.y1) / 2 + branch.bow, branch.x1, branch.y1);
    context.stroke();
  });
}

/** נקודה על ענף בפרמטר t, כולל הקשת */
function branchPoint(branch: Branch, t: number) {
  const mx = (branch.x0 + branch.x1) / 2;
  const my = (branch.y0 + branch.y1) / 2 + branch.bow;
  const inv = 1 - t;
  return {
    x: inv * inv * branch.x0 + 2 * inv * t * mx + t * t * branch.x1,
    y: inv * inv * branch.y0 + 2 * inv * t * my + t * t * branch.y1,
    angle: Math.atan2(branch.y1 - branch.y0, branch.x1 - branch.x0),
  };
}

/**
 * ענף אורן ירושלים.
 *
 * שלושה דברים מבדילים אותו מ«קווים ירוקים»: המחטים יוצאות ב**זוגות** מנקודה אחת
 * (fascicle) ולא בודדות; אורכן משתנה לאורך הענף וגדל אל הקצה, שם יושב הצימוח
 * החדש והבהיר יותר; וחלקן מתות — מחט חומה בין הירוקות היא הפרט שהופך מסה ירוקה
 * אחידה לעץ שגדל בשמש.
 */
function drawPineSpray(context: CanvasRenderingContext2D, random: () => number) {
  // כל אריח באטלס מגריל את האופי שלו — ענף צפוף, דליל, מוארך או מפוצל
  const density = 1.35 + random() * 0.8;
  const needleLength = 0.03 + random() * 0.022;
  const hueBase = 72 + random() * 18;
  const saturationBase = 20 + random() * 16;
  const branches = buildBranchSkeleton(random, {
    primaries: 7 + Math.floor(random() * 4),
    primaryLength: [0.34, 0.58],
    spread: 1.3 + random() * 0.8,
    secondaryChance: 0.75,
  });

  strokeBranches(context, branches, '#584428');

  /*
   * שלוש שכבות עומק. השכבה האחורית כהה ורחבה, הקדמית בהירה וצרה — וההפרש ביניהן
   * הוא מה שנותן לאשכול נפח בלי מפת נורמלים ובלי ולו משולש אחד.
   */
  const layers = [
    { count: Math.round(1500 * density), lightness: -10, width: 2.7, spread: 0.065, lengthScale: 1.05 },
    { count: Math.round(1150 * density), lightness: 0, width: 2.1, spread: 0.045, lengthScale: 1.0 },
    { count: Math.round(640 * density), lightness: 9, width: 1.6, spread: 0.028, lengthScale: 0.92 },
  ];

  layers.forEach((layer) => {
    for (let index = 0; index < layer.count; index += 1) {
      const branch = branches[Math.floor(random() * branches.length)];
      const t = 0.08 + random() * 0.92;
      const point = branchPoint(branch, t);
      const originX = point.x + (random() - 0.5) * S * layer.spread;
      const originY = point.y + (random() - 0.5) * S * layer.spread;
      // צימוח חדש בקצה הענף: ארוך יותר, בהיר יותר וצהבהב יותר
      const fresh = t > 0.72 ? (t - 0.72) / 0.28 : 0;
      const length = S * needleLength * layer.lengthScale * (0.7 + random() * 0.6) * (1 + fresh * 0.35);
      const dead = random() < 0.055;
      const hue = dead ? 32 + random() * 16 : hueBase + fresh * 10 + random() * 16;
      const saturation = dead ? 26 + random() * 16 : saturationBase + random() * 14;
      const lightness = dead
        ? 30 + random() * 14
        : Math.max(10, Math.min(56, 24 + random() * 13 + layer.lightness + fresh * 9));
      context.strokeStyle = `hsl(${hue}, ${saturation}%, ${lightness}%)`;
      context.lineWidth = layer.width * (0.72 + random() * 0.55);

      /*
       * זוג מחטים מנקודה אחת. באורן ירושלים המחטים יוצאות בצרורות של שתיים,
       * ופתיחת ה־V ביניהן היא הפרט הקטן שההבדל בינו לבין קו בודד ניכר מקרוב.
       */
      const along = point.angle + (random() < 0.5 ? -1 : 1) * (0.42 + random() * 0.8);
      const fan = 0.1 + random() * 0.16;
      for (let needle = -1; needle <= 1; needle += 2) {
        const angle = along + needle * fan;
        context.beginPath();
        context.moveTo(originX, originY);
        // המחט מקושתת מעט כלפי מטה — מחט ישרה נקראת כקו שרטוט
        context.quadraticCurveTo(
          originX + Math.cos(angle) * length * 0.55,
          originY + Math.sin(angle) * length * 0.55 + length * 0.1,
          originX + Math.cos(angle) * length,
          originY + Math.sin(angle) * length + length * 0.16,
        );
        context.stroke();
      }
    }
  });

  // איצטרובל — לא בכל אריח, אחרת הוא עצמו הופך לדפוס שחוזר על כל הצמרת
  if (random() < 0.45) {
    const host = branches[Math.floor(random() * branches.length)];
    const point = branchPoint(host, 0.45 + random() * 0.3);
    drawPineCone(context, point.x, point.y, S * (0.02 + random() * 0.012), random);
  }
}

function drawPineCone(context: CanvasRenderingContext2D, x: number, y: number, radius: number, random: () => number) {
  context.fillStyle = '#5d4728';
  context.beginPath();
  context.ellipse(x, y, radius * 0.62, radius, 0.35, 0, Math.PI * 2);
  context.fill();
  for (let scale = 0; scale < 12; scale += 1) {
    const row = Math.floor(scale / 3);
    const column = scale % 3;
    context.fillStyle = `hsl(${34 + random() * 10}, ${28 + random() * 12}%, ${28 + row * 4 + random() * 8}%)`;
    context.beginPath();
    context.ellipse(
      x + (column - 1) * radius * 0.34,
      y + (row - 1.5) * radius * 0.42,
      radius * 0.22,
      radius * 0.17,
      0.3,
      0,
      Math.PI * 2,
    );
    context.fill();
  }
}

/**
 * עלה אלון מצוי — צורה מוארכת עם קצה מחודד, ולא אליפסה.
 *
 * ‏`edgeOn` מצייר את אותו עלה כשהוא נצפה כמעט מהצד: רצועה דקה במקום משטח. זהו
 * הפרט שהכי חסר בעלווה מצוירת — בעץ אמיתי חלק ניכר מהעלים פונים אל העין בזווית
 * חדה, ובלעדיהם כל העלים נראים שטוחים ומקבילים למסך.
 */
function drawOakLeaf(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  length: number,
  angle: number,
  hue: number,
  saturation: number,
  lightness: number,
  edgeOn: boolean,
) {
  const width = length * (edgeOn ? 0.11 : 0.34);
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const tipX = x + cos * length;
  const tipY = y + sin * length;
  const nx = -sin * width;
  const ny = cos * width;

  context.fillStyle = `hsl(${hue}, ${saturation}%, ${lightness}%)`;
  context.beginPath();
  context.moveTo(x, y);
  context.quadraticCurveTo(x + cos * length * 0.42 + nx, y + sin * length * 0.42 + ny, tipX, tipY);
  context.quadraticCurveTo(x + cos * length * 0.42 - nx, y + sin * length * 0.42 - ny, x, y);
  context.closePath();
  context.fill();

  if (edgeOn || length < S * 0.02) return;
  // גיד מרכזי בהיר — מה שהופך צורה לעלה
  context.strokeStyle = `hsla(${hue - 6}, ${saturation}%, ${Math.min(70, lightness + 16)}%, 0.5)`;
  context.lineWidth = Math.max(0.8, length * 0.045);
  context.beginPath();
  context.moveTo(x, y);
  context.lineTo(tipX, tipY);
  context.stroke();
}

/**
 * אשכול אלון מצוי.
 *
 * העלה כאן הוא כ־1.5% מרוחב הכרטיס — כ־6 ס״מ בעולם. הצורה של האשכול נובעת
 * מהצפיפות ומקצוות משוננים, ולא מגודל העלה הבודד.
 */
function drawBroadleafSpray(context: CanvasRenderingContext2D, random: () => number) {
  const density = 1.9 + random() * 0.8;
  const leafLength = 0.023 + random() * 0.014;
  const hueBase = 78 + random() * 16;
  const saturationBase = 22 + random() * 16;
  const branches = buildBranchSkeleton(random, {
    primaries: 7 + Math.floor(random() * 4),
    primaryLength: [0.3, 0.52],
    spread: 1.25 + random() * 0.85,
    secondaryChance: 0.85,
  });

  strokeBranches(context, branches, '#54432c');

  const layers = [
    { count: Math.round(1150 * density), lightness: -9, spread: 0.082, scale: 1.06 },
    { count: Math.round(880 * density), lightness: 0, spread: 0.058, scale: 1.0 },
    { count: Math.round(460 * density), lightness: 11, spread: 0.034, scale: 0.9 },
  ];

  layers.forEach((layer) => {
    for (let index = 0; index < layer.count; index += 1) {
      const branch = branches[Math.floor(random() * branches.length)];
      const t = 0.06 + random() * 0.94;
      const point = branchPoint(branch, t);
      const x = point.x + (random() - 0.5) * S * layer.spread;
      const y = point.y + (random() - 0.5) * S * layer.spread;
      const length = S * leafLength * layer.scale * (0.7 + random() * 0.65);
      const dry = random() < 0.07;
      // כשליש מהעלים נצפים כמעט מהצד
      const edgeOn = random() < 0.3;
      const hue = dry ? 36 + random() * 14 : hueBase + random() * 18;
      const saturation = dry ? 28 + random() * 14 : saturationBase + random() * 14;
      const lightness = Math.max(8, (dry ? 33 : 17) + random() * 13 + layer.lightness);
      // עותק כהה מוסט — צל העלה על השכבה שמתחתיו
      if (!edgeOn && layer.lightness >= 0) {
        drawOakLeaf(context, x + length * 0.08, y + length * 0.1, length, random() * Math.PI * 2,
          hue, saturation, Math.max(7, lightness - 13), false);
      }
      drawOakLeaf(context, x, y, length, random() * Math.PI * 2, hue, saturation, lightness, edgeOn);
    }
  });

  // בלוטים בחלק מהאריחים
  if (random() < 0.35) {
    const host = branches[Math.floor(random() * branches.length)];
    const point = branchPoint(host, 0.55 + random() * 0.3);
    for (let acorn = 0; acorn < 2; acorn += 1) {
      const ax = point.x + (random() - 0.5) * S * 0.04;
      const ay = point.y + (random() - 0.5) * S * 0.04;
      const radius = S * (0.008 + random() * 0.004);
      context.fillStyle = '#8a6a34';
      context.beginPath();
      context.ellipse(ax, ay, radius * 0.72, radius, 0, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = '#5b4726';
      context.beginPath();
      context.ellipse(ax, ay - radius * 0.62, radius * 0.78, radius * 0.42, 0, 0, Math.PI * 2);
      context.fill();
    }
  }
}

/** אלומת עשב יבש: להבים מבסיס הכרטיס כלפי מעלה, מקושתים לכיוונים שונים */
function drawGrassTuft(context: CanvasRenderingContext2D, random: () => number) {
  const baseY = S * 0.995;
  const dryBias = 0.4 + random() * 0.45;
  const heightBias = 0.82 + random() * 0.36;
  /*
   * שלוש שכבות בגבהים יורדים. אלומה שכולה להבים ארוכים משאירה בין הלהבים חורים
   * שדרכם רואים את הקרקע, ובכרטיס יחיד בגובה חצי מטר החורים האלה הם רוב השטח —
   * מה שנקרא בעולם כרצועות בודדות ולא כאלומה. השכבה הנמוכה סוגרת את הבסיס.
   */
  const layers = [
    { count: 34, minHeight: 0.6, spanHeight: 0.38, width: 0.0075, spread: 0.86 },
    { count: 52, minHeight: 0.34, spanHeight: 0.34, width: 0.0062, spread: 0.9 },
    { count: 64, minHeight: 0.13, spanHeight: 0.24, width: 0.005, spread: 0.94 },
  ];

  layers.forEach((layer) => {
    for (let index = 0; index < layer.count; index += 1) {
      const originX = S * ((1 - layer.spread) / 2 + random() * layer.spread);
      const height = S * (layer.minHeight + random() * layer.spanHeight) * heightBias;
      const bend = (random() - 0.5) * S * 0.42 * (height / S + 0.3);
      const tipX = originX + bend;
      const tipY = baseY - height;
      // עשב ים־תיכוני בסוף האביב: רוב הלהבים קש, מיעוטם עדיין ירוקים
      const dry = random() < dryBias;
      const hue = dry ? 44 + random() * 16 : 70 + random() * 26;
      const saturation = dry ? 26 + random() * 22 : 22 + random() * 20;
      // להב נמוך יושב בצל האלומה שמעליו
      const shade = (1 - height / S) * 12;
      const lightness = (dry ? 38 + random() * 22 : 25 + random() * 17) - shade;
      const width = S * layer.width * (0.7 + random() * 0.7);
      // להב = משולש מקושת, רחב בבסיס ומחודד בקצה
      context.fillStyle = `hsl(${hue}, ${saturation}%, ${Math.max(8, lightness)}%)`;
      context.beginPath();
      context.moveTo(originX - width, baseY);
      context.quadraticCurveTo(originX + bend * 0.25, baseY - height * 0.55, tipX, tipY);
      context.quadraticCurveTo(originX + bend * 0.25 + width * 0.9, baseY - height * 0.55, originX + width, baseY);
      context.closePath();
      context.fill();
      // שיבולת בקצה חלק מהלהבים היבשים הגבוהים
      if (dry && height > S * 0.6 && random() < 0.4) {
        context.strokeStyle = `hsl(${hue - 4}, ${saturation + 12}%, ${Math.max(10, lightness + 14)}%)`;
        context.lineWidth = width * 1.8;
        context.beginPath();
        context.moveTo(tipX, tipY + height * 0.14);
        context.lineTo(tipX + bend * 0.05, tipY);
        context.stroke();
      }
    }
  });
}

/** שיח נמוך וצפוף: מסת עלים קטנים בצללית כיפתית, עם ענפים אפורים שנראים מבעדה */
function drawShrubMass(context: CanvasRenderingContext2D, random: () => number) {
  const baseY = S * 0.99;
  const centreX = S * 0.5;
  const widthBias = 0.86 + random() * 0.3;
  const hueBias = 56 + random() * 16;
  // שלד: ענפים מהבסיס אל היקף הכיפה
  context.strokeStyle = '#6d6350';
  for (let index = 0; index < 14; index += 1) {
    const angle = -Math.PI / 2 + (random() - 0.5) * 2.1;
    const length = S * (0.3 + random() * 0.42);
    context.lineWidth = S * (0.004 + random() * 0.006);
    context.beginPath();
    context.moveTo(centreX + (random() - 0.5) * S * 0.1, baseY);
    context.lineTo(centreX + Math.cos(angle) * length, baseY + Math.sin(angle) * length);
    context.stroke();
  }

  /*
   * מסת העלים נדגמת בתוך **חצי אליפסה** שבסיסה על הקרקע: זו הצללית של שיח
   * ים־תיכוני נמוך. דגימה בריבוע הייתה נותנת גוש מלבני, ודגימה במעגל מלא הייתה
   * משאירה עלים מרחפים מתחת לקו הקרקע.
   */
  const domeRadiusX = S * 0.47 * widthBias;
  const domeRadiusY = S * 0.86;
  /*
   * העלים נדגמים סביב **אשכולות** ולא בפיזור אחיד. פיזור אחיד נותן מרקם של
   * נקודות שוות מרווח — «פוינטיליזם» שנקרא מיד כדפוס מלאכותי; שיח אמיתי בנוי
   * מצרורות שיוצאים מקצות ענפים, וזה גם מה שנותן לצללית את השוליים המשוננים.
   */
  const clusters = 46;
  for (let cluster = 0; cluster < clusters; cluster += 1) {
    const angle = random() * Math.PI;
    const radius = 0.35 + Math.sqrt(random()) * 0.6;
    const clusterX = centreX + Math.cos(angle) * radius * domeRadiusX;
    const clusterY = baseY - Math.sin(angle) * radius * domeRadiusY;
    const clusterSpread = S * (0.05 + random() * 0.06);
    const clusterHue = hueBias + random() * 30;
    for (let leaf = 0; leaf < 46; leaf += 1) {
      const leafAngle = random() * Math.PI * 2;
      const leafRadius = Math.sqrt(random()) * clusterSpread;
      const x = clusterX + Math.cos(leafAngle) * leafRadius;
      const y = clusterY + Math.sin(leafAngle) * leafRadius * 0.85;
      if (y > baseY) continue;
      // עלה נמוך יושב בצל של הכיפה שמעליו
      const depth = 1 - (baseY - y) / domeRadiusY;
      const size = S * (0.007 + random() * 0.013);
      const lightness = 36 + random() * 20 - depth * 22;
      context.fillStyle = `hsl(${clusterHue + random() * 10 - 5}, ${12 + random() * 22}%, ${Math.max(8, lightness)}%)`;
      context.beginPath();
      context.ellipse(x, y, size, size * (0.6 + random() * 0.5), random() * Math.PI, 0, Math.PI * 2);
      context.fill();
    }
  }
}

/**
 * צמרת שלמה על כרטיס אחד — הייצוג הרחוק.
 *
 * מעבר ל־180 מ׳ עץ תופס פחות מ־40 פיקסלים, וכל מה שנשאר ממנו הוא **הצללית**.
 * בדיוק שם הצללית היא גם מה שנושא את המידע הניווטי: «חורש אורנים» מול «חורש
 * אלונים» היא הבחנה שנעשית מהרכס שממול. כרטיס ענף בודד שנמתח על גובה של עץ שלם
 * נתן במרחק צלב כהה, ואיתו נעלמה ההבחנה.
 *
 * ארבעה וריאנטים לכל מין: גבוה וצר, נמוך ורחב, נטוי ומפוצל. ביער רחוק הצללית היא
 * הכול, ושורה של עצים זהים לחלוטין על קו רכס נקראת כגדר ולא כחורש.
 */
function drawCrownImpostor(context: CanvasRenderingContext2D, random: () => number, species: 'pine' | 'oak') {
  const centreX = S * (0.5 + (random() - 0.5) * 0.03);
  const widthBias = 0.82 + random() * 0.42;
  const heightBias = 0.85 + random() * 0.35;
  /*
   * הכרטיס מכסה את **העץ כולו**, גזע וצמרת. הגזע הגיאומטרי נכבה באותו מרחק שבו
   * הכרטיס נדלק: בטווח הזה הוא ממילא רוחב של פיקסל, וגליל בן 42 משולשים לכל עץ
   * בגזרה הוא מחיר שלא קונה דבר. חשוב מכך — גזע שנשאר דלוק היה נצבע בנפרד
   * מהצמרת, והמעבר בין רמות הפירוט היה נראה כקפיצת צבע.
   */
  const profile = species === 'pine'
    ? { centreY: S * 0.30, radiusX: S * 0.40, radiusY: S * 0.20, clusters: 32, hue: 96, spread: 0.13, trunkTop: 0.62, trunkWidth: 0.019 }
    : { centreY: S * 0.46, radiusX: S * 0.42, radiusY: S * 0.32, clusters: 46, hue: 74, spread: 0.13, trunkTop: 0.78, trunkWidth: 0.03 };
  profile.radiusX *= widthBias;
  profile.radiusY *= heightBias;
  profile.centreY = S - (S - profile.centreY) * heightBias;

  // הגזע: מתרחב כלפי מטה, בגוון שנשאר קריא גם כשהוא תופס שני פיקסלים
  const trunkTopY = S * profile.trunkTop;
  const lean = (random() - 0.5) * S * 0.05;
  context.fillStyle = species === 'pine' ? '#7b6244' : '#6b5a45';
  context.beginPath();
  context.moveTo(centreX - S * profile.trunkWidth * 1.7, S);
  context.lineTo(centreX + lean - S * profile.trunkWidth * 0.55, trunkTopY);
  context.lineTo(centreX + lean + S * profile.trunkWidth * 0.55, trunkTopY);
  context.lineTo(centreX + S * profile.trunkWidth * 1.7, S);
  context.closePath();
  context.fill();

  // ענפי שלד שנראים בין האשכולות — בלעדיהם הצמרת היא כתם ולא עץ
  context.strokeStyle = species === 'pine' ? '#57432c' : '#4d3f2c';
  for (let index = 0; index < 9; index += 1) {
    const angle = -Math.PI / 2 + (random() - 0.5) * 2.6;
    const length = S * (0.2 + random() * 0.3);
    context.lineWidth = S * (0.006 + random() * 0.008);
    context.beginPath();
    context.moveTo(centreX + lean, trunkTopY + S * 0.04);
    context.quadraticCurveTo(
      centreX + lean + Math.cos(angle) * length * 0.4,
      trunkTopY - length * 0.5,
      centreX + lean + Math.cos(angle) * length,
      profile.centreY + Math.sin(angle) * length * 0.5,
    );
    context.stroke();
  }

  for (let cluster = 0; cluster < profile.clusters; cluster += 1) {
    const angle = random() * Math.PI * 2;
    const radius = 0.25 + Math.sqrt(random()) * 0.75;
    const clusterX = centreX + lean + Math.cos(angle) * radius * profile.radiusX;
    const clusterY = profile.centreY - Math.sin(angle) * radius * profile.radiusY;
    const clusterSize = S * profile.spread * (0.55 + random() * 0.7);
    // אשכול תחתון מוצל, עליון מואר — כך הצמרת נקראת ככדור גם על כרטיס שטוח
    const shade = (clusterY / S) * 26;
    for (let blob = 0; blob < 40; blob += 1) {
      const blobAngle = random() * Math.PI * 2;
      const blobRadius = Math.sqrt(random()) * clusterSize;
      const size = S * (0.012 + random() * 0.02);
      context.fillStyle = `hsl(${profile.hue + random() * 22 - 11}, ${20 + random() * 22}%, ${Math.max(9, 33 + random() * 15 - shade)}%)`;
      context.beginPath();
      context.ellipse(
        clusterX + Math.cos(blobAngle) * blobRadius,
        clusterY + Math.sin(blobAngle) * blobRadius * 0.8,
        size,
        size * (0.55 + random() * 0.5),
        random() * Math.PI,
        0,
        Math.PI * 2,
      );
      context.fill();
    }
  }
}

/** אלומת פרחי בר — הפרט הקטן שהופך מדרון עשב ל«מדרון עם משהו עליו» */
function drawFlowerTuft(context: CanvasRenderingContext2D, random: () => number) {
  const baseY = S * 0.995;
  for (let index = 0; index < 26; index += 1) {
    const originX = S * (0.16 + random() * 0.68);
    const height = S * (0.34 + random() * 0.42);
    const bend = (random() - 0.5) * S * 0.24;
    const tipX = originX + bend;
    const tipY = baseY - height;
    context.strokeStyle = `hsl(${78 + random() * 22}, ${26 + random() * 18}%, ${24 + random() * 14}%)`;
    context.lineWidth = S * 0.006;
    context.beginPath();
    context.moveTo(originX, baseY);
    context.quadraticCurveTo(originX + bend * 0.3, baseY - height * 0.6, tipX, tipY);
    context.stroke();
    // הפרח עצמו: חמישה עלי כותרת סביב לב כהה
    const petalHue = random() < 0.5 ? 44 + random() * 14 : 300 + random() * 40;
    const petals = 5;
    const radius = S * (0.016 + random() * 0.014);
    context.fillStyle = `hsl(${petalHue}, ${52 + random() * 26}%, ${58 + random() * 18}%)`;
    for (let petal = 0; petal < petals; petal += 1) {
      const angle = (petal / petals) * Math.PI * 2 + random() * 0.3;
      context.beginPath();
      context.ellipse(tipX + Math.cos(angle) * radius * 0.7, tipY + Math.sin(angle) * radius * 0.7, radius * 0.62, radius * 0.42, angle, 0, Math.PI * 2);
      context.fill();
    }
    context.fillStyle = `hsl(${44 + random() * 12}, 62%, ${34 + random() * 14}%)`;
    context.beginPath();
    context.arc(tipX, tipY, radius * 0.34, 0, Math.PI * 2);
    context.fill();
  }
}

/* -------------------------------------------------- הרחבת הצבע לשוליים */

/**
 * הרחבת ערוצי הצבע אל תוך השטח השקוף.
 *
 * ב־mip נמוך הדגימה מערבבת פיקסלים שקופים עם אטומים. הצבע של פיקסל שקוף בקנבס
 * הוא שחור, ולכן בלי ההרחבה כל עלה מקבל מסגרת כהה שמתעבה ככל שמתרחקים — היער
 * הרחוק היה נקרא כמסה שחורה. ההרחבה מעתיקה את הצבע השכן ומשאירה את האלפא כפי
 * שהוא, כך שהצללית אינה משתנה כלל.
 *
 * המימוש הוא **חזית מתקדמת** ולא סריקה חוזרת של כל התמונה. באטלס של 1536² סריקה
 * מלאה בשש חזרות היא 127 מיליון בדיקות ויותר משנייה של main thread; חזית נוגעת
 * רק בפיקסלים שנמצאים בפועל בטווח ההרחבה — אחוזים בודדים מהאטלס.
 */
function dilateAlpha(context: CanvasRenderingContext2D, width: number, height: number) {
  const image = context.getImageData(0, 0, width, height);
  const { data } = image;
  const pixels = width * height;
  const opaque = new Uint8Array(pixels);
  for (let index = 0; index < pixels; index += 1) opaque[index] = data[index * 4 + 3] > 0 ? 1 : 0;

  let frontier: number[] = [];
  const seen = new Uint8Array(pixels);
  for (let index = 0; index < pixels; index += 1) {
    if (opaque[index]) continue;
    const x = index % width;
    const y = (index / width) | 0;
    if (
      (x > 0 && opaque[index - 1]) || (x < width - 1 && opaque[index + 1])
      || (y > 0 && opaque[index - width]) || (y < height - 1 && opaque[index + width])
    ) {
      frontier.push(index);
      seen[index] = 1;
    }
  }

  for (let ring = 0; ring < DILATE_RINGS && frontier.length; ring += 1) {
    const next: number[] = [];
    // הצבע נקרא מהמצב שלפני הטבעת ונכתב אחריה, אחרת ההרחבה זולגת רוחב טבעת אחת
    // בכיוון הסריקה בלבד.
    const filled = new Uint8Array(pixels);
    frontier.forEach((index) => {
      const x = index % width;
      const y = (index / width) | 0;
      let r = 0;
      let g = 0;
      let b = 0;
      let count = 0;
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const neighbour = ny * width + nx;
          if (!opaque[neighbour]) continue;
          r += data[neighbour * 4];
          g += data[neighbour * 4 + 1];
          b += data[neighbour * 4 + 2];
          count += 1;
        }
      }
      if (!count) return;
      data[index * 4] = r / count;
      data[index * 4 + 1] = g / count;
      data[index * 4 + 2] = b / count;
      filled[index] = 1;
    });
    for (let index = 0; index < pixels; index += 1) {
      if (!filled[index]) continue;
      opaque[index] = 1;
      const x = index % width;
      const y = (index / width) | 0;
      const neighbours = [
        x > 0 ? index - 1 : -1,
        x < width - 1 ? index + 1 : -1,
        y > 0 ? index - width : -1,
        y < height - 1 ? index + width : -1,
      ];
      neighbours.forEach((neighbour) => {
        if (neighbour < 0 || seen[neighbour] || opaque[neighbour]) return;
        seen[neighbour] = 1;
        next.push(neighbour);
      });
    }
    frontier = next;
  }

  context.putImageData(image, 0, 0);
}

/** מחולל אקראי דטרמיניסטי (mulberry32) — אותו אטלס בכל הרצה */
function mulberry32(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
