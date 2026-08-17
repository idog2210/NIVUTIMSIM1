import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AnchorConfirmation,
  AzimuthSight,
  DebriefData,
  IdentificationResult,
  LegMark,
  MissionConfig,
  MissionControls,
  MissionEvent,
  RouteCheckpoint,
  OrientationStop,
  PositionFix,
  ProgressState,
  ResectionFix,
  SuccessCondition,
  Telemetry,
  WorldPoint,
} from '../types';
import {
  ascentDescent,
  azimuthBetween,
  distanceBetween,
  gridToMagnetic,
  nizToString,
  pathLength,
  pathLength3D,
  smallestAngleDifference,
} from '../engine/coordinates';
import { analyzeSegmentAzimuths, meanAzimuthError } from '../engine/azimuthAnalysis';
import { analyzeDeviation, lateralFromRoute } from '../engine/deviation';
import { meanPacingErrorPercent } from '../engine/pacing';
import { blockedMessage, evaluatePlan, planApproved } from '../engine/planGate';
import { resectFromSights } from '../engine/resection';
import { INITIAL_HEADING_DEGREES } from '../engine/movement.config';
import { terrainHeight } from '../engine/terrain';
import { declinationDegrees, identificationTargets, plannedStart, reachRadius } from '../content/missions';
import { landmarks, findLandmark } from '../content/terrainFeatures';
import type { CompassUnits } from './CompassPanel';
import { CompassPanel } from './CompassPanel';
import { ConfirmDialog } from './ConfirmDialog';
import type { HudFeedback } from './Hud';
import { Hud } from './Hud';
import { KnowledgeLibrary } from './KnowledgeLibrary';
import type { MapClickMode, MapLayer } from './MapPanel';
import { MapPanel } from './MapPanel';
import { OnboardingGuide } from './OnboardingGuide';
import type { KnownAnchorOption, OrientationStopDraft } from './OrientationStopPanel';
import { OrientationStopPanel } from './OrientationStopPanel';
import { IdentificationChallenge, type IdentificationChoice } from './IdentificationChallenge';
import { confusableWith } from '../content/terrainFeatures';
import { PauseMenu } from './PauseMenu';
import { SettingsPanel } from './SettingsPanel';
import { StoryPanel } from './StoryPanel';
import { TerrainViewport } from './TerrainViewport';

type OpenTool = 'map' | 'compass' | 'story';

/**
 * הסטייה מהציר שמעליה מתחיל למדוד «כמה זמן לקח לחניך להודות שהוא לא יודע איפה
 * הוא» — המדד היחיד שמדריך באמת מסתכל עליו בתרגיל התאוששות.
 * ⚠️ 50 מ׳ הוא ערך מימוש שלא אומת מול חומר הקורס.
 */
export const LOST_DEVIATION_THRESHOLD_METERS = 50;

type SimulationShellProps = {
  mission: MissionConfig;
  progress: ProgressState;
  onProgressChange: (update: Partial<ProgressState>) => void;
  onFinish: (data: DebriefData) => void;
  onRestart: () => void;
  onAbort: () => void;
  /** תכנון שנשמר מניסיון קודם — «ניסיון חוזר עם אותו תכנון» */
  initialRoute?: WorldPoint[];
  initialStory?: string;
  initialAzimuths?: Record<number, string>;
};

export function SimulationShell({
  mission,
  progress,
  onProgressChange,
  onFinish,
  onRestart,
  onAbort,
  initialRoute,
  initialStory,
  initialAzimuths,
}: SimulationShellProps) {
  const targets = useMemo(() => identificationTargets(mission), [mission]);
  const declination = declinationDegrees(mission);
  /**
   * הנקודה שהמפה מציגה כזינוק. במשימת התאוששות היא **אינה** המיקום האמיתי,
   * ולכן כל התכנון מתחיל ממנה — וזה בדיוק מה שגורם לתבליט מסביב לא להתאים.
   */
  const mapStart = useMemo(() => plannedStart(mission), [mission]);

  const [guideOpen, setGuideOpen] = useState(!progress.guideSeen);
  /**
   * קבוצת הכלים הפתוחים ולא כלי יחיד. מפה ומצפן חייבים להיות פתוחים יחד: הנחת
   * המצפן על הגיליון, יישור קווי ההצפנה לצפון המפה וקריאת האזימוט היא הפעולה
   * הפיזית שהקורס מלמד.
   */
  const [openTools, setOpenTools] = useState<OpenTool[]>(progress.guideSeen ? ['map'] : []);
  const [started, setStarted] = useState(false);
  const [route, setRoute] = useState<WorldPoint[]>(initialRoute?.length ? [...initialRoute] : [{ ...mapStart }]);
  const [story, setStory] = useState(initialStory ?? '');
  const [azimuthInputs, setAzimuthInputs] = useState<Record<number, string>>(initialAzimuths ?? {});
  /** אומדן המרחק שהחניך מסר לכל מקטע — הנתון שהתחקיר משווה מולו */
  const [distanceEstimates, setDistanceEstimates] = useState<Record<number, string>>({});
  /** העוגן המאמת שהוצהר לכל מקטע בסיפור הדרך */
  const [anchors, setAnchors] = useState<Record<number, string>>({});
  const [startedAt] = useState(Date.now());
  const [mapRotation, setMapRotation] = useState(0);
  // הטבעת ויחידות המצפן חיות בשכבת המשימה, ולכן הן נשמרות בין פתיחות של הפאנל.
  const [bezel, setBezel] = useState(0);
  const [compassUnits, setCompassUnits] = useState<CompassUnits>('degrees');
  const [mapLayer, setMapLayer] = useState<MapLayer>('topographic');
  const [mapClickMode, setMapClickMode] = useState<MapClickMode>('route');
  const [orientationError, setOrientationError] = useState<number | null>(null);
  const [orientationCommits, setOrientationCommits] = useState(0);
  const [fixes, setFixes] = useState<PositionFix[]>([]);
  const [sights, setSights] = useState<AzimuthSight[]>([]);
  const [resections, setResections] = useState<ResectionFix[]>([]);
  const [orientationStops, setOrientationStops] = useState<OrientationStop[]>([]);
  const [legMarks, setLegMarks] = useState<LegMark[]>([]);
  const [anchorConfirmations, setAnchorConfirmations] = useState<AnchorConfirmation[]>([]);
  /**
   * נקודת הזיהוי שממתינה לאימות. כל עוד היא פתוחה, ההגעה **אינה** נרשמת: זה כל
   * ההבדל בין «עברתי ליד משהו» לבין «זיהיתי את הפרט שלי».
   */
  const [identifyPending, setIdentifyPending] = useState<RouteCheckpoint | null>(null);
  const [identificationChoices, setIdentificationChoices] = useState<IdentificationChoice[]>([]);
  const [identifiedCheckpoints, setIdentifiedCheckpoints] = useState<string[]>([]);
  const [plottedGoal, setPlottedGoal] = useState<WorldPoint | null>(null);
  const [mapOpenCount, setMapOpenCount] = useState(progress.guideSeen ? 1 : 0);
  const [mapOpenMs, setMapOpenMs] = useState(0);
  const [events, setEvents] = useState<MissionEvent[]>([]);
  /**
   * שכבת התרגול המודרך שנפתחת ברגע היציאה לשטח, בפעם הראשונה בלבד. היא אינה
   * חוסמת ואינה מקפיאה את המנוע — אחרת אי אפשר לבצע את מה שהיא מבקשת.
   */
  const [coachPending, setCoachPending] = useState(!progress.guideSeen);
  const [pauseMenuOpen, setPauseMenuOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [recoveryOpen, setRecoveryOpen] = useState(false);
  const [confirmFinish, setConfirmFinish] = useState(false);
  const [confirmExit, setConfirmExit] = useState(false);
  const [identifications, setIdentifications] = useState<IdentificationResult[]>(() =>
    targets.map((target) => ({ id: target.id, label: target.label, identified: false, attempts: 0, errorDegrees: null })),
  );
  const [activeTargetId, setActiveTargetId] = useState<string | null>(targets[0]?.id ?? null);
  const [feedback, setFeedback] = useState<HudFeedback | null>(null);
  const [telemetry, setTelemetry] = useState<Telemetry>({
    position: { ...mission.start }, heading: INITIAL_HEADING_DEGREES, lookYaw: 0, driftDegrees: 0,
    distanceWalked: 0, surfaceWalked: 0, steps: 0, elapsedSeconds: 0,
    distanceToGoal: reachRadius(mission) > 0 ? distanceBetween(mission.start, mission.goal) : null,
    isRunning: false, slopeBlocked: false, mouseLookActive: false,
    fatigue: 0, climbMeters: 0, localHour: mission.lighting.localHour,
  });

  const controlsRef = useRef<MissionControls | null>(null);
  const headingRef = useRef(INITIAL_HEADING_DEGREES);
  const rotationRef = useRef(0);
  const telemetryRef = useRef(telemetry);
  const openToolsRef = useRef<OpenTool[]>(openTools);
  const startedRef = useRef(started);
  const routeRef = useRef(route);
  const anchorsRef = useRef(anchors);
  const sightsRef = useRef(sights);
  const legMarksRef = useRef(legMarks);
  const mapOpenedAtRef = useRef<number | null>(progress.guideSeen ? Date.now() : null);
  const planningSecondsRef = useRef<number | null>(null);
  /** מתי הסטייה מהציר חצתה לראשונה את הסף — הבסיס למדד «זמן עד ההכרזה» */
  const deviationSinceRef = useRef<number | null>(null);
  rotationRef.current = mapRotation;
  openToolsRef.current = openTools;
  startedRef.current = started;
  telemetryRef.current = telemetry;
  routeRef.current = route;
  anchorsRef.current = anchors;
  sightsRef.current = sights;
  legMarksRef.current = legMarks;

  const planningEnabled = mission.movement !== 'static';
  const planConditions = useMemo(
    () => evaluatePlan({ mission, route, azimuthInputs, distanceEstimates, anchors }),
    [anchors, azimuthInputs, distanceEstimates, mission, route],
  );
  /**
   * שער המעבר לשטח. עד כה `started` נדלק בכל סגירת כלי, כך שדי היה בפתיחה
   * וסגירה של המצפן כדי שהמחוון יכריז «ניווט בשטח» בזמן שהציר עדיין ריק.
   */
  const canLeavePlanning = !planningEnabled || planApproved(planConditions);
  const goalNiz = mission.goalDeliveredAsNiz ? nizToString(mission.goal) : null;
  const goalRevealed = !mission.goalDeliveredAsNiz || plottedGoal !== null;

  /**
   * העולם קופא בשלב התכנון, בהדרכה, בתפריט ההשהיה ובנוהל עצירת ההתמצאות. בשטח,
   * כלי פתוח **אינו** מקפיא את הסימולציה — הוא רק מנטרל את מקשי התנועה.
   */
  const modalOpen = pauseMenuOpen || settingsOpen || confirmFinish || confirmExit || recoveryOpen;
  const paused = guideOpen || !started || modalOpen;
  const inputBlocked = paused || openTools.length > 0 || libraryOpen;
  // שכבת התרגול נפתחת רק בשטח, ורק במשימה שיש בה תנועה לתרגל.
  const coachOpen = coachPending && started && mission.movement !== 'static';

  const handleTelemetry = useCallback((value: Telemetry) => {
    headingRef.current = value.heading;
    telemetryRef.current = value;
    // מדידת «זמן מהסטייה ועד ההכרזה» מתחילה ברגע שהסטייה חוצה את הסף, ולא
    // ברגע שהחניך שם לב — זה בדיוק ההפרש שהתרגיל מודד.
    if (startedRef.current && routeRef.current.length > 1) {
      const lateral = lateralFromRoute(value.position, routeRef.current);
      if (lateral > LOST_DEVIATION_THRESHOLD_METERS) {
        if (deviationSinceRef.current === null) deviationSinceRef.current = value.elapsedSeconds;
      } else {
        deviationSinceRef.current = null;
      }
    }
    setTelemetry(value);
  }, []);

  const recordEvent = useCallback((event: MissionEvent) => {
    setEvents((current) => [...current, event]);
  }, []);

  const handleEngineEvent = useCallback((event: MissionEvent) => {
    recordEvent(event);
    if (event.kind === 'waypoint') {
      setFeedback({ tone: 'ok', text: `${event.label} · סטייה ${Math.round(event.offsetMeters ?? 0)} מ׳ מהתכנון` });
    } else if (event.kind === 'checkpoint') {
      const checkpoint = mission.checkpoints.find((item) => item.id === event.id);
      const candidates = checkpoint?.landmarkId ? confusableWith(checkpoint.landmarkId) : [];
      if (checkpoint && checkpoint.kind === 'identification' && candidates.length >= 1) {
        // פרט שיש לו דומים בגזרה אינו נרשם עד שהחניך מכריז נכון מי הוא.
        setIdentifyPending(checkpoint);
        setFeedback({ tone: 'info', text: `הגעתם לנקודת זיהוי — מי הפרט שלפניכם?` });
      } else {
        setFeedback({ tone: 'ok', text: `נקודת אימות: ${event.label}` });
      }
    } else if (event.kind === 'known-point') {
      setFeedback({ tone: 'ok', text: `הגעתם לנקודה מוכרת: ${event.label} — אפשר לסיים כאן` });
    } else if (event.kind === 'goal-near') {
      setFeedback({ tone: 'info', text: 'אתם בקרבת נקודת היעד — אמתו וסיימו' });
    }
  }, [mission.checkpoints, recordEvent]);

  /**
   * הכרעת שאלת אימות הזיהוי. בחירה שגויה נרשמת כאירוע נפרד ואינה סוגרת את
   * החלון — החניך חוזר להסתכל בשטח, וזה בדיוק התרגיל.
   */
  const resolveIdentification = useCallback((choice: IdentificationChoice) => {
    setIdentificationChoices((current) => [...current, choice]);
    if (choice.correct) {
      setIdentifiedCheckpoints((current) => (current.includes(choice.checkpointId) ? current : [...current, choice.checkpointId]));
      setIdentifyPending(null);
      setFeedback({ tone: 'ok', text: 'זיהוי נכון — הנקודה אושרה' });
      return;
    }
    recordEvent({
      kind: 'misidentification',
      t: telemetryRef.current?.elapsedSeconds ?? 0,
      distance: telemetryRef.current?.distanceWalked ?? 0,
      label: 'זיהוי שגוי בנקודת זיהוי',
      id: choice.checkpointId,
      offsetMeters: choice.errorMeters,
    });
    const errorMeters = Math.round(choice.errorMeters);
    setFeedback({ tone: 'error', text: `זה לא הפרט הזה — הפרט הנכון נמצא ${errorMeters} מ׳ משם` });
  }, [recordEvent]);

  /**
   * שגיאת ההצפנה נמדדת ברגע שהחניך סוגר את המפה ויוצא לשטח: זו הזווית בין
   * הכיוון שאליו הוא סובב את הגיליון לבין הכיוון שבו הוא באמת עומד.
   */
  const commitOrientation = useCallback(() => {
    setOrientationError(smallestAngleDifference(-rotationRef.current, headingRef.current));
    setOrientationCommits((value) => value + 1);
    recordEvent({
      kind: 'orientation-commit',
      t: telemetryRef.current.elapsedSeconds,
      distance: telemetryRef.current.distanceWalked,
      label: 'הצפנת מפה',
      offsetMeters: smallestAngleDifference(-rotationRef.current, headingRef.current),
    });
  }, [recordEvent]);

  const openTool = useCallback((tool: OpenTool) => {
    const current = openToolsRef.current;
    if (current.includes(tool)) return;
    if (tool === 'map') {
      mapOpenedAtRef.current = Date.now();
      setMapOpenCount((value) => value + 1);
    }
    const next = startedRef.current ? [...current, tool] : [tool];
    openToolsRef.current = next;
    setOpenTools(next);
  }, []);

  const closeTool = useCallback((tool: OpenTool) => {
    const current = openToolsRef.current;
    if (!current.includes(tool)) return;
    if (tool === 'map') {
      commitOrientation();
      if (mapOpenedAtRef.current !== null) {
        const openedAt = mapOpenedAtRef.current;
        setMapOpenMs((value) => value + (Date.now() - openedAt));
        mapOpenedAtRef.current = null;
      }
    }
    const next = current.filter((item) => item !== tool);
    openToolsRef.current = next;
    setOpenTools(next);
    // סגירת הכלי האחרון בשלב התכנון היא היציאה לשטח — אבל רק עם תכנון מאושר.
    if (!startedRef.current && next.length === 0) {
      if (planningEnabled && !planApproved(planConditions)) {
        setFeedback({ tone: 'error', text: `התכנון עדיין לא שלם — ${blockedMessage(planConditions)}` });
        return;
      }
      planningSecondsRef.current = Math.round((Date.now() - startedAt) / 1000);
      startedRef.current = true;
      setStarted(true);
    }
  }, [commitOrientation, planConditions, planningEnabled, startedAt]);

  const closeAllTools = useCallback(() => {
    [...openToolsRef.current].forEach((tool) => closeTool(tool));
  }, [closeTool]);

  const toggleTool = useCallback((tool: OpenTool) => {
    if (openToolsRef.current.includes(tool)) closeTool(tool); else openTool(tool);
  }, [closeTool, openTool]);

  const completeGuide = useCallback(() => {
    onProgressChange({ guideSeen: true });
    setGuideOpen(false);
    if (!startedRef.current) openTool('map');
  }, [onProgressChange, openTool]);

  // עטוף ב־useCallback כדי שיוכל להיכנס למערך התלויות של קיצורי המקלדת בלי
  // לרשום מאזין חדש בכל רינדור — הכלל exhaustive-deps נאכף כשגיאה.
  const showGuide = useCallback(() => {
    closeAllTools();
    setGuideOpen(true);
  }, [closeAllTools]);

  const declarePosition = useCallback((point: WorldPoint) => {
    const current = telemetryRef.current;
    const actual = { ...current.position };
    setFixes((existing) => [...existing, {
      declared: point,
      actual,
      errorMeters: distanceBetween(point, actual),
      atDistance: current.distanceWalked,
      t: Math.round(current.elapsedSeconds),
    }]);
    recordEvent({ kind: 'position-fix', t: current.elapsedSeconds, distance: current.distanceWalked, label: 'הערכת מיקום' });
    setFeedback({ tone: 'info', text: 'הערכת המיקום נשמרה. הדיוק שלה יוצג בתחקיר.' });
  }, [recordEvent]);

  /** שרטוט היעד מהנ.צ. שנמסר בתדריך — שער הכניסה של הניווט */
  const plotGoal = useCallback((point: WorldPoint) => {
    setPlottedGoal(point);
    setFeedback({ tone: 'info', text: 'היעד סומן. דיוק השרטוט יוצג בתחקיר.' });
  }, []);

  /* ------------------------------ מדידת אזימוט וחיתוך ------------------------------ */

  /**
   * מדידת אזימוט אל העוגן שהרטיקל מכוון אליו.
   *
   * הערך נרשם באזימוט **מגנטי** ומעוגל למעלה שלמה — זה מה שמצפן שדה מוסר. הערך
   * האמיתי נשמר לצידו אך אינו מוצג עד התחקיר.
   */
  const takeSight = useCallback(() => {
    const aim = controlsRef.current?.getLandmarkAim() ?? null;
    if (!aim) {
      setFeedback({ tone: 'error', text: 'הרטיקל אינו על עוגן מזוהה. כוונו אל מגדל, תורן או עמוד ונסו שוב.' });
      return;
    }
    const landmark = findLandmark(aim.targetId);
    if (!landmark) return;
    const current = telemetryRef.current;
    const from = { ...current.position };
    const trueGrid = azimuthBetween(from, landmark.position);
    const magnetic = Math.round(gridToMagnetic(trueGrid, declination));
    const sight: AzimuthSight = {
      landmarkId: landmark.id,
      landmarkLabel: landmark.label,
      magneticAzimuth: magnetic,
      trueGridAzimuth: trueGrid,
      from,
      rangeMeters: distanceBetween(from, landmark.position),
      t: Math.round(current.elapsedSeconds),
    };
    setSights((existing) => [...existing, sight]);
    recordEvent({
      kind: 'azimuth-sight',
      t: current.elapsedSeconds,
      distance: current.distanceWalked,
      label: `אזימוט אל ${landmark.label}: ${magnetic}°`,
      id: landmark.id,
    });
    setFeedback({ tone: 'ok', text: `${landmark.label} — אזימוט מגנטי ${magnetic}°. שרטטו את הקו האחורי במפה.` });
  }, [declination, recordEvent]);

  /**
   * החיתוך עצמו. המערכת אינה מגלה לחניך את מיקומו — היא מוסרת לו את **ההערכה
   * שנגזרה מהמדידות שלו** ואת גודל משולש השגיאה, ושומרת את הפער האמיתי לתחקיר.
   */
  const runResection = useCallback(() => {
    const current = telemetryRef.current;
    const positions: Record<string, WorldPoint> = {};
    landmarks.forEach((landmark) => { positions[landmark.id] = landmark.position; });
    const fix = resectFromSights(sightsRef.current, positions, declination, current.position, Math.round(current.elapsedSeconds));
    if (!fix) {
      setFeedback({ tone: 'error', text: 'נדרשות מדידות אל שני עוגנים שונים לפחות כדי לבצע חיתוך.' });
      return null;
    }
    setResections((existing) => [...existing, fix]);
    setFeedback({
      tone: 'info',
      text: fix.landmarkIds.length > 2
        ? `החיתוך שורטט. היקף משולש השגיאה: ${Math.round(fix.trianglePerimeterMeters)} מ׳. הדיוק מול המיקום האמיתי יוצג בתחקיר.`
        : 'החיתוך שורטט משני קווים. הוסיפו עוגן שלישי כדי לקבל משולש שגיאה.',
    });
    return fix;
  }, [declination]);

  /* --------------------------------- אישור מעבר בעוגן --------------------------------- */

  const currentSegment = useMemo(() => Math.min(legMarks.length, Math.max(0, route.length - 2)), [legMarks.length, route.length]);

  const confirmAnchor = useCallback(() => {
    const anchorId = anchorsRef.current[currentSegment];
    if (!anchorId) {
      setFeedback({ tone: 'error', text: `לא הצהרתם על עוגן צפוי למקטע ${currentSegment + 1}. פתחו את סיפור הדרך ובחרו אחד.` });
      return;
    }
    const landmark = findLandmark(anchorId);
    if (!landmark) return;
    const current = telemetryRef.current;
    setAnchorConfirmations((existing) => [...existing, {
      segmentIndex: currentSegment,
      anchorId,
      anchorLabel: landmark.label,
      position: { ...current.position },
      distanceMeters: distanceBetween(current.position, landmark.position),
      t: Math.round(current.elapsedSeconds),
    }]);
    recordEvent({
      kind: 'anchor-confirm',
      t: current.elapsedSeconds,
      distance: current.distanceWalked,
      label: `אישור מעבר: ${landmark.label}`,
      id: anchorId,
    });
    setFeedback({ tone: 'ok', text: `${landmark.label} אושר. הפער בפועל יוצג בתחקיר.` });
  }, [currentSegment, recordEvent]);

  /* ------------------------------------ סיום מקטע ------------------------------------ */

  const markLeg = useCallback(() => {
    const current = telemetryRef.current;
    const index = legMarksRef.current.length;
    // המרחק שנצעד במקטע הזה = המרחק המצטבר פחות כל מה שכבר נסגר במקטעים קודמים.
    const consumed = legMarksRef.current.reduce((sum, mark) => sum + mark.actualMeters, 0);
    const walkedSinceMark = current.distanceWalked - consumed;
    const estimateText = distanceEstimates[index];
    const estimated = estimateText !== undefined && estimateText.trim() !== '' ? Number(estimateText) : null;
    const plannedSegment = route.length > index + 1 ? distanceBetween(route[index], route[index + 1]) : null;
    const mark: LegMark = {
      index: index + 1,
      position: { ...current.position },
      estimatedMeters: estimated !== null && Number.isFinite(estimated) ? estimated : null,
      estimatedSteps: estimated !== null && Number.isFinite(estimated)
        ? Math.round((estimated / 100) * progress.stepsPer100m)
        : null,
      actualMeters: Math.max(0, walkedSinceMark),
      plannedMeters: plannedSegment,
      t: Math.round(current.elapsedSeconds),
    };
    setLegMarks((existing) => [...existing, mark]);
    recordEvent({
      kind: 'leg-mark',
      t: current.elapsedSeconds,
      distance: current.distanceWalked,
      label: `סיום מקטע ${mark.index}`,
      id: String(mark.index),
    });
    setFeedback({ tone: 'info', text: `מקטע ${mark.index} נסגר. הפער בין האומדן למרחק בפועל יוצג בתחקיר.` });
  }, [distanceEstimates, progress.stepsPer100m, recordEvent, route]);

  /* ------------------------------- נוהל איבוד התמצאות ------------------------------- */

  /**
   * מה החניך יכול להצהיר עליו כ«נקודה שזוהתה בוודאות» — רק דברים שהוא עצמו
   * אישר בשטח, ולא רשימת כל העוגנים בגזרה. אחרת הנוהל היה מחזיר לו מידע
   * שלא היה לו.
   */
  const knownAnchorOptions = useMemo<KnownAnchorOption[]>(() => {
    const options: KnownAnchorOption[] = [{
      id: 'start',
      label: mission.declaredStart ? 'נקודת הזינוק שבמפה' : 'נקודת הזינוק',
      position: mapStart,
      origin: 'הנקודה שממנה יצאתם לפי הגיליון',
    }];
    anchorConfirmations.forEach((confirmation) => {
      if (options.some((option) => option.id === confirmation.anchorId)) return;
      const landmark = findLandmark(confirmation.anchorId);
      if (landmark) options.push({ id: landmark.id, label: landmark.label, position: landmark.position, origin: `אושר במקטע ${confirmation.segmentIndex + 1}` });
    });
    events.filter((event) => event.kind === 'checkpoint').forEach((event) => {
      const checkpoint = mission.checkpoints.find((item) => item.id === event.id);
      if (checkpoint && !options.some((option) => option.id === checkpoint.id)) {
        options.push({ id: checkpoint.id, label: checkpoint.label, position: checkpoint.position, origin: 'נקודת אימות שעברתם לידה' });
      }
    });
    events.filter((event) => event.kind === 'known-point').forEach((event) => {
      const known = mission.knownPoints.find((item) => item.id === event.id);
      if (known && !options.some((option) => option.id === known.id)) {
        options.push({ id: known.id, label: known.label, position: known.position, origin: 'נקודה מוכרת שהגעתם אליה' });
      }
    });
    sights.forEach((sight) => {
      if (options.some((option) => option.id === sight.landmarkId)) return;
      const landmark = findLandmark(sight.landmarkId);
      if (landmark) options.push({ id: landmark.id, label: landmark.label, position: landmark.position, origin: `מדדתם אליו אזימוט בדקה ${Math.round(sight.t / 60)}` });
    });
    return options;
  }, [anchorConfirmations, events, mapStart, mission.checkpoints, mission.declaredStart, mission.knownPoints, sights]);

  const declareLost = useCallback(() => {
    if (!startedRef.current) return;
    closeAllTools();
    recordEvent({
      kind: 'lost-declared',
      t: telemetryRef.current.elapsedSeconds,
      distance: telemetryRef.current.distanceWalked,
      label: 'הכרזה על איבוד התמצאות',
    });
    setRecoveryOpen(true);
  }, [closeAllTools, recordEvent]);

  const completeRecovery = useCallback((draft: OrientationStopDraft) => {
    const current = telemetryRef.current;
    const option = knownAnchorOptions.find((item) => item.id === draft.lastKnownId);
    const correct = option ? gridToMagnetic(azimuthBetween(current.position, option.position), declination) : 0;
    setOrientationStops((existing) => [...existing, {
      t: Math.round(current.elapsedSeconds),
      distance: current.distanceWalked,
      position: { ...current.position },
      lastKnownId: draft.lastKnownId,
      lastKnownLabel: draft.lastKnownLabel,
      estimatedMetersSince: draft.estimatedMetersSince,
      actualMetersSince: option ? distanceBetween(current.position, option.position) : 0,
      backAzimuth: draft.backAzimuth,
      correctBackAzimuth: correct,
      secondsFromDeviation: deviationSinceRef.current === null
        ? null
        : Math.round(current.elapsedSeconds - deviationSinceRef.current),
    }]);
    recordEvent({
      kind: 'lost-resolved',
      t: current.elapsedSeconds,
      distance: current.distanceWalked,
      label: `נוהל התאוששות הושלם · אזימוט חוזר ${draft.backAzimuth}°`,
    });
    setRecoveryOpen(false);
    setFeedback({ tone: 'info', text: `לכו על ${draft.backAzimuth}° עד ${draft.lastKnownLabel}. אל תתקנו כיוון באמצע.` });
  }, [declination, knownAnchorOptions, recordEvent]);

  const identify = useCallback(() => {
    if (!targets.length || !activeTargetId) return;
    const target = targets.find((item) => item.id === activeTargetId);
    if (!target) return;
    const current = identifications.find((item) => item.id === activeTargetId);
    if (current?.identified) {
      setFeedback({ tone: 'info', text: `${target.label} כבר זוהה. בחרו פרט אחר ברשימה.` });
      return;
    }
    const aim = controlsRef.current?.getAim() ?? null;
    const correct = aim?.targetId === activeTargetId;
    setIdentifications((items) => items.map((item) => item.id !== activeTargetId ? item : {
      ...item,
      identified: correct,
      attempts: item.attempts + 1,
      errorDegrees: correct && aim ? aim.offsetDegrees : item.errorDegrees,
    }));
    if (correct) {
      setFeedback({ tone: 'ok', text: `זוהה: ${target.label}` });
      const next = targets.find((item) => item.id !== activeTargetId && !identifications.find((row) => row.id === item.id)?.identified);
      setActiveTargetId(next?.id ?? null);
    } else {
      setFeedback({ tone: 'error', text: `הרטיקל אינו על ${target.label}. חזרו למפה, מדדו את הכיוון אל הפרט וכוונו שוב.` });
    }
  }, [activeTargetId, identifications, targets]);

  useEffect(() => {
    if (!feedback) return;
    const timer = window.setTimeout(() => setFeedback(null), 4200);
    return () => window.clearTimeout(timer);
  }, [feedback]);

  // הציר מגיע למנוע, ולכן ההגעה לנקודות נבדקת בזמן אמת ולא רק בסיום.
  useEffect(() => { controlsRef.current?.setPlannedRoute(route); }, [route]);

  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
      if (modalOpen && event.code !== 'Escape') return;
      // כלי פתוח: M/C/N שייכים ללוח ולא להחלפת כלי.
      const insideDialog = event.target instanceof HTMLElement && event.target.closest('[role="dialog"],[role="alertdialog"]');
      if (!insideDialog && !modalOpen) {
        if (event.code === 'KeyM') toggleTool('map');
        if (event.code === 'KeyC') toggleTool('compass');
        if (event.code === 'KeyN') toggleTool('story');
      }
      if (event.code === 'KeyH' && !modalOpen) {
        event.preventDefault();
        showGuide();
      }
      if (event.code === 'KeyK' && !modalOpen) {
        event.preventDefault();
        setLibraryOpen((value) => !value);
      }
      const inField = !guideOpen && !modalOpen && !libraryOpen && openToolsRef.current.length === 0;
      if (event.code === 'KeyF' && inField) {
        event.preventDefault();
        identify();
      }
      if (event.code === 'KeyT' && inField && startedRef.current) {
        event.preventDefault();
        takeSight();
      }
      if (event.code === 'KeyB' && inField && startedRef.current && planningEnabled) {
        event.preventDefault();
        confirmAnchor();
      }
      if (event.code === 'KeyG' && inField && startedRef.current && planningEnabled) {
        event.preventDefault();
        markLeg();
      }
      if (event.code === 'KeyL' && inField && startedRef.current) {
        event.preventDefault();
        declareLost();
      }
      if (event.code.startsWith('Digit') && targets.length && !modalOpen) {
        const index = Number(event.code.slice(5)) - 1;
        if (index >= 0 && index < targets.length) setActiveTargetId(targets[index].id);
      }
      if (event.code === 'Escape') {
        if (confirmFinish) setConfirmFinish(false);
        else if (confirmExit) setConfirmExit(false);
        else if (settingsOpen) setSettingsOpen(false);
        else if (recoveryOpen) setRecoveryOpen(false);
        else if (libraryOpen) setLibraryOpen(false);
        else if (pauseMenuOpen) setPauseMenuOpen(false);
        else if (guideOpen) completeGuide();
        // Esc סוגר את הכלי שנפתח אחרון, כדי שאפשר יהיה לסגור מצפן מעל מפה פתוחה.
        else if (openToolsRef.current.length) closeTool(openToolsRef.current[openToolsRef.current.length - 1]);
        // ה־Esc הראשון משחרר את נעילת העכבר; רק השני פותח את תפריט ההשהיה.
        else if (startedRef.current && !telemetryRef.current.mouseLookActive) setPauseMenuOpen(true);
      }
    };
    window.addEventListener('keydown', handleShortcut);
    return () => window.removeEventListener('keydown', handleShortcut);
  }, [closeTool, completeGuide, confirmAnchor, confirmExit, confirmFinish, declareLost, guideOpen, identify, libraryOpen,
    markLeg, modalOpen, pauseMenuOpen, planningEnabled, recoveryOpen, settingsOpen, showGuide, takeSight, targets, toggleTool]);

  const finishMission = () => {
    const executedPath = controlsRef.current?.getPath() ?? [{ ...mission.start, t: 0, heading: INITIAL_HEADING_DEGREES, pitch: 0 }];
    const distanceToGoal = distanceBetween(telemetry.position, mission.goal);
    const straightLineGridAzimuth = azimuthBetween(mapStart, mission.goal);
    const segmentAzimuths = analyzeSegmentAzimuths(route, executedPath, azimuthInputs, declination);
    const meanError = meanAzimuthError(segmentAzimuths);
    const criteria = mission.successCriteria;
    const knownReached = controlsRef.current?.getKnownPointsReached() ?? [];

    /**
     * ההצלחה נבדקת מול **כל** תנאי ההצלחה של המשימה ולא רק מול `distanceToGoal`.
     * זה מה שהופך תרגיל התאוששות לתרגיל: חזרה לנקודה מוכרת היא הצלחה מלאה.
     */
    let metCondition: SuccessCondition | null = null;
    let success = false;
    if (criteria.kind === 'reach-point') {
      const reachedGoal = distanceToGoal <= criteria.successRadius
        && (!criteria.azimuthGraded || (meanError !== null && meanError <= criteria.azimuthToleranceDegrees));
      const reachedKnown = mission.successConditions.includes('knownPoint') && knownReached.length > 0;
      const returnedToStart = mission.successConditions.includes('startReturn')
        && distanceBetween(telemetry.position, mission.start) <= criteria.successRadius;
      if (mission.successConditions.includes('goal') && reachedGoal) metCondition = 'goal';
      else if (reachedKnown) metCondition = 'knownPoint';
      else if (returnedToStart) metCondition = 'startReturn';
      success = metCondition !== null;
    } else {
      success = identifications.filter((item) => item.identified).length >= criteria.requiredIdentifications
        && orientationError !== null
        && orientationError <= criteria.maxOrientationErrorDegrees;
      metCondition = success ? 'goal' : null;
    }

    const openMs = mapOpenMs + (mapOpenedAtRef.current === null ? 0 : Date.now() - mapOpenedAtRef.current);
    const relief = ascentDescent(route, terrainHeight);
    onFinish({
      finishedAt: Date.now(),
      success,
      distanceToGoal,
      distanceWalked: telemetry.distanceWalked,
      plannedDistance: pathLength(route),
      // משך התנועה משעון המנוע: חמש דקות תכנון אינן מוסיפות שנייה אחת.
      elapsedSeconds: Math.round(telemetry.elapsedSeconds),
      movingSeconds: Math.round(telemetry.elapsedSeconds),
      planningSeconds: planningSecondsRef.current ?? Math.round((Date.now() - startedAt) / 1000),
      surfaceDistanceWalked: telemetry.surfaceWalked,
      plannedSurfaceDistance: pathLength3D(route, terrainHeight),
      plannedAscent: relief.ascent,
      plannedDescent: relief.descent,
      steps: telemetry.steps,
      segmentAzimuths,
      meanAzimuthError: meanError,
      straightLineGridAzimuth,
      declinationDegrees: declination,
      orientationError,
      orientationCommits,
      identifications: targets.length ? identifications : null,
      fixes,
      mapOpenCount,
      mapOpenSeconds: Math.round(openMs / 1000),
      driftDegrees: telemetry.driftDegrees,
      /*
       * נקודת זיהוי נספרת רק אחרי הכרזה נכונה. בלי הסינון הזה מספיק לעבור ליד
       * הפרט הדומה כדי ש«נקודת האימות» תיזקף לזכות החניך.
       */
      checkpointsPassed: (controlsRef.current?.getCheckpointsPassed() ?? []).filter((id) => {
        const checkpoint = mission.checkpoints.find((item) => item.id === id);
        if (!checkpoint || checkpoint.kind !== 'identification') return true;
        if (!checkpoint.landmarkId || confusableWith(checkpoint.landmarkId).length === 0) return true;
        return identifiedCheckpoints.includes(id);
      }),
      executedPath,
      plannedRoute: route,
      story,
      events,
      deviation: analyzeDeviation(route, executedPath, events),
      routeChanges: events.filter((event) => event.kind === 'route-change').length,
      storyChanges: events.filter((event) => event.kind === 'story-change').length,
      impassableAttempts: events.filter((event) => event.kind === 'slope-blocked').length,
      nizPlotErrorMeters: plottedGoal ? distanceBetween(plottedGoal, mission.goal) : null,
      goalNiz,
      sights,
      resections,
      orientationStops,
      legMarks,
      anchorConfirmations,
      identificationChoices,
      plannedAnchors: { ...anchors },
      meanPacingErrorPercent: meanPacingErrorPercent(legMarks),
      climbMeters: telemetry.climbMeters,
      finalFatigue: telemetry.fatigue,
      metCondition,
    });
  };

  const addRoutePoint = (point: WorldPoint) => {
    setRoute((current) => [...current, point]);
    if (startedRef.current) {
      recordEvent({ kind: 'route-change', t: telemetryRef.current.elapsedSeconds, distance: telemetryRef.current.distanceWalked, label: 'עדכון ציר' });
    }
  };

  const changeStory = (value: string) => {
    setStory((current) => {
      if (startedRef.current && current !== value) {
        recordEvent({ kind: 'story-change', t: telemetryRef.current.elapsedSeconds, distance: telemetryRef.current.distanceWalked, label: 'עדכון סיפור דרך' });
      }
      return value;
    });
  };

  const identifiedIds = useMemo(
    () => identifications.filter((item) => item.identified).map((item) => item.id),
    [identifications],
  );

  const lastFix = fixes.length ? fixes[fixes.length - 1] : null;
  const lastResection = resections.length ? resections[resections.length - 1] : null;
  const docked = started;
  const phaseIndex = started ? 1 : 0;

  const panels = useMemo(() => {
    const items: React.ReactNode[] = [];
    if (openTools.includes('map')) items.push(
      <MapPanel
        key="map"
        docked={docked}
        mission={mission}
        route={route}
        playerX={telemetry.position.x}
        playerZ={telemetry.position.z}
        heading={telemetry.heading}
        rotation={mapRotation}
        layer={mapLayer}
        clickMode={mapClickMode}
        targets={targets}
        identifiedIds={identifiedIds}
        planningEnabled={planningEnabled}
        declinationDegrees={declination}
        lastFix={lastFix}
        goalNiz={goalNiz}
        plottedGoal={plottedGoal}
        goalRevealed={goalRevealed}
        stepsPer100m={progress.stepsPer100m}
        planConditions={planConditions}
        sights={sights}
        resection={lastResection}
        onResect={runResection}
        onRotationChange={setMapRotation}
        onLayerChange={setMapLayer}
        onClickModeChange={setMapClickMode}
        onAddPoint={addRoutePoint}
        onRouteChange={setRoute}
        onDeclarePosition={declarePosition}
        onPlotGoal={plotGoal}
        onClear={() => setRoute([{ ...mapStart }])}
        onClose={() => closeTool('map')}
      />,
    );
    if (openTools.includes('compass')) items.push(
      <CompassPanel key="compass" docked={docked} heading={telemetry.heading}
        declinationDegrees={declination} bezel={bezel} units={compassUnits}
        // במשימה שבה האזימוט מדורג, המכשיר הוא מה שנמדד — לא הקריאה שעל המסך.
        showDigitalReadout={!(mission.successCriteria.kind === 'reach-point' && mission.successCriteria.azimuthGraded)}
        sights={sights}
        onBezelChange={setBezel} onUnitsChange={setCompassUnits}
        onClose={() => closeTool('compass')} />,
    );
    if (openTools.includes('story')) items.push(
      <StoryPanel key="story" docked={docked} story={story} route={route} checkpoints={mission.checkpoints}
        azimuthInputs={azimuthInputs} distanceEstimates={distanceEstimates} anchors={anchors}
        declinationDegrees={declination} stepsPer100m={progress.stepsPer100m}
        planConditions={planConditions}
        onStoryChange={changeStory}
        onAzimuthChange={(segment, value) => setAzimuthInputs((current) => ({ ...current, [segment]: value }))}
        onDistanceEstimateChange={(segment, value) => setDistanceEstimates((current) => ({ ...current, [segment]: value }))}
        onAnchorChange={(segment, value) => setAnchors((current) => ({ ...current, [segment]: value }))}
        onClose={() => closeTool('story')} />,
    );
    return items;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anchors, azimuthInputs, bezel, compassUnits, closeTool, declarePosition, distanceEstimates, docked, goalNiz, goalRevealed,
    identifiedIds, lastFix, lastResection, mapClickMode, mapLayer, mapRotation, mapStart, mission, openTools, planConditions,
    planningEnabled, plottedGoal, progress.stepsPer100m, route, runResection, sights, story, targets,
    telemetry.heading, telemetry.position.x, telemetry.position.z]);

  return (
    <main className="simulation-screen">
      <TerrainViewport mission={mission} mode="play" paused={paused} inputBlocked={inputBlocked}
        settings={progress} plannedRoute={route}
        onTelemetry={handleTelemetry} onEvent={handleEngineEvent}
        onControlsReady={(controls) => { controlsRef.current = controls; controls?.setPlannedRoute(routeRef.current); }} />
      <Hud mission={mission} telemetry={telemetry} started={started} phaseIndex={phaseIndex} targets={targets}
        identifications={identifications} activeTargetId={activeTargetId} feedback={feedback}
        canLeavePlanning={canLeavePlanning} goalNiz={goalNiz} planConditions={planConditions}
        currentSegment={currentSegment} legMarks={legMarks} sightCount={sights.length}
        onSelectTarget={setActiveTargetId}
        onOpenMap={() => toggleTool('map')} onOpenCompass={() => toggleTool('compass')}
        onOpenStory={() => toggleTool('story')} onShowHelp={showGuide}
        onOpenLibrary={() => setLibraryOpen(true)}
        onTakeSight={takeSight} onMarkLeg={markLeg} onConfirmAnchor={confirmAnchor} onDeclareLost={declareLost}
        onExitToField={() => closeAllTools()}
        onPause={() => setPauseMenuOpen(true)}
        onFinish={() => setConfirmFinish(true)} />
      {/* שלב התכנון: מסך מלא ועולם קפוא. שלב הניווט: לוחות מוצמדים והשטח נראה
          ברציפות מאחוריהם — בלי scrim אטום, בלי backdrop-filter ובלי aria-modal. */}
      {panels.length > 0 && (
        docked
          ? <div className="tool-dock-layer">{panels}</div>
          : <div className="tool-overlay">{panels}</div>
      )}
      {guideOpen && (
        <OnboardingGuide
          mission={mission}
          mode="briefing"
          hasStarted={started}
          telemetry={telemetry}
          routePoints={route.length}
          onComplete={completeGuide}
        />
      )}
      {!guideOpen && coachOpen && (
        <OnboardingGuide
          mission={mission}
          mode="coaching"
          hasStarted={started}
          telemetry={telemetry}
          routePoints={route.length}
          onComplete={() => setCoachPending(false)}
        />
      )}
      {libraryOpen && <KnowledgeLibrary onClose={() => setLibraryOpen(false)} />}
      {identifyPending && (
        <IdentificationChallenge checkpoint={identifyPending} onResolve={resolveIdentification} />
      )}
      {recoveryOpen && (
        <OrientationStopPanel
          options={knownAnchorOptions}
          onCancel={() => setRecoveryOpen(false)}
          onComplete={completeRecovery}
        />
      )}
      {pauseMenuOpen && !settingsOpen && !confirmExit && (
        <PauseMenu
          onResume={() => setPauseMenuOpen(false)}
          onRestart={onRestart}
          onSettings={() => setSettingsOpen(true)}
          onExit={() => setConfirmExit(true)}
        />
      )}
      {settingsOpen && (
        <SettingsPanel progress={progress} onChange={onProgressChange} onClose={() => setSettingsOpen(false)} />
      )}
      {confirmFinish && (
        <ConfirmDialog
          title="לסיים את הניווט כאן?"
          body="התחקיר ייפתח ולא ניתן לחזור לניסיון הזה."
          confirmLabel="סיום"
          tone="destructive"
          onConfirm={() => { setConfirmFinish(false); finishMission(); }}
          onCancel={() => setConfirmFinish(false)}
        />
      )}
      {confirmExit && (
        <ConfirmDialog
          title="לצאת לאקדמיה?"
          body="הניסיון הנוכחי ייספר בהיסטוריה כניסיון שננטש, ולא ייפתח עבורו תחקיר."
          confirmLabel="יציאה"
          tone="destructive"
          onConfirm={onAbort}
          onCancel={() => setConfirmExit(false)}
        />
      )}
    </main>
  );
}
