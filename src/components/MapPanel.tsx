import {
  Crosshair, Map as MapIcon, MapPin, Printer, RotateCcw, Satellite, Trash2, Undo2, X, ZoomIn, ZoomOut,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AzimuthSight, IdentificationTarget, MissionConfig, PositionFix, ResectionFix, WorldPoint } from '../types';
import { distanceBetween, gridToMagnetic, magneticToGrid, nizToString } from '../engine/coordinates';
import type { MapLayer, MapView, ZoomLevel } from '../engine/mapRender';
import {
  ZOOM_LEVELS,
  clampCentre,
  drawDeclinationDiagram,
  drawScaleBar,
  legendRows,
  metersPerPixel,
  renderMapBase,
  viewToWorld,
  worldToView,
} from '../engine/mapRender';
import type { PlanCondition } from '../engine/planGate';
import { azimuthVector } from '../engine/resection';
import { planSegment } from '../engine/segmentPlan';
import { plannedStart, reachRadius } from '../content/missions';
import {
  FINISH_ORIENTATION_AND_EXIT_LABEL,
  ROUTE,
  ROUTE_POINT,
  SAVE_ROUTE_AND_EXIT_LABEL,
} from '../content/glossary';
import { useModalFocus } from '../hooks/useModalFocus';
import { formatDuration } from '../utils/format';
import { NavigationCard } from './NavigationCard';
import { Count, Degrees, Duration, Meters } from './Measure';

export type { MapLayer } from '../engine/mapRender';

/** מה לחיצה על הגיליון עושה: נ.צ. בציר, הצהרת מיקום, או שרטוט היעד */
export type MapClickMode = 'route' | 'fix' | 'plot-goal';

type MapPanelProps = {
  mission: MissionConfig;
  route: WorldPoint[];
  // מספרים ולא אובייקט: אובייקט position חדש בכל שידור טלמטריה היה מפעיל את הציור מחדש.
  playerX: number;
  playerZ: number;
  heading: number;
  rotation: number;
  layer: MapLayer;
  clickMode: MapClickMode;
  targets: IdentificationTarget[];
  identifiedIds: string[];
  planningEnabled: boolean;
  /** true בשטח: הלוח מוצמד ואינו מודאלי, והשטח נראה מאחוריו */
  docked: boolean;
  /** הפרש הצפונים בגזרה, לצורך בלוק ההמרה אזימוט מפה ← אזימוט מגנטי */
  declinationDegrees: number;
  /** האימות האחרון שהחניך הצהיר עליו; שגיאתו אינה נחשפת כאן */
  lastFix: PositionFix | null;
  /** הנ.צ. שנמסר בתדריך; null כשהיעד מסומן במפה מראש */
  goalNiz: string | null;
  /** הנקודה שהחניך שרטט בעצמו */
  plottedGoal: WorldPoint | null;
  /** האם מותר לצייר את היעד האמיתי על הגיליון */
  goalRevealed: boolean;
  /** הכיול האישי — ממנו נגזר מספר הצעדים לכל מקטע */
  stepsPer100m: number;
  planConditions: PlanCondition[];
  /** מדידות האזימוט שהחניך ביצע — מהן משורטטים הקווים האחוריים */
  sights: AzimuthSight[];
  /** תוצאת החיתוך האחרונה; null כל עוד לא בוצע */
  resection: ResectionFix | null;
  onResect: () => void;
  onRotationChange: (rotation: number) => void;
  onLayerChange: (layer: MapLayer) => void;
  onClickModeChange: (mode: MapClickMode) => void;
  onAddPoint: (point: WorldPoint) => void;
  /** עריכת הציר כולו — גרירה, מחיקה, הוספה באמצע וביטול */
  onRouteChange: (updater: (current: WorldPoint[]) => WorldPoint[]) => void;
  onDeclarePosition: (point: WorldPoint) => void;
  onPlotGoal: (point: WorldPoint) => void;
  onClear: () => void;
  onClose: () => void;
};

const MAP_SIZE = 700;
const PAPER_MARGIN = 8;

/**
 * גיליון מרובע שמסתובב בתוך חלון מרובע חורג מהחלון בפינותיו.
 * הקטנה קבועה של הגיליון ביחס האלכסון שומרת על כל השטח גלוי בכל זווית הצפנה.
 */
const SHEET_SCALE = MAP_SIZE / (Math.SQRT2 * (MAP_SIZE + PAPER_MARGIN * 2));

/** מרחק גרירה שמעליו הפעולה נחשבת הזזת מפה ולא לחיצה */
const DRAG_THRESHOLD_PX = 5;

/** רדיוס ה־hit-test לתפיסת נ.צ. קיימת, בפיקסלים של הגיליון */
export const POINT_HIT_RADIUS_PX = 12;

/** צעד סמן המקלדת, במטרים. Shift מוריד לצעד העדין. */
export const KEYBOARD_STEP_METERS = 10;
export const KEYBOARD_FINE_STEP_METERS = 1;

/** המרת נקודה על גבי הקנבס אל מערכת הצירים של הגיליון (הופכי לסיבוב ולהקטנה) */
function screenToSheet(x: number, y: number, rotationDegrees: number) {
  const radians = -rotationDegrees * Math.PI / 180;
  const centre = MAP_SIZE / 2;
  const dx = (x - centre) / SHEET_SCALE;
  const dy = (y - centre) / SHEET_SCALE;
  return {
    x: centre + dx * Math.cos(radians) - dy * Math.sin(radians),
    y: centre + dx * Math.sin(radians) + dy * Math.cos(radians),
  };
}

export function MapPanel({
  mission,
  route,
  playerX,
  playerZ,
  heading,
  rotation,
  layer,
  clickMode,
  targets,
  identifiedIds,
  planningEnabled,
  docked,
  declinationDegrees,
  lastFix,
  goalNiz,
  plottedGoal,
  goalRevealed,
  stepsPer100m,
  planConditions,
  sights,
  resection,
  onResect,
  onRotationChange,
  onLayerChange,
  onClickModeChange,
  onAddPoint,
  onRouteChange,
  onDeclarePosition,
  onPlotGoal,
  onClear,
  onClose,
}: MapPanelProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  /** האזימוט המחושב אינו מוצג כברירת מחדל — הוא התשובה, לא הנתון */
  const [revealAzimuths, setRevealAzimuths] = useState(false);
  /**
   * מדידה עצמאית: המפה מפסיקה למסור גם את המרחק. במצב הזה נשארים רק סרגל קנה
   * המידה והרשת, והחניך מודד בעצמו — שתי המדידות שהתרגיל אמור לדרוש.
   */
  const [selfMeasure, setSelfMeasure] = useState(false);
  const [zoom, setZoom] = useState<ZoomLevel>(1);
  const [centre, setCentre] = useState<WorldPoint>({ x: 0, z: 0 });
  /** סמן המקלדת — מאפשר לתכנן ציר שלם בלי עכבר */
  const [cursor, setCursor] = useState<WorldPoint>(() => ({ ...plannedStart(mission) }));
  const [cursorVisible, setCursorVisible] = useState(false);
  const [bearingAzimuth, setBearingAzimuth] = useState('');
  const [bearingDistance, setBearingDistance] = useState('');
  const [printing, setPrinting] = useState(false);
  const [cardImage, setCardImage] = useState<string | null>(null);
  const dragRef = useRef<{ pointerId: number; startX: number; startY: number; origin: WorldPoint; moved: boolean; pointIndex: number | null } | null>(null);
  /** מחסנית הביטול — כל שינוי ציר דוחף אליה את המצב הקודם */
  const undoRef = useRef<WorldPoint[][]>([]);
  useModalFocus(panelRef, !docked);

  const positionAid = mission.positionAid;
  const successRadius = reachRadius(mission);
  const standingPoint = mission.movement === 'static' ? mission.start : null;
  const declaredPoint = lastFix?.declared ?? null;
  const declaredAt = lastFix?.t ?? null;

  const view: MapView = useMemo(() => ({ size: MAP_SIZE, zoom, centre }), [centre, zoom]);
  const pixelsPerMeter = 1 / metersPerPixel(view);

  /** שינוי ציר שנשמר במחסנית הביטול */
  const editRoute = useCallback((updater: (current: WorldPoint[]) => WorldPoint[]) => {
    onRouteChange((current) => {
      undoRef.current = [...undoRef.current, current.map((point) => ({ ...point }))].slice(-40);
      return updater(current);
    });
  }, [onRouteChange]);

  const undo = useCallback(() => {
    const previous = undoRef.current[undoRef.current.length - 1];
    if (!previous) return;
    undoRef.current = undoRef.current.slice(0, -1);
    onRouteChange(() => previous);
  }, [onRouteChange]);

  /**
   * שלב א׳ — בניית קנבס הבסיס. תלוי בשכבה, בזום ובמרכז החלון בלבד: הבסיס אינו
   * מסתובב (הסיבוב מיושם על ה־context בשלב הציור), ולכן אין שום סיבה לחשב אותו
   * מחדש בהצפנה או בתנועה.
   */
  const baseSheet = useMemo(() => renderMapBase(view, layer), [layer, view]);

  const segments = useMemo(
    () => route.slice(1).map((point, index) => {
      const plan = planSegment(route[index], point, stepsPer100m);
      return { ...plan, magneticAzimuth: gridToMagnetic(plan.gridAzimuth, declinationDegrees) };
    }),
    [declinationDegrees, route, stepsPer100m],
  );

  const totals = useMemo(() => segments.reduce((sum, segment) => ({
    distance: sum.distance + segment.distance,
    ascent: sum.ascent + segment.ascent,
    descent: sum.descent + segment.descent,
    steps: sum.steps + segment.steps,
    seconds: sum.seconds + segment.seconds,
  }), { distance: 0, ascent: 0, descent: 0, steps: 0, seconds: 0 }), [segments]);

  /**
   * שלב ב׳ — ציור זול: העתקת הבסיס המוכן ואז ציור השכבות המשתנות בלבד.
   * אין כאן ולו קריאה אחת ל־terrainHeight או ל־terrainSlopeDegrees.
   */
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, MAP_SIZE, MAP_SIZE);
    ctx.fillStyle = '#151d17';
    ctx.fillRect(0, 0, MAP_SIZE, MAP_SIZE);
    ctx.save();
    ctx.translate(MAP_SIZE / 2, MAP_SIZE / 2);
    ctx.rotate(rotation * Math.PI / 180);
    ctx.scale(SHEET_SCALE, SHEET_SCALE);
    ctx.translate(-MAP_SIZE / 2, -MAP_SIZE / 2);

    ctx.shadowColor = 'rgba(0,0,0,.5)';
    ctx.shadowBlur = 30;
    ctx.shadowOffsetY = 12;
    ctx.fillStyle = '#e6dcc0';
    ctx.fillRect(-PAPER_MARGIN, -PAPER_MARGIN, MAP_SIZE + PAPER_MARGIN * 2, MAP_SIZE + PAPER_MARGIN * 2);
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.drawImage(baseSheet, 0, 0);

    // נקודות האימות המתוכננות בגיליון — הן קיימות גם במשימה שאין בה תכנון חופשי.
    mission.checkpoints.forEach((checkpoint, index) => {
      const mapped = worldToView(checkpoint.position, view);
      ctx.beginPath();
      ctx.arc(mapped.x, mapped.y, checkpoint.radius * pixelsPerMeter, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(44,58,43,.55)';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(mapped.x, mapped.y, 8, 0, Math.PI * 2);
      ctx.fillStyle = '#2c3a2b';
      ctx.fill();
      ctx.fillStyle = '#f3e5c1';
      ctx.font = 'bold 11px Arial';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String.fromCharCode(1488 + index), mapped.x, mapped.y + 0.5);
    });

    // הנקודות המוכרות של תרגיל ההתאוששות — יעד חלופי, ולכן סמל משלהן.
    mission.knownPoints.forEach((known) => {
      const mapped = worldToView(known.position, view);
      ctx.beginPath();
      ctx.arc(mapped.x, mapped.y, known.radius * pixelsPerMeter, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(29,63,92,.65)';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([3, 5]);
      ctx.stroke();
      ctx.setLineDash([]);
    });

    /*
     * קווי האזימוט האחוריים. כל מדידה מייצרת קו שיוצא מהעוגן בכיוון ההפוך לאזימוט
     * שנמדד אליו; המפגש ביניהם הוא המיקום שהחניך חישב בעצמו.
     */
    const seenLandmarks = new Set<string>();
    [...sights].reverse().forEach((sight) => {
      if (seenLandmarks.has(sight.landmarkId)) return;
      seenLandmarks.add(sight.landmarkId);
      const gridAzimuth = magneticToGrid(sight.magneticAzimuth, declinationDegrees);
      const direction = azimuthVector(gridAzimuth + 180);
      const landmarkPoint = {
        x: sight.from.x + azimuthVector(gridAzimuth).x * sight.rangeMeters,
        z: sight.from.z + azimuthVector(gridAzimuth).z * sight.rangeMeters,
      };
      const start = worldToView(landmarkPoint, view);
      const far = worldToView({ x: landmarkPoint.x + direction.x * 1400, z: landmarkPoint.z + direction.z * 1400 }, view);
      ctx.beginPath();
      ctx.moveTo(start.x, start.y);
      ctx.lineTo(far.x, far.y);
      ctx.strokeStyle = 'rgba(29,63,92,.8)';
      ctx.lineWidth = 2;
      ctx.setLineDash([9, 5]);
      ctx.stroke();
      ctx.setLineDash([]);
    });

    if (resection) {
      const estimate = worldToView(resection.estimate, view);
      ctx.beginPath();
      ctx.arc(estimate.x, estimate.y, 9, 0, Math.PI * 2);
      ctx.strokeStyle = '#7a2f8a';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(estimate.x - 14, estimate.y);
      ctx.lineTo(estimate.x + 14, estimate.y);
      ctx.moveTo(estimate.x, estimate.y - 14);
      ctx.lineTo(estimate.x, estimate.y + 14);
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    if (planningEnabled) {
      if (route.length > 1) {
        route.slice(1).forEach((point, index) => {
          const from = worldToView(route[index], view);
          const to = worldToView(point, view);
          const segment = segments[index];
          ctx.beginPath();
          ctx.moveTo(from.x, from.y);
          ctx.lineTo(to.x, to.y);
          // מתאר כהה מתחת לציר: ההבחנה נשמרת גם בהמרה לגווני אפור ובעיוורון צבעים.
          ctx.strokeStyle = '#241206';
          ctx.lineWidth = 7;
          ctx.setLineDash([]);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(from.x, from.y);
          ctx.lineTo(to.x, to.y);
          // מקטע לא עביר מסומן באותו סף שבו המנוע חוסם בפועל.
          ctx.strokeStyle = segment?.impassable ? '#c0392b' : '#85290f';
          ctx.lineWidth = 5;
          if (segment?.impassable) ctx.setLineDash([10, 6]);
          ctx.stroke();
          ctx.setLineDash([]);
          if (segment?.impassable) {
            ctx.fillStyle = '#c0392b';
            ctx.font = 'bold 12px Arial';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'bottom';
            ctx.fillText('מקטע לא עביר', (from.x + to.x) / 2, (from.y + to.y) / 2 - 8);
          }
        });
      }
      route.forEach((point, index) => {
        const mapped = worldToView(point, view);
        ctx.beginPath();
        ctx.arc(mapped.x, mapped.y, index === 0 ? 9 : 8, 0, Math.PI * 2);
        ctx.fillStyle = index === 0 ? '#172019' : '#f3e5c1';
        ctx.fill();
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#85290f';
        ctx.stroke();
        ctx.fillStyle = index === 0 ? '#f3e5c1' : '#172019';
        ctx.font = 'bold 12px Arial';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(index === 0 ? 'ה' : String(index), mapped.x, mapped.y + 0.5);
      });

      // היעד מצויר רק אחרי שהחניך שרטט אותו בעצמו, כשהמשימה מוסרת נ.צ. בלבד.
      if (goalRevealed) {
        const goal = worldToView(mission.goal, view);
        if (successRadius > 0) {
          ctx.beginPath();
          ctx.arc(goal.x, goal.y, successRadius * pixelsPerMeter, 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(36,18,6,.85)';
          ctx.lineWidth = 2;
          ctx.setLineDash([6, 4]);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = '#241206';
          ctx.font = 'bold 12px Arial';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(`יעד · טווח ${successRadius} מ׳`, goal.x, goal.y - successRadius * pixelsPerMeter - 10);
        }
        ctx.beginPath();
        ctx.arc(goal.x, goal.y, 4, 0, Math.PI * 2);
        ctx.fillStyle = '#241206';
        ctx.fill();
      }
      if (plottedGoal) {
        const plotted = worldToView(plottedGoal, view);
        ctx.beginPath();
        ctx.moveTo(plotted.x - 10, plotted.y);
        ctx.lineTo(plotted.x + 10, plotted.y);
        ctx.moveTo(plotted.x, plotted.y - 10);
        ctx.lineTo(plotted.x, plotted.y + 10);
        ctx.strokeStyle = '#7a2f8a';
        ctx.lineWidth = 3;
        ctx.stroke();
      }
      if (cursorVisible) {
        const mapped = worldToView(cursor, view);
        ctx.beginPath();
        ctx.moveTo(mapped.x - 16, mapped.y);
        ctx.lineTo(mapped.x + 16, mapped.y);
        ctx.moveTo(mapped.x, mapped.y - 16);
        ctx.lineTo(mapped.x, mapped.y + 16);
        ctx.strokeStyle = '#1d3f5c';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }

    // פרטי הזיהוי מסומנים על הגיליון במספרים; הרשימה בסרגל הצד מסבירה כל אחד מהם.
    targets.forEach((target, index) => {
      const mapped = worldToView(target.position, view);
      const identified = identifiedIds.includes(target.id);
      ctx.beginPath();
      ctx.arc(mapped.x, mapped.y, 12, 0, Math.PI * 2);
      ctx.fillStyle = identified ? '#3f6b3a' : '#f3e5c1';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#2c3a2b';
      ctx.stroke();
      ctx.fillStyle = identified ? '#f3e5c1' : '#1d271e';
      ctx.font = 'bold 13px Arial';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(index + 1), mapped.x, mapped.y + 0.5);
    });

    // נקודת עמידה מסומנת: משולש מדידה, בלי כיוון.
    if (standingPoint) {
      const stand = worldToView(standingPoint, view);
      ctx.beginPath();
      ctx.moveTo(stand.x, stand.y - 11);
      ctx.lineTo(stand.x + 10, stand.y + 7);
      ctx.lineTo(stand.x - 10, stand.y + 7);
      ctx.closePath();
      ctx.strokeStyle = '#241206';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(stand.x, stand.y + 1, 2.5, 0, Math.PI * 2);
      ctx.fillStyle = '#241206';
      ctx.fill();
    }

    if (positionAid === 'live') {
      const player = worldToView({ x: playerX, z: playerZ }, view);
      ctx.save();
      ctx.translate(player.x, player.y);
      ctx.rotate(heading * Math.PI / 180);
      ctx.beginPath();
      ctx.moveTo(0, -15);
      ctx.lineTo(9, 11);
      ctx.lineTo(0, 7);
      ctx.lineTo(-9, 11);
      ctx.closePath();
      ctx.fillStyle = '#f0dfb5';
      ctx.strokeStyle = '#172019';
      ctx.lineWidth = 3;
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    if (positionAid === 'lastConfirmed' && declaredPoint) {
      const fix = worldToView(declaredPoint, view);
      ctx.beginPath();
      ctx.arc(fix.x, fix.y, 10, 0, Math.PI * 2);
      ctx.strokeStyle = '#1d3f5c';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(fix.x - 14, fix.y);
      ctx.lineTo(fix.x + 14, fix.y);
      ctx.moveTo(fix.x, fix.y - 14);
      ctx.lineTo(fix.x, fix.y + 14);
      ctx.lineWidth = 1.5;
      ctx.stroke();
      if (declaredAt !== null) {
        ctx.fillStyle = '#1d3f5c';
        ctx.font = 'bold 12px Arial';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(formatDuration(declaredAt), fix.x, fix.y + 25);
      }
    }

    ctx.fillStyle = '#172019';
    ctx.font = 'bold 17px Arial';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('צ', MAP_SIZE / 2, 28);
    ctx.beginPath();
    ctx.moveTo(MAP_SIZE / 2, 34);
    ctx.lineTo(MAP_SIZE / 2 - 6, 48);
    ctx.lineTo(MAP_SIZE / 2 + 6, 48);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // ריהוט המפה מצויר במרחב המסך ונשאר אופקי וקריא בכל זווית הצפנה.
    drawScaleBar(ctx, view, SHEET_SCALE);
    drawDeclinationDiagram(ctx, view, declinationDegrees);

    if (positionAid === 'live') {
      ctx.fillStyle = 'rgba(143,47,18,.88)';
      ctx.fillRect(MAP_SIZE - 132, 24, 106, 25);
      ctx.fillStyle = '#f6e7c4';
      ctx.font = 'bold 12px Arial';
      ctx.textAlign = 'center';
      ctx.fillText('מצב אימון', MAP_SIZE - 79, 41);
    }
  }, [
    baseSheet, cursor, cursorVisible, declinationDegrees, declaredAt, declaredPoint, goalRevealed, heading, identifiedIds,
    mission.checkpoints, mission.goal, mission.knownPoints, pixelsPerMeter, planningEnabled, playerX, playerZ, plottedGoal,
    positionAid, resection, rotation, route, segments, sights, standingPoint, successRadius, targets, view,
  ]);

  const applyPointer = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return {
      displayX: (event.clientX - rect.left) / rect.width * MAP_SIZE,
      displayY: (event.clientY - rect.top) / rect.height * MAP_SIZE,
    };
  };

  /** הנ.צ. שנמצאת מתחת לנקודה שנלחצה, אם יש כזו */
  const hitTestPoint = useCallback((displayX: number, displayY: number) => {
    const sheet = screenToSheet(displayX, displayY, rotation);
    for (let index = route.length - 1; index >= 1; index -= 1) {
      const mapped = worldToView(route[index], view);
      if (Math.hypot(mapped.x - sheet.x, mapped.y - sheet.y) <= POINT_HIT_RADIUS_PX) return index;
    }
    return null;
  }, [rotation, route, view]);

  const handlePointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    const { displayX, displayY } = applyPointer(event);
    const pointIndex = planningEnabled && clickMode === 'route' ? hitTestPoint(displayX, displayY) : null;
    if (pointIndex !== null) undoRef.current = [...undoRef.current, route.map((point) => ({ ...point }))].slice(-40);
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      origin: centre,
      moved: false,
      pointIndex,
    };
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
    drag.moved = true;
    if (drag.pointIndex !== null) {
      // גרירת נ.צ. קיימת: המיקום נלקח מהמצביע הנוכחי ולא מהיסט, כדי שהנקודה
      // תישאר בדיוק מתחת לאצבע גם כשהגיליון מוצפן בזווית.
      const { displayX, displayY } = applyPointer(event);
      const sheet = screenToSheet(displayX, displayY, rotation);
      const world = viewToWorld(sheet.x, sheet.y, view);
      const index = drag.pointIndex;
      onRouteChange((current) => current.map((point, position) => (position === index ? world : point)));
      return;
    }
    // ההזזה מבוצעת במערכת הגיליון, ולכן היא נכונה גם כשהמפה מוצפנת בזווית.
    const radians = -rotation * Math.PI / 180;
    const mpp = metersPerPixel(view);
    const sheetDx = (dx * Math.cos(radians) - dy * Math.sin(radians)) / SHEET_SCALE;
    const sheetDy = (dx * Math.sin(radians) + dy * Math.cos(radians)) / SHEET_SCALE;
    setCentre(clampCentre({ x: drag.origin.x - sheetDx * mpp, z: drag.origin.z - sheetDy * mpp }, view));
  };

  const handlePointerUp = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (!drag || drag.pointerId !== event.pointerId || drag.moved) return;
    const fixMode = clickMode === 'fix';
    const plotMode = clickMode === 'plot-goal';
    if (!planningEnabled && !fixMode) return;
    const { displayX, displayY } = applyPointer(event);
    const sheet = screenToSheet(displayX, displayY, rotation);
    const world = viewToWorld(sheet.x, sheet.y, view);
    if (plotMode) onPlotGoal(world);
    else if (fixMode) onDeclarePosition(world);
    else if (drag.pointIndex !== null) {
      // לחיצה קצרה על נ.צ. קיימת מוחקת אותה — הפעולה שחסרה בכל תכנון עד כה.
      const index = drag.pointIndex;
      undoRef.current = undoRef.current.slice(0, -1);
      editRoute((current) => current.filter((_, position) => position !== index));
    } else onAddPoint(world);
  };

  /** הוספת נ.צ. באמצע המקטע הקרוב ביותר לנקודה שנלחצה */
  const insertAt = (world: WorldPoint) => {
    if (route.length < 2) { onAddPoint(world); return; }
    let bestIndex = 1;
    let bestDistance = Infinity;
    route.slice(1).forEach((point, index) => {
      const midpoint = { x: (route[index].x + point.x) / 2, z: (route[index].z + point.z) / 2 };
      const distance = distanceBetween(midpoint, world);
      if (distance < bestDistance) { bestDistance = distance; bestIndex = index + 1; }
    });
    editRoute((current) => [...current.slice(0, bestIndex), world, ...current.slice(bestIndex)]);
  };

  const handleContextMenu = (event: React.MouseEvent<HTMLCanvasElement>) => {
    event.preventDefault();
    if (!planningEnabled) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const displayX = (event.clientX - rect.left) / rect.width * MAP_SIZE;
    const displayY = (event.clientY - rect.top) / rect.height * MAP_SIZE;
    const index = hitTestPoint(displayX, displayY);
    if (index === null) return;
    editRoute((current) => current.filter((_, position) => position !== index));
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLCanvasElement>) => {
    if (!planningEnabled) return;
    const step = event.shiftKey ? KEYBOARD_FINE_STEP_METERS : KEYBOARD_STEP_METERS;
    const move = (dx: number, dz: number) => {
      event.preventDefault();
      setCursorVisible(true);
      setCursor((current) => ({ x: current.x + dx * step, z: current.z + dz * step }));
    };
    if (event.code === 'ArrowUp') move(0, -1);
    else if (event.code === 'ArrowDown') move(0, 1);
    else if (event.code === 'ArrowLeft') move(-1, 0);
    else if (event.code === 'ArrowRight') move(1, 0);
    else if (event.code === 'Enter') { event.preventDefault(); setCursorVisible(true); onAddPoint({ ...cursor }); }
    else if (event.code === 'Backspace') {
      event.preventDefault();
      editRoute((current) => (current.length > 1 ? current.slice(0, -1) : current));
    } else if (event.code === 'KeyZ' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      undo();
    }
  };

  const addByBearing = () => {
    const azimuth = Number(bearingAzimuth);
    const distance = Number(bearingDistance);
    if (!Number.isFinite(azimuth) || !Number.isFinite(distance) || distance <= 0) return;
    const last = route[route.length - 1];
    // ההזנה היא באזימוט מגנטי — זה מה שהחניך יבצע בפועל במצפן.
    const grid = magneticToGrid(azimuth, declinationDegrees);
    const radians = (grid * Math.PI) / 180;
    onAddPoint({ x: last.x + Math.sin(radians) * distance, z: last.z - Math.cos(radians) * distance });
    setBearingAzimuth('');
    setBearingDistance('');
  };

  const changeZoom = (direction: 1 | -1) => {
    const index = ZOOM_LEVELS.indexOf(zoom);
    const next = ZOOM_LEVELS[Math.max(0, Math.min(ZOOM_LEVELS.length - 1, index + direction))];
    setZoom(next);
    setCentre((current) => clampCentre(current, { size: MAP_SIZE, zoom: next, centre: current }));
  };

  /**
   * הפקת כרטיס ניווט: הגיליון מיוצא כתמונה והטבלה מודפסת לצידו. עד כה גם הגיליון
   * וגם התחקיר רונדרו ונזרקו — אי אפשר היה להוציא מהמסך שום דבר שאפשר לקחת לשטח.
   */
  const printCard = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    setCardImage(canvas.toDataURL('image/png'));
    setPrinting(true);
  };

  useEffect(() => {
    if (!printing) return;
    const timer = window.setTimeout(() => {
      window.print();
      setPrinting(false);
    }, 120);
    return () => window.clearTimeout(timer);
  }, [printing]);

  const footerNote = positionAid === 'live'
    ? 'מצב אימון: המפה מציגה את מיקומכם בזמן אמת'
    : positionAid === 'lastConfirmed'
      ? 'המפה מציגה רק את הערכת המיקום האחרונה שסימנתם'
      : 'המפה אינה מציגה את מיקומכם — ההתמצאות היא מהשטח';

  return (
    // בשטח הלוח אינו מודאלי: aria-modal היה מסתיר מקורא מסך את ה־HUD ואת השטח
    // שממשיכים להיות זמינים ומעודכנים מאחוריו.
    <div ref={panelRef} className={docked ? 'tool-panel map-panel docked' : 'tool-panel map-panel'} role="dialog" aria-modal={docked ? undefined : true} aria-labelledby="map-title">
      <header className="tool-panel-header">
        <div><span className="panel-kicker">כלי תכנון</span><h2 id="map-title" data-modal-title tabIndex={-1}>מפת המשימה</h2></div>
        <button className="close-button light" type="button" onClick={onClose} aria-label="סגירת מפה"><X size={22} /></button>
      </header>
      <div className="map-workspace">
        <aside className="map-sidebar">
          <div className="segmented-control" role="radiogroup" aria-label="שכבת מפה">
            <button role="radio" aria-checked={layer === 'topographic'} className={layer === 'topographic' ? 'active' : ''} type="button" onClick={() => onLayerChange('topographic')}><MapIcon size={17} /> טופוגרפית</button>
            <button role="radio" aria-checked={layer === 'aerial'} className={layer === 'aerial' ? 'active' : ''} type="button" onClick={() => onLayerChange('aerial')} title="תצלום אוויר"><Satellite size={17} /> תצ״א</button>
          </div>
          <section className="map-instructions">
            <span className="step-index">01</span>
            <div>
              <strong>הצפינו את המפה</strong>
              <p>
                הצפנה = סיבוב המפה עד שצפון המפה מצביע אל הצפון בשטח. אחרי ההצפנה כל רכס, ערוץ ואוכף
                על המפה שוכבים באותו כיוון כמו במציאות, ואפשר להשוות מפה לשטח בלי לחשב.
                סובבו את הגיליון ידנית — אין כאן כפתור שעושה זאת עבורכם, זו המיומנות הנמדדת.
              </p>
            </div>
          </section>
          {goalNiz && (
            <section className="map-instructions">
              <span className="step-index">נ.צ.</span>
              <div>
                <strong>שרטטו את היעד</strong>
                <p>
                  היעד נמסר כנ.צ. <bdi>{goalNiz}</bdi> בלבד. עברו למצב «שרטוט יעד», מצאו את התא ברשת
                  וסמנו את הנקודה. דיוק השרטוט נמדד ומדווח בתחקיר.
                </p>
              </div>
            </section>
          )}
          {planningEnabled ? (
            <section className="map-instructions">
              <span className="step-index">02</span>
              <div>
                <strong>סמנו {ROUTE}</strong>
                <p>
                  לחיצה מוסיפה {ROUTE_POINT} בסוף; גרירה על נ.צ. קיימת מזיזה אותה; לחיצה עליה או
                  לחיצה ימנית מוחקת אותה. <kbd>Ctrl</kbd>+<kbd>Z</kbd> מבטל צעד אחד בלבד.
                </p>
              </div>
            </section>
          ) : (
            <section className="map-instructions">
              <span className="step-index">02</span>
              <div><strong>אתרו את הפרטים המסומנים</strong><p>ארבעת המספרים על הגיליון הם פרטי השטח שתתבקשו לזהות בשטח עצמו.</p></div>
            </section>
          )}
          {planningEnabled && (
            <div className="segmented-control" role="radiogroup" aria-label="מה עושה לחיצה על המפה">
              <button role="radio" aria-checked={clickMode === 'route'} className={clickMode === 'route' ? 'active' : ''} type="button" onClick={() => onClickModeChange('route')}>
                <MapIcon size={17} /> סימון {ROUTE}
              </button>
              <button role="radio" aria-checked={clickMode === 'fix'} className={clickMode === 'fix' ? 'active' : ''} type="button" onClick={() => onClickModeChange('fix')}>
                <Crosshair size={17} /> אני כאן
              </button>
              {goalNiz && (
                <button role="radio" aria-checked={clickMode === 'plot-goal'} className={clickMode === 'plot-goal' ? 'active' : ''} type="button" onClick={() => onClickModeChange('plot-goal')}>
                  <MapPin size={17} /> שרטוט יעד
                </button>
              )}
            </div>
          )}
          {planningEnabled && clickMode === 'fix' && (
            <p className="field-note">
              לחצו על הנקודה שבה אתם מעריכים שאתם נמצאים. ההערכה נשמרת ונבדקת מול המיקום האמיתי
              רק בתחקיר — כדי שהמפה לא תתקן אתכם תוך כדי הליכה.
            </p>
          )}
          <label className="field-label" htmlFor="map-rotation">סיבוב מפה: <Degrees value={rotation} /></label>
          <input
            id="map-rotation"
            className="range-input"
            type="range"
            min="-180"
            max="180"
            value={rotation}
            onChange={(event) => onRotationChange(Number(event.target.value))}
          />
          <div className="map-action-grid">
            <button
              type="button"
              onClick={() => onRotationChange(0)}
              title="מחזיר את הגיליון למצב שבו צפון המפה למעלה — כלומר מבטל את ההצפנה"
            >
              <RotateCcw size={17} /> ביטול הצפנה (צפון למעלה)
            </button>
            <button type="button" onClick={() => changeZoom(1)} disabled={zoom === ZOOM_LEVELS[ZOOM_LEVELS.length - 1]}>
              <ZoomIn size={17} /> התקרבות (×{zoom})
            </button>
            <button type="button" onClick={() => changeZoom(-1)} disabled={zoom === ZOOM_LEVELS[0]}>
              <ZoomOut size={17} /> התרחקות
            </button>
            {planningEnabled && <button type="button" onClick={undo}><Undo2 size={17} /> ביטול נקודה אחרונה</button>}
            {planningEnabled && <button type="button" onClick={onClear}><Trash2 size={17} /> מחיקת {ROUTE}</button>}
            <button type="button" onClick={printCard}><Printer size={17} /> הפקת כרטיס ניווט</button>
          </div>
          {sights.length > 0 && (
            <div className="segment-summary">
              <strong>מדידות אזימוט</strong>
              {sights.map((sight, index) => (
                <div className="segment-row" key={`${sight.landmarkId}-${sight.t}-${index}`}>
                  <span>{sight.landmarkLabel}</span>
                  <b><span className="segment-value"><Degrees value={sight.magneticAzimuth} pad /> מגנטי</span></b>
                </div>
              ))}
              <button className="secondary-button full-width" type="button" onClick={onResect}>
                שרטוט חיתוך מהמדידות
              </button>
              {resection && (
                <p className="field-note">
                  החיתוך שורטט מ־{resection.landmarkIds.length} עוגנים · הפרדה זוויתית מזערית{' '}
                  <Degrees value={resection.minSeparationDegrees} />
                  {resection.landmarkIds.length > 2 && <> · היקף משולש השגיאה <Meters value={resection.trianglePerimeterMeters} /></>}.
                  {' '}הדיוק מול המיקום האמיתי מוצג בתחקיר בלבד.
                </p>
              )}
            </div>
          )}
          {planningEnabled && (
            <div className="segment-summary">
              <strong>הוספת {ROUTE_POINT} באזימוט ומרחק</strong>
              <div className="bearing-form">
                <label>
                  <small>אזימוט מגנטי</small>
                  <span className="degree-input">
                    <input inputMode="numeric" value={bearingAzimuth} aria-label="אזימוט מגנטי להוספת נקודה"
                      onChange={(event) => setBearingAzimuth(event.target.value.replace(/[^0-9]/g, '').slice(0, 3))} />
                    <b>°</b>
                  </span>
                </label>
                <label>
                  <small>מרחק</small>
                  <span className="degree-input">
                    <input inputMode="numeric" value={bearingDistance} aria-label="מרחק במטרים להוספת נקודה"
                      onChange={(event) => setBearingDistance(event.target.value.replace(/[^0-9]/g, '').slice(0, 4))} />
                    <b>מ׳</b>
                  </span>
                </label>
                <button type="button" onClick={addByBearing}>הוספה</button>
              </div>
              <p className="field-note">
                זו צורת ההזנה שמשקפת את מה שעושים בשטח: כיוון ומרחק, לא נקודה על מסך.
              </p>
            </div>
          )}
          <p className="field-note">
            גרירה על הגיליון מזיזה אותו; לחיצה קצרה מסמנת. רזולוציית הדגימה כרגע:{' '}
            <bdi>{metersPerPixel(view).toFixed(2)}</bdi> מ׳ לפיקסל.
          </p>
          <div className="segment-summary map-legend-block">
            <strong>מקרא</strong>
            {legendRows(layer).map((row) => (
              <div className="legend-row" key={row.label}>
                <i className={row.dashed ? 'legend-line dashed' : 'legend-line solid'} style={{ background: row.dashed ? 'transparent' : row.swatch, borderColor: row.swatch }} />
                <span>{row.label}</span>
              </div>
            ))}
          </div>
          {targets.length > 0 && (
            <div className="segment-summary">
              <strong>פרטי זיהוי מסומנים</strong>
              {targets.map((target, index) => (
                <div className="map-target-row" key={target.id}>
                  <span className={identifiedIds.includes(target.id) ? 'map-target-index done' : 'map-target-index'}>{index + 1}</span>
                  <span><b>{target.label}</b><small>{target.mapHint}</small></span>
                </div>
              ))}
            </div>
          )}
          {mission.checkpoints.length > 0 && (
            <div className="segment-summary">
              <strong>נקודות אימות בציר</strong>
              {mission.checkpoints.map((checkpoint, index) => (
                <div className="map-target-row" key={checkpoint.id}>
                  <span className="map-target-index">{String.fromCharCode(1488 + index)}</span>
                  <span><b>{checkpoint.label}</b><small>{checkpoint.description}</small></span>
                </div>
              ))}
            </div>
          )}
          {mission.knownPoints.length > 0 && (
            <div className="segment-summary">
              <strong>נקודות מוכרות</strong>
              {mission.knownPoints.map((known) => (
                <div className="map-target-row" key={known.id}>
                  <span className="map-target-index">✦</span>
                  <span><b>{known.label}</b><small>{known.description}</small></span>
                </div>
              ))}
              <p className="field-note">הגעה לנקודה מוכרת סוגרת את התרגיל בהצלחה, גם בלי להגיע ליעד.</p>
            </div>
          )}
          {planningEnabled && (
            <div className="segment-summary">
              <strong>{segments.length} מקטעים</strong>
              <label className="toggle-row compact">
                <input type="checkbox" checked={selfMeasure} onChange={(event) => setSelfMeasure(event.target.checked)} />
                <span><strong>מדידה עצמאית</strong><small>המפה מפסיקה למסור מרחק ואזימוט; מדדו בסרגל וברשת.</small></span>
              </label>
              {segments.length === 0 ? <p>עדיין לא סומן {ROUTE}.</p> : segments.map((segment, index) => (
                <div className={segment.impassable ? 'segment-row impassable' : 'segment-row'} key={`${index}-${segment.distance}`}>
                  <span>מקטע {index + 1}</span>
                  <b>
                    {selfMeasure
                      ? <span className="segment-value">נמדד ידנית</span>
                      : (
                        <>
                          <span className="segment-value">מרחק <Meters value={segment.distance} /></span>
                          <span className="segment-value">טיפוס <Meters value={segment.ascent} /> · ירידה <Meters value={segment.descent} /></span>
                          <span className="segment-value"><Count value={segment.steps} /> צעדים · <Duration seconds={segment.seconds} /></span>
                        </>
                      )}
                    {!selfMeasure && revealAzimuths && <span className="segment-value">אזימוט מפה <Degrees value={segment.gridAzimuth} pad /></span>}
                    {segment.impassable && <span className="segment-value band-bad">מקטע לא עביר · שיפוע מרבי <Degrees value={segment.maxSlopeDegrees} /></span>}
                  </b>
                </div>
              ))}
              {segments.length > 0 && !selfMeasure && (
                <div className="segment-row totals">
                  <span>סיכום</span>
                  <b>
                    <span className="segment-value"><Meters value={totals.distance} /></span>
                    <span className="segment-value">טיפוס <Meters value={totals.ascent} /></span>
                    <span className="segment-value"><Count value={totals.steps} /> צעדים</span>
                    <span className="segment-value"><Duration seconds={totals.seconds} /></span>
                  </b>
                </div>
              )}
              {segments.length > 0 && (
                <div className="conversion-block">
                  <strong>אזימוט מפה ← אזימוט מגנטי</strong>
                  <p className="field-note">
                    מאזימוט מפה לאזימוט מצפן מפחיתים את הפרש הצפונים
                    ({declinationDegrees > 0 ? '+' : ''}<Degrees value={declinationDegrees} />); ממצפן למפה מוסיפים אותו.
                  </p>
                  <label className="toggle-row compact">
                    <input type="checkbox" checked={revealAzimuths} disabled={selfMeasure} onChange={(event) => setRevealAzimuths(event.target.checked)} />
                    <span><strong>הצגת האזימוטים המחושבים</strong><small>מדדו קודם בעצמכם — זו המיומנות הנמדדת.</small></span>
                  </label>
                  {revealAzimuths && !selfMeasure && segments.map((segment, index) => (
                    <div className="segment-row" key={`convert-${index}-${segment.distance}`}>
                      <span>מקטע {index + 1}</span>
                      <b>
                        <span className="segment-value"><Degrees value={segment.gridAzimuth} pad /></span>
                        <span className="segment-value">−<Degrees value={declinationDegrees} /></span>
                        <span className="segment-value">= <Degrees value={segment.magneticAzimuth} pad /></span>
                      </b>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </aside>
        <div className="map-canvas-wrap">
          <canvas
            ref={canvasRef}
            width={MAP_SIZE}
            height={MAP_SIZE}
            tabIndex={0}
            role="application"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={() => { dragRef.current = null; }}
            onContextMenu={handleContextMenu}
            onDoubleClick={(event) => {
              if (!planningEnabled) return;
              const rect = event.currentTarget.getBoundingClientRect();
              const sheet = screenToSheet(
                (event.clientX - rect.left) / rect.width * MAP_SIZE,
                (event.clientY - rect.top) / rect.height * MAP_SIZE,
                rotation,
              );
              insertAt(viewToWorld(sheet.x, sheet.y, view));
            }}
            onKeyDown={handleKeyDown}
            onWheel={(event) => changeZoom(event.deltaY < 0 ? 1 : -1)}
            aria-label={planningEnabled ? `מפה אינטראקטיבית לתכנון ${ROUTE}. חצים מזיזים סמן, Enter מוסיף נקודה, Backspace מוחק` : 'מפה אינטראקטיבית עם פרטי הזיהוי המסומנים'}
          />
          <span className="map-hint">
            {!planningEnabled
              ? 'סובבו את הגיליון עד שיתאים לשטח'
              : clickMode === 'plot-goal'
                ? `לחיצה משרטטת את היעד לפי הנ.צ. ${goalNiz ?? ''}`
                : clickMode === 'fix' ? 'לחיצה מסמנת את המיקום שאתם מעריכים' : `לחיצה מוסיפה ${ROUTE_POINT} · לחיצה כפולה מוסיפה באמצע מקטע`}
          </span>
          {planningEnabled && (
            <span className="map-cursor-readout">
              סמן מקלדת: <bdi>{nizToString(cursor)}</bdi> · <Count value={cursor.x} />/<Count value={cursor.z} />
            </span>
          )}
        </div>
      </div>
      <footer className="tool-panel-footer">
        <span>{footerNote}</span>
        <span className="map-cursor-niz">נ.צ. מרכז הגיליון: <bdi>{nizToString(centre)}</bdi></span>
        <button className="primary-button" type="button" onClick={onClose}>
          {planningEnabled ? SAVE_ROUTE_AND_EXIT_LABEL : FINISH_ORIENTATION_AND_EXIT_LABEL}
        </button>
      </footer>
      {cardImage && (
        <NavigationCard
          mission={mission}
          mapImage={cardImage}
          segments={segments}
          story=""
          declinationDegrees={declinationDegrees}
          planConditions={planConditions}
        />
      )}
    </div>
  );
}
