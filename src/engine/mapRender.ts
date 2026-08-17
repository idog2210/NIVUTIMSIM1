import type { WorldPoint } from '../types';
import { landmarks, ridgeTrail, sampleTrail, branchTrail } from '../content/terrainFeatures';
import type { MapSymbol } from '../content/terrainFeatures';
import { ITM_ORIGIN, WORLD_HALF_SIZE, WORLD_SIZE_METERS, worldToItm } from './coordinates';
import type { ContourLine } from './contours';
import { CONTOUR_INTERVAL_METERS, buildContours, highestPoint } from './contours';
import { channelPolylines, currentTerrainProfile, terrainColor, terrainHeight, terrainReliefCarved, terrainVersion } from './terrain';
import { treeDensityAt } from './vegetation';

/**
 * מנוע ציור המפה — **מקור אמת יחיד** לשתי המפות שבמוצר.
 *
 * קודם לכן מפת התחקיר הייתה ייצוג שלישי ושונה של אותו שטח: נוסחת גוון אחרת, בלי
 * מרכיב שיפוע, בלי קווי גובה, בלי שביל, בלי עוגנים, בקנבס בגודל אחר ועם היסט
 * שיטתי של כחצי תא (~2.9 מ׳) בגלל דגימה בפינת התא במקום במרכזה. חניך שתכנן על
 * מפה אחת וקיבל סיכום על מפה אחרת אינו יכול לקשור בין השתיים — בדיוק ברגע
 * הלמידה החשוב ביותר.
 */

export type MapLayer = 'topographic' | 'aerial';

/** מצב התצוגה: גודל הקנבס, רמת הזום, ומרכז החלון בקואורדינטות עולם */
export type MapView = {
  size: number;
  zoom: number;
  centre: WorldPoint;
};

export const DEFAULT_VIEW_CENTRE: WorldPoint = { x: 0, z: 0 };

/** רמות הזום הנתמכות */
export const ZOOM_LEVELS = [1, 2, 4] as const;
export type ZoomLevel = (typeof ZOOM_LEVELS)[number];

export function metersPerPixel(view: MapView) {
  return WORLD_SIZE_METERS / (view.size * view.zoom);
}

export function worldToView(point: WorldPoint, view: MapView) {
  const mpp = metersPerPixel(view);
  return {
    x: view.size / 2 + (point.x - view.centre.x) / mpp,
    y: view.size / 2 + (point.z - view.centre.z) / mpp,
  };
}

export function viewToWorld(x: number, y: number, view: MapView): WorldPoint {
  const mpp = metersPerPixel(view);
  return {
    x: view.centre.x + (x - view.size / 2) * mpp,
    z: view.centre.z + (y - view.size / 2) * mpp,
  };
}

/** גבולות ההזזה: מרכז החלון אינו יוצא מחוץ לגזרה */
export function clampCentre(centre: WorldPoint, view: MapView): WorldPoint {
  const halfWindow = (view.size / 2) * metersPerPixel(view);
  const limit = Math.max(0, WORLD_HALF_SIZE - halfWindow);
  return {
    x: Math.max(-limit, Math.min(limit, centre.x)),
    z: Math.max(-limit, Math.min(limit, centre.z)),
  };
}

/**
 * ⚠️ צבעי קווי הגובה, עובי הקווים וסמלי החורש לא אומתו מול גיליון מפה תקני
 * (docs/COURSE_CONTENT_MATRIX.md).
 */
const MINOR_CONTOUR_COLOR = 'rgba(120,84,48,.62)';
const INDEX_CONTOUR_COLOR = '#6b4a24';
const CONTOUR_LABEL_SPACING_PX = 200;

/** מרווח רשת המדידה, במטרים */
export const GRID_INTERVAL_METERS = 100;

/**
 * סף הצגת כתם החורש על הגיליון.
 *
 * המפה מציירת חורש בדיוק לפי `treeDensityAt` — **אותה פונקציה** שממנה המנוע
 * מציב את העצים בשטח. קודם לכן המפה שיערה את הסף מתוך נוסחת ההצבה (`0.385`
 * כתוחלת של איבר אקראי), ולכן כתם היער שעל הגיליון וכתם היער שבשטח היו שני
 * דברים שונים — בדיוק הפער שהמשימה «התאמת מפה לשטח» אמורה ללמד לסגור.
 */
export const MAP_FOREST_THRESHOLD = 0.08;

/** עוצמת החורש בתא, 0 מחוץ לרצועה ו־1 בליבתה */
export function forestStrength(x: number, z: number, _slope?: number, _height?: number) {
  const density = treeDensityAt(x, z);
  if (density < MAP_FOREST_THRESHOLD) return 0;
  return Math.min(1, (density - MAP_FOREST_THRESHOLD) / 0.45);
}

/** עובי קו במרחב המסך, מומר לקנה המידה של הגיליון */
function makePx(sheetScale: number) {
  return (screenPixels: number) => screenPixels / sheetScale;
}

/* ------------------------------------------------------------ שכבת הבסיס */

const baseCache = new Map<string, HTMLCanvasElement>();
const RASTER_CELL_PX = 4;

function cacheKey(view: MapView, layer: MapLayer) {
  // גרסת הגזרה חלק מהמפתח: אחרת seed חדש היה מצייר את המפה של העולם הקודם.
  return `${terrainVersion()}|${layer}|${view.size}|${view.zoom}|${Math.round(view.centre.x)}|${Math.round(view.centre.z)}`;
}

/**
 * רסטר שכבת הבסיס מעל **חלון העולם הנראה בלבד**.
 *
 * זה מה שהופך את הזום להוספת מידע ולא למתיחת פיקסלים: בזום ×4 כל תא של 4px מכסה
 * 0.36 מ׳ במקום 1.43 מ׳, ולכן צורות תבליט קטנות — אכף, גב, גבשושית — נכנסות
 * לדגימה במקום להיעלם בין שני פיקסלים.
 */
export function renderMapBase(view: MapView, layer: MapLayer): HTMLCanvasElement {
  const key = cacheKey(view, layer);
  const cached = baseCache.get(key);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = view.size;
  canvas.height = view.size;
  const context = canvas.getContext('2d');
  if (!context) return canvas;
  const sheetColor = layer === 'topographic' ? '#c8c0a0' : '#5f6b4c';
  const outside = layer === 'topographic' ? '#b6ae94' : '#4d5742';

  for (let y = 0; y < view.size; y += RASTER_CELL_PX) {
    for (let x = 0; x < view.size; x += RASTER_CELL_PX) {
      // דגימה במרכז התא. דגימה בפינה יצרה היסט שיטתי של חצי תא בין שתי המפות.
      const world = viewToWorld(x + RASTER_CELL_PX / 2, y + RASTER_CELL_PX / 2, view);
      if (Math.abs(world.x) > WORLD_HALF_SIZE || Math.abs(world.z) > WORLD_HALF_SIZE) {
        context.fillStyle = outside;
        context.fillRect(x, y, RASTER_CELL_PX, RASTER_CELL_PX);
        continue;
      }
      const height = terrainHeight(world.x, world.z);
      // שיפוע ואספקט מגרדיאנט אחד: `terrainSlopeDegrees` ו־`northness` דגמו כל
      // אחת את אותן ארבע נקודות, ו־`northness` נקראה כאן פעמיים.
      const { slopeDegrees: slope, northness: facing } = terrainReliefCarved(world.x, world.z);
      const forest = forestStrength(world.x, world.z);
      if (layer === 'topographic') {
        // הסקאלה נפרשת על טווח הגובה של הפרופיל הפעיל ולא על טווח קבוע.
        const [heightMin, heightMax] = currentTerrainProfile().heightRange;
        const tone = Math.max(0, Math.min(1, (height - heightMin) / (heightMax - heightMin)));
        const r = Math.round(201 - tone * 55 - Math.min(25, slope * 0.35));
        const g = Math.round(190 - tone * 47 - Math.min(18, slope * 0.2));
        const b = Math.round(151 - tone * 32);
        context.fillStyle = `rgb(${r},${g},${b})`;
        context.fillRect(x, y, RASTER_CELL_PX, RASTER_CELL_PX);
        if (forest > 0) {
          context.fillStyle = `rgba(96,124,72,${(0.12 + forest * 0.3).toFixed(3)})`;
          context.fillRect(x, y, RASTER_CELL_PX, RASTER_CELL_PX);
        }
      } else {
        /*
         * שכבת תצלום האוויר נגזרת מנתוני העולם בלבד: אותה פונקציית צבע שצובעת את
         * השטח, אותה מסכת יער שממנה מוצבים העצים, והצללת גבעות (hillshade) לפי
         * כיוון השמש. קודם לכן היא הייתה מפת הגובה בגוון ירקרק ועוד דפוס סינוס
         * שחושב על קואורדינטות הקנבס ולא נגזר משום נתון בעולם.
         */
        const colour = terrainColor(world.x, world.z, height, slope, facing);
        // hillshade: מדרון הפונה אל השמש (צפון־מערב) בהיר, הפונה ממנה כהה.
        const shade = 0.78 + Math.min(0.3, slope / 90) * facing + 0.14;
        const green = 0.55 + forest * 0.35;
        context.fillStyle = forest > 0
          ? `rgb(${Math.round(colour.r * 255 * shade * (1 - green * 0.42))},${Math.round(colour.g * 255 * shade * (1 - green * 0.16))},${Math.round(colour.b * 255 * shade * (1 - green * 0.5))})`
          : `rgb(${Math.round(colour.r * 255 * shade)},${Math.round(colour.g * 255 * shade)},${Math.round(colour.b * 255 * shade)})`;
        context.fillRect(x, y, RASTER_CELL_PX, RASTER_CELL_PX);
      }
    }
  }

  if (layer === 'topographic') {
    drawContours(context, view, sheetColor);
    drawReliefLabels(context, view);
    drawSpotHeight(context, view);
  }
  drawGrid(context, view);
  drawDrainageLine(context, view, layer);
  drawTrail(context, view, layer);
  drawLandmarkLayer(context, view);

  // מטמון קטן: מספיק כדי שמעבר הלוך־ושוב בין שכבות ורמות זום לא ישלם מחדש.
  if (baseCache.size > 12) baseCache.clear();
  baseCache.set(key, canvas);
  return canvas;
}

/** רשת מדידה של 100 מ׳ עם מספרי רשת ישראל בשוליים */
export function drawGrid(ctx: CanvasRenderingContext2D, view: MapView) {
  const mpp = metersPerPixel(view);
  const spacing = GRID_INTERVAL_METERS / mpp;
  const topLeft = viewToWorld(0, 0, view);
  const firstX = Math.ceil(topLeft.x / GRID_INTERVAL_METERS) * GRID_INTERVAL_METERS;
  const firstZ = Math.ceil(topLeft.z / GRID_INTERVAL_METERS) * GRID_INTERVAL_METERS;
  ctx.save();
  ctx.font = `bold ${Math.max(9, 11 / (view.size / 700))}px Arial`;
  ctx.textBaseline = 'top';
  for (let worldX = firstX; ; worldX += GRID_INTERVAL_METERS) {
    const x = worldToView({ x: worldX, z: view.centre.z }, view).x;
    if (x > view.size) break;
    const itmEast = worldToItm({ x: worldX, z: 0 }).east;
    const isKilometre = itmEast % 1000 === 0;
    ctx.strokeStyle = isKilometre ? 'rgba(60,80,120,.72)' : 'rgba(60,80,120,.42)';
    ctx.lineWidth = isKilometre ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, view.size);
    ctx.stroke();
    // מספר הרשת: שתי הספרות של קילומטר ואחריהן ספרת מאות המטרים.
    ctx.fillStyle = 'rgba(32,44,70,.85)';
    ctx.textAlign = 'center';
    ctx.fillText(String(Math.floor(itmEast / 100) % 1000).padStart(3, '0'), x, 4);
  }
  for (let worldZ = firstZ; ; worldZ += GRID_INTERVAL_METERS) {
    const y = worldToView({ x: view.centre.x, z: worldZ }, view).y;
    if (y > view.size) break;
    const itmNorth = worldToItm({ x: 0, z: worldZ }).north;
    const isKilometre = itmNorth % 1000 === 0;
    ctx.strokeStyle = isKilometre ? 'rgba(60,80,120,.72)' : 'rgba(60,80,120,.42)';
    ctx.lineWidth = isKilometre ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(view.size, y);
    ctx.stroke();
    ctx.fillStyle = 'rgba(32,44,70,.85)';
    ctx.textAlign = 'start';
    ctx.fillText(String(Math.floor(itmNorth / 100) % 1000).padStart(3, '0'), 4, y + 2);
  }
  ctx.restore();
  void spacing;
  void ITM_ORIGIN;
}

function drawContours(ctx: CanvasRenderingContext2D, view: MapView, sheetColor: string) {
  const lines = buildContours();
  const px = makePx(1);
  lines.forEach((line) => {
    ctx.beginPath();
    line.points.forEach((point, index) => {
      const mapped = worldToView(point, view);
      if (index === 0) ctx.moveTo(mapped.x, mapped.y); else ctx.lineTo(mapped.x, mapped.y);
    });
    if (line.closed) ctx.closePath();
    // עובי קבוע לחלוטין — אינו נגזר מהשיפוע המקומי ולכן אינו נעלם במדרון תלול.
    ctx.strokeStyle = line.isIndex ? INDEX_CONTOUR_COLOR : MINOR_CONTOUR_COLOR;
    ctx.lineWidth = line.isIndex ? px(2.3) : px(1.05);
    ctx.stroke();
    if (line.depression) drawDepressionTicks(ctx, view, line.points);
  });
  lines.filter((line) => line.isIndex).forEach((line) => drawContourLabels(ctx, view, line, sheetColor));
}

/** שני קווי טיק פנימה — סימן השקע המקובל על מפה טופוגרפית */
function drawDepressionTicks(ctx: CanvasRenderingContext2D, view: MapView, points: WorldPoint[]) {
  const centre = points.reduce((acc, point) => ({ x: acc.x + point.x, z: acc.z + point.z }), { x: 0, z: 0 });
  centre.x /= points.length;
  centre.z /= points.length;
  const centreMap = worldToView(centre, view);
  const step = Math.max(1, Math.floor(points.length / 8));
  ctx.strokeStyle = MINOR_CONTOUR_COLOR;
  ctx.lineWidth = 1;
  for (let index = 0; index < points.length; index += step) {
    const from = worldToView(points[index], view);
    const dx = centreMap.x - from.x;
    const dy = centreMap.y - from.y;
    const length = Math.hypot(dx, dy) || 1;
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(from.x + (dx / length) * 5, from.y + (dy / length) * 5);
    ctx.stroke();
  }
}

function drawContourLabels(ctx: CanvasRenderingContext2D, view: MapView, line: ContourLine, sheetColor: string) {
  if (line.points.length < 12) return;
  const mapped = line.points.map((point) => worldToView(point, view));
  let travelled = 0;
  let sinceLabel = CONTOUR_LABEL_SPACING_PX;
  for (let index = 1; index < mapped.length - 1; index += 1) {
    const step = Math.hypot(mapped[index].x - mapped[index - 1].x, mapped[index].y - mapped[index - 1].y);
    travelled += step;
    sinceLabel += step;
    if (sinceLabel < CONTOUR_LABEL_SPACING_PX || travelled < 40) continue;
    sinceLabel = 0;
    const angle = Math.atan2(mapped[index + 1].y - mapped[index - 1].y, mapped[index + 1].x - mapped[index - 1].x);
    // התווית נכתבת לאורך הקו, אך אף פעם לא הפוכה.
    const readable = Math.abs(angle) > Math.PI / 2 ? angle + Math.PI : angle;
    const label = String(Math.round(line.level));
    ctx.save();
    ctx.translate(mapped[index].x, mapped[index].y);
    ctx.rotate(readable);
    ctx.font = 'bold 10px Arial';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const width = ctx.measureText(label).width;
    // רקע בצבע הגיליון "קוטע" את הקו מתחת למספר, כמו במפה מודפסת.
    ctx.fillStyle = sheetColor;
    ctx.fillRect(-width / 2 - 2, -6, width + 4, 12);
    ctx.fillStyle = INDEX_CONTOUR_COLOR;
    ctx.fillText(label, 0, 0);
    ctx.restore();
  }
}

/**
 * תוויות תבליט — נגזרות מהפרופיל הפעיל ולא כתובות כקואורדינטות.
 *
 * הפסגות הן הגאוסיאנים שהפרופיל מגדיר, והאכף הוא נקודת האמצע של הרכס המקשר
 * ביניהם. כך התוויות נשארות נכונות גם כשמחליפים פרופיל או מגרילים seed חדש.
 */
function reliefLabels(): { text: string; position: WorldPoint }[] {
  const profile = currentTerrainProfile();
  const labels = profile.peaks
    .slice(0, 3)
    .map((peak) => ({ text: 'פסגה', position: { x: peak.x, z: peak.z } }));
  profile.saddles.forEach((saddle) => {
    const from = profile.peaks[saddle.from];
    const to = profile.peaks[saddle.to];
    labels.push({ text: 'אוכף', position: { x: (from.x + to.x) / 2, z: (from.z + to.z) / 2 } });
  });
  return labels;
}

function drawReliefLabels(ctx: CanvasRenderingContext2D, view: MapView) {
  ctx.fillStyle = 'rgba(23,32,25,.7)';
  ctx.font = 'bold 12px Arial';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  reliefLabels().forEach((label) => {
    const mapped = worldToView(label.position, view);
    ctx.fillText(label.text, mapped.x, mapped.y);
  });
  // תווית «ערוץ» על האפיק הראשי הארוך ביותר, באמצעו.
  const major = channelPolylines().filter((channel) => channel.order === 0)
    .sort((a, b) => b.points.length - a.points.length)[0];
  if (major) {
    const middle = major.points[Math.floor(major.points.length / 2)];
    const mapped = worldToView(middle, view);
    ctx.fillText('ערוץ', mapped.x, mapped.y - 11);
  }
}

/** נקודת גובה בפסגה האמיתית של הגזרה — סמל × ומספר, כמו במפה טופוגרפית */
function drawSpotHeight(ctx: CanvasRenderingContext2D, view: MapView) {
  const summit = highestPoint();
  const mapped = worldToView(summit.point, view);
  ctx.strokeStyle = INDEX_CONTOUR_COLOR;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(mapped.x - 4, mapped.y - 4);
  ctx.lineTo(mapped.x + 4, mapped.y + 4);
  ctx.moveTo(mapped.x + 4, mapped.y - 4);
  ctx.lineTo(mapped.x - 4, mapped.y + 4);
  ctx.stroke();
  ctx.fillStyle = INDEX_CONTOUR_COLOR;
  ctx.font = 'bold 11px Arial';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(Math.round(summit.height)), mapped.x + 7, mapped.y);
}

/**
 * רשת הניקוז מצוירת מאותם קווים שמהם נחרטו הערוצים בתבליט — מקור אמת יחיד.
 *
 * שלוש דרגות עובי לפי גודל אגן הניקוז, בדיוק כפי שגיליון טופוגרפי מבחין בין
 * ואדי ראשי ליובל: זה מה שמאפשר לחניך לספור «אני בערוץ השני משמאל» ולזהות מפגש
 * ערוצים כנקודת אימות.
 *
 * ⚠️ צורת הסימן, צבעו ועובייו לא אומתו מול סימני המפה של הקורס.
 */
function drawDrainageLine(ctx: CanvasRenderingContext2D, view: MapView, layer: MapLayer) {
  const width = [3, 1.8, 0.9];
  const alpha = [0.72, 0.5, 0.3];
  channelPolylines().forEach((channel) => {
    if (channel.points.length < 2) return;
    ctx.beginPath();
    channel.points.forEach((point, index) => {
      const mapped = worldToView(point, view);
      if (index === 0) ctx.moveTo(mapped.x, mapped.y); else ctx.lineTo(mapped.x, mapped.y);
    });
    const tone = alpha[Math.min(2, channel.order)];
    ctx.strokeStyle = layer === 'topographic' ? `rgba(58,104,138,${tone})` : `rgba(150,200,232,${tone})`;
    ctx.lineWidth = width[Math.min(2, channel.order)];
    ctx.stroke();
  });
}

/**
 * השביל מצויר מהפוליליין **המדגם** — אותו Catmull־Rom שממנו המנוע בונה את
 * הרצועה בעולם — ולא מנקודות הבקרה. הקו במפה והרצועה בשטח מתלכדים.
 */
function drawTrail(ctx: CanvasRenderingContext2D, view: MapView, layer: MapLayer) {
  const draw = (points: WorldPoint[], width: number) => {
    if (points.length < 2) return;
    ctx.beginPath();
    points.forEach((point, index) => {
      const mapped = worldToView(point, view);
      if (index === 0) ctx.moveTo(mapped.x, mapped.y); else ctx.lineTo(mapped.x, mapped.y);
    });
    // אפור ניטרלי: השביל היה חום־חמים בבהירות דומה לזו של הציר ושל הבסיס.
    ctx.strokeStyle = layer === 'topographic' ? 'rgba(90,92,88,.6)' : 'rgba(214,214,210,.55)';
    ctx.lineWidth = width;
    ctx.setLineDash([12, 8]);
    ctx.stroke();
    ctx.setLineDash([]);
  };
  draw(sampleTrail(ridgeTrail), 5);
  if (branchTrail.length >= 2) draw(sampleTrail(branchTrail), 3);
}

function drawLandmarkLayer(ctx: CanvasRenderingContext2D, view: MapView) {
  landmarks.forEach((landmark) => {
    const mapped = worldToView(landmark.position, view);
    drawLandmarkSymbol(ctx, landmark.mapSymbol, mapped.x, mapped.y);
  });
  // מעבר שני לתוויות: רקע התווית של עוגן אחד לא יכסה את הסמל של שכנו.
  landmarks.forEach((landmark) => {
    const mapped = worldToView(landmark.position, view);
    ctx.font = 'bold 11px Arial';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const width = ctx.measureText(landmark.label).width;
    ctx.fillStyle = 'rgba(233,224,196,.82)';
    ctx.fillRect(mapped.x - width / 2 - 3, mapped.y + 9, width + 6, 14);
    ctx.fillStyle = '#241206';
    ctx.fillText(landmark.label, mapped.x, mapped.y + 10);
  });
}

/**
 * סמל וקטורי לכל טיפוס עוגן. הצורות שונות זו מזו בבירור, כדי שהחניך יוכל להבדיל
 * בין המגדל, הממגורה ומגדל המים גם על גיליון קטן.
 *
 * ⚠️ הסמלים לא אומתו מול סמלי המפה של הקורס (docs/COURSE_CONTENT_MATRIX.md).
 */
export function drawLandmarkSymbol(ctx: CanvasRenderingContext2D, symbol: MapSymbol, x: number, y: number) {
  const s = 1;
  ctx.strokeStyle = '#241206';
  ctx.fillStyle = '#f3e5c1';
  ctx.lineWidth = 2 * s;
  ctx.beginPath();
  switch (symbol) {
    case 'tower':
      ctx.arc(x, y, 6 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x, y, 2 * s, 0, Math.PI * 2);
      ctx.fillStyle = '#241206';
      ctx.fill();
      break;
    case 'mast':
    case 'pylon':
      ctx.moveTo(x, y - 8 * s);
      ctx.lineTo(x - 5 * s, y + 5 * s);
      ctx.moveTo(x, y - 8 * s);
      ctx.lineTo(x + 5 * s, y + 5 * s);
      ctx.moveTo(x - 5 * s, y + 5 * s);
      ctx.lineTo(x + 5 * s, y + 5 * s);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x, y - 8 * s, 2.4 * s, 0, Math.PI * 2);
      ctx.fillStyle = '#241206';
      ctx.fill();
      if (symbol === 'pylon') {
        ctx.beginPath();
        ctx.moveTo(x - 7 * s, y - 4 * s);
        ctx.lineTo(x + 7 * s, y - 4 * s);
        ctx.stroke();
      }
      break;
    case 'water-tower':
      ctx.moveTo(x - 5 * s, y - 6 * s);
      ctx.lineTo(x + 5 * s, y - 6 * s);
      ctx.lineTo(x + 3 * s, y - 1 * s);
      ctx.lineTo(x - 3 * s, y - 1 * s);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x, y - 1 * s);
      ctx.lineTo(x, y + 6 * s);
      ctx.stroke();
      break;
    case 'lookout':
      ctx.moveTo(x - 5 * s, y + 6 * s);
      ctx.lineTo(x, y - 7 * s);
      ctx.lineTo(x + 5 * s, y + 6 * s);
      ctx.stroke();
      ctx.beginPath();
      ctx.rect(x - 3 * s, y - 8 * s, 6 * s, 3 * s);
      ctx.fill();
      ctx.stroke();
      break;
    case 'chimney':
      ctx.rect(x - 1.6 * s, y - 8 * s, 3.2 * s, 11 * s);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x - 5 * s, y + 3 * s);
      ctx.lineTo(x + 5 * s, y + 3 * s);
      ctx.stroke();
      break;
    case 'silo':
      ctx.rect(x - 4 * s, y - 3 * s, 8 * s, 9 * s);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x - 5 * s, y - 3 * s);
      ctx.lineTo(x, y - 8 * s);
      ctx.lineTo(x + 5 * s, y - 3 * s);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    case 'cairn':
      ctx.moveTo(x, y - 7 * s);
      ctx.lineTo(x + 6 * s, y + 5 * s);
      ctx.lineTo(x - 6 * s, y + 5 * s);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    case 'ruin':
      ctx.moveTo(x - 6 * s, y + 5 * s);
      ctx.lineTo(x - 6 * s, y - 3 * s);
      ctx.lineTo(x - 2 * s, y - 3 * s);
      ctx.lineTo(x - 2 * s, y + 1 * s);
      ctx.lineTo(x + 2 * s, y + 1 * s);
      ctx.lineTo(x + 2 * s, y - 4 * s);
      ctx.lineTo(x + 6 * s, y - 4 * s);
      ctx.lineTo(x + 6 * s, y + 5 * s);
      ctx.closePath();
      ctx.stroke();
      break;
    case 'cistern':
      ctx.arc(x, y, 5.5 * s, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x - 5.5 * s, y);
      ctx.lineTo(x + 5.5 * s, y);
      ctx.stroke();
      break;
    case 'pillar':
      ctx.rect(x - 3.5 * s, y - 3.5 * s, 7 * s, 7 * s);
      ctx.fill();
      ctx.stroke();
      break;
    case 'post':
      ctx.moveTo(x - 6 * s, y);
      ctx.lineTo(x + 6 * s, y);
      ctx.moveTo(x, y - 6 * s);
      ctx.lineTo(x, y + 6 * s);
      ctx.stroke();
      break;
  }
}

/* ------------------------------------------------------- ריהוט מפה משותף */

/** אורך סרגל קנה המידה בשטח, במטרים — נבחר לפי הזום כדי שיישאר קריא */
export function scaleBarMeters(view: MapView) {
  const candidates = [50, 100, 200, 500];
  const mpp = metersPerPixel(view);
  return candidates.find((meters) => meters / mpp >= 60) ?? 500;
}

/** יחס קנה המידה המספרי, נגזר מגודל הקנבס ומהזום ואינו קבוע קשיח */
export function scaleRatio(view: MapView) {
  // 1 פיקסל ≈ 0.26 מ״מ על מסך טיפוסי; היחס מחושב מול המרחק בשטח.
  return Math.round(metersPerPixel(view) * 1000);
}

/** חץ צפון וסרגל קנה מידה, מצוירים מחוץ לטרנספורמציית הסיבוב */
export function drawScaleBar(ctx: CanvasRenderingContext2D, view: MapView, sheetScale: number) {
  const meters = scaleBarMeters(view);
  const bar = (meters / metersPerPixel(view)) * sheetScale;
  ctx.fillStyle = 'rgba(22,29,23,.82)';
  ctx.fillRect(26, view.size - 74, Math.max(bar + 26, 168), 51);
  ctx.fillStyle = '#f5e6be';
  ctx.fillRect(36, view.size - 36, bar, 3);
  ctx.font = '12px Arial';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(`${meters} מ׳`, 36 + bar / 2, view.size - 40);
  ctx.textAlign = 'start';
  ctx.font = '11px Arial';
  ctx.fillText(`קנה מידה · 1:${scaleRatio(view).toLocaleString('en-US')}`, 36, view.size - 52);
  ctx.fillText(`קווי גובה כל ${CONTOUR_INTERVAL_METERS} מ׳ · רשת ${GRID_INTERVAL_METERS} מ׳`, 36, view.size - 64);
}

/**
 * דיאגרמת הפרש הצפונים: שני חצים בזווית האמיתית של המשימה.
 * הזווית נגזרת מ־mission ולא נקבעת קשיח, ולכן היא תמיד עקבית עם החישוב.
 */
export function drawDeclinationDiagram(ctx: CanvasRenderingContext2D, view: MapView, declinationDegrees: number) {
  const originX = view.size - 92;
  const originY = view.size - 34;
  const length = 44;
  ctx.save();
  ctx.fillStyle = 'rgba(22,29,23,.82)';
  ctx.fillRect(view.size - 150, view.size - 90, 124, 68);
  ctx.strokeStyle = '#f5e6be';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(originX, originY);
  ctx.lineTo(originX, originY - length);
  ctx.stroke();
  // הצפון המגנטי מזרחה = בכיוון השעון ביחס לצפון הרשת.
  const radians = (declinationDegrees * Math.PI) / 180;
  ctx.strokeStyle = '#e2895f';
  ctx.beginPath();
  ctx.moveTo(originX, originY);
  ctx.lineTo(originX + Math.sin(radians) * length, originY - Math.cos(radians) * length);
  ctx.stroke();
  ctx.font = '10px Arial';
  ctx.fillStyle = '#f5e6be';
  ctx.textAlign = 'center';
  ctx.fillText('צפון מפה', originX - 34, originY - length - 4);
  ctx.fillStyle = '#e2895f';
  ctx.fillText('צפון מגנטי', originX + 36, originY - 6);
  ctx.restore();
}

/** מקרא המפה — שורות טקסט שמתארות בדיוק את מה שמצויר בפועל */
export type LegendRow = { swatch: string; dashed: boolean; label: string };

export function legendRows(layer: MapLayer): LegendRow[] {
  const rows: LegendRow[] = [];
  if (layer === 'topographic') rows.push({ swatch: INDEX_CONTOUR_COLOR, dashed: false, label: `קווי גובה — כל ${CONTOUR_INTERVAL_METERS} מ׳` });
  rows.push({ swatch: 'rgba(90,92,88,.85)', dashed: true, label: 'קו מקווקו אפור — שביל עפר' });
  rows.push({ swatch: 'rgba(58,104,138,.85)', dashed: false, label: 'קו כחול — ציר הניקוז (ערוץ)' });
  rows.push({ swatch: 'rgba(60,80,120,.6)', dashed: false, label: `רשת מדידה — כל ${GRID_INTERVAL_METERS} מ׳, מספרי רשת ישראל בשוליים` });
  rows.push({ swatch: '#85290f', dashed: false, label: 'קו כתום — הציר המתוכנן; מספרים — נ.צ. לפי סדר התכנון' });
  rows.push({ swatch: '#241206', dashed: true, label: 'עיגול מקווקו — טווח ההצלחה סביב היעד' });
  rows.push({ swatch: '#f3e5c1', dashed: false, label: 'סמלים לבנים — עוגני שטח בנויים' });
  rows.push({ swatch: '#f0dfb5', dashed: false, label: 'חץ — מיקומכם וכיוון המבט (במצב אימון בלבד)' });
  return rows;
}
