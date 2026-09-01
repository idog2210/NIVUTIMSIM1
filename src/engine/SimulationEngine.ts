import * as THREE from 'three';
import type { AimState, PathSample, WorldPoint } from '../types';
import { FieldAudio, audioChannelsFor } from './audio/FieldAudio';
import { InputController } from './input/InputController';
import { BASE_FOV_DEGREES, INITIAL_HEADING_DEGREES, MAX_FRAME_DELTA_SECONDS, MOUSE_SENSITIVITY, TURN_RATE_DEG_PER_SECOND } from './movement.config';
import { CameraRig } from './render/CameraRig';
import { RenderPipeline } from './render/RenderPipeline';
import { QUALITY_LEVELS, QualityController } from './render/QualityController';
import { AimResolver } from './sim/AimResolver';
import { MissionEventTracker } from './sim/MissionEvents';
import { PathRecorder } from './sim/PathRecorder';
import { createPlayerState, type PlayerOptions, type PlayerState } from './sim/PlayerController';
import { StepLoop } from './sim/StepLoop';
import { ReplayController } from './sim/ReplayController';
import { TelemetryEmitter } from './sim/TelemetryEmitter';
import { worldProbe } from './sim/worldProbe';
import { DisposalRegistry, TextureCache, buildWorld, PREVIEW_DENSITY, type WorldQuality } from './world';
import type { EngineOptions, EngineSettings } from './sim/engineOptions';

export type { EngineOptions, EngineSettings } from './sim/engineOptions';
import { buildGhostRoutes } from './world/ghostRoute';
import { ReviewCamera } from './sim/ReviewCamera';

/** קצב הרינדור בזמן השהיה או כשהחלון מוסתר, במילישניות בין פריימים */
const IDLE_FRAME_INTERVAL_MS = 100;

/** מישור החיתוך הקרוב, במטרים. ‎0.35‎ מרחיק את ה־z־fighting מרצועות השביל. */
const CAMERA_NEAR_METERS = 0.35;

/**
 * מישור החיתוך הרחוק, במטרים.
 *
 * עוטף את חצאית השטח (רדיוס 5,600) ואת כיפת השמיים (7,200) גם כשהחניך עומד
 * בקצה הנגדי של גזרה בת 3 ק״מ — 7,200 + 2,121 = 9,321, ועוד שוליים.
 */
const CAMERA_FAR_METERS = 9600;

/**
 * מתזמר בלבד: בונה את שרשרת הרינדור, את העולם, את הקלט ואת מודל התנועה, ומריץ
 * לולאה בצעד זמן קבוע. אין כאן בניית עולם, אין קריאת מקשים ואין חישובי תנועה —
 * כל אחד מהם יושב במודול משלו ונבדק בנפרד.
 */
export class SimulationEngine {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(BASE_FOV_DEGREES, 1, CAMERA_NEAR_METERS, CAMERA_FAR_METERS);
  private readonly clock = new THREE.Clock();
  private readonly registry = new DisposalRegistry();
  private readonly pipeline: RenderPipeline;
  private readonly rig: CameraRig;
  private readonly input: InputController;
  private readonly aim: AimResolver;
  private readonly telemetry: TelemetryEmitter;
  private readonly events: MissionEventTracker;
  private readonly recorder: PathRecorder;
  private readonly loop = new StepLoop();
  private readonly audio: FieldAudio;
  private readonly quality: QualityController;
  private readonly onGamepadAction?: (action: 'map' | 'compass' | 'story') => void;
  private readonly review: ReviewCamera | null;
  private readonly replay: ReplayController | null;
  private readonly resizeObserver: ResizeObserver;
  private readonly frameUpdates: ((cameraPosition: THREE.Vector3) => void)[] = [];
  private readonly mode: 'preview' | 'play' | 'replay';
  private readonly onContextStateChange?: (state: 'lost' | 'restored') => void;
  private playerOptions: PlayerOptions;
  private player: PlayerState;
  private stepsPer100m: number;
  private turnRate: number;
  private frameId = 0;
  private paused = false;
  private lastRenderAt = 0;

  constructor(options: EngineOptions) {
    this.mode = options.mode;
    this.stepsPer100m = options.stepsPer100m;
    this.turnRate = options.turnRate ?? TURN_RATE_DEG_PER_SECOND;
    this.onContextStateChange = options.onContextStateChange;
    this.onGamepadAction = options.onGamepadAction;
    this.audio = new FieldAudio(audioChannelsFor(options.audioVolume ?? 0.7), options.audioMuted ?? false);
    this.player = createPlayerState({ ...options.mission.start }, INITIAL_HEADING_DEGREES);
    this.recorder = new PathRecorder(options.mission.start, INITIAL_HEADING_DEGREES, this.player.pitch);
    this.replay = options.mode === 'replay' ? new ReplayController(options.replayPath ?? []) : null;

    const requestedLevel = options.qualityLevel ?? 'auto';
    this.quality = new QualityController(requestedLevel, (settings, level) => {
      this.pipeline.applyQuality(settings);
      options.onQualityChange?.(level);
    });
    const quality: WorldQuality = options.quality ?? (options.mode === 'play' ? 'full' : 'preview');
    this.pipeline = new RenderPipeline({
      canvas: options.canvas,
      scene: this.scene,
      camera: this.camera,
      usePostProcessing: quality === 'full',
      graphicsProfile: options.graphicsProfile ?? 'quality',
      biome: options.mission.biome,
      onContextLost: () => { this.paused = true; this.onContextStateChange?.('lost'); },
      onContextRestored: () => { this.paused = false; this.lastRenderAt = 0; this.onContextStateChange?.('restored'); },
    });

    // צפיפות הצמחייה נקבעת **בזמן הבנייה** לפי רמת האיכות ההתחלתית: שינוי צפיפות
    // בזמן ריצה היה מחייב בנייה מחדש של כל ה־InstancedMesh והיה נראה כקפיצה.
    const densityScale = (quality === 'preview' ? PREVIEW_DENSITY : 1)
      * QUALITY_LEVELS[this.quality.currentLevel].vegetationDensity;
    const overlays = buildWorld({
      scene: this.scene,
      camera: this.camera,
      renderer: this.pipeline.renderer,
      mission: options.mission,
      quality,
      registry: this.registry,
      textures: new TextureCache(Math.min(16, this.pipeline.renderer.capabilities.getMaxAnisotropy()), this.registry),
      scaledCount: (full) => Math.max(1, Math.round(full * densityScale)),
      onFrame: (update) => this.frameUpdates.push(update),
      onProgress: (fraction) => options.onLoadingProgress?.(fraction),
    });
    this.review = overlays && options.mode === 'play' ? new ReviewCamera(this.camera, overlays) : null;
    if (options.mode === 'replay') {
      buildGhostRoutes(this.scene, this.registry, options.plannedRoute ?? [], options.replayPath ?? []);
    }

    this.rig = new CameraRig(this.camera, options.reducedMotion);
    this.rig.setBaseFov(options.fieldOfView ?? BASE_FOV_DEGREES);
    this.aim = new AimResolver(options.mission);
    this.telemetry = new TelemetryEmitter(options.mission, (value) => options.onTelemetry?.(value));
    this.events = new MissionEventTracker(options.mission, (event) => options.onEvent?.(event));
    if (options.plannedRoute) this.events.setPlannedRoute(options.plannedRoute);
    this.input = new InputController({
      canvas: options.canvas,
      interactive: options.mode === 'play',
      onPointerLockChange: () => this.telemetry.publish(performance.now(), this.player, this.flags(), true),
      onVisibilityChange: () => { if (!document.hidden) this.lastRenderAt = 0; },
      onUserGesture: () => this.audio.unlock(),
      onGamepadChange: (connected) => options.onGamepadChange?.(connected),
    });
    this.pipeline.applyQuality(QUALITY_LEVELS[this.quality.currentLevel]);
    this.input.setSensitivity(options.mouseSensitivity ?? MOUSE_SENSITIVITY);
    this.input.setInvertY(options.invertY ?? false);
    this.playerOptions = {
      movementLocked: options.mode === 'play' && options.mission.movement === 'static',
      driftEnabled: options.mode === 'play' && options.mission.movement === 'free',
      stepsPer100m: this.stepsPer100m,
      turnRateDegPerSecond: this.turnRate,
      loadKg: options.mission.load.loadKg,
    };

    this.resizeObserver = new ResizeObserver(() => this.pipeline.resize());
    this.resizeObserver.observe(options.canvas);
    this.pipeline.resize();
    this.animate();
  }

  private flags() {
    return { running: this.input.hasMovementInput && this.input.getInputState().running, mouseLookActive: this.input.isMouseLookActive };
  }

  /**
   * צעד זמן קבוע: הפיזיקה רצה במנות של 1/120 שנייה והרינדור פעם אחת לפריים,
   * כך שאותה סדרת קלט מייצרת אותו מסלול ואותה החלטת עבירות בכל קצב פריימים.
   */
  private simulate(frameDelta: number) {
    // דגימת הבקר היא polling ולכן היא חייבת לשבת בלולאה ולא במאזין.
    this.input.applyGamepadLook(frameDelta);
    this.input.takeGamepadActions().forEach((action) => this.onGamepadAction?.(action));
    const input = this.input.getInputState();
    const look = this.input.takeLookDelta();
    if (look.yaw !== 0 || look.pitch !== 0) {
      // העכבר מסובב את ציר ההליכה ישירות בכל מצב — בדיוק כמו בסימולטור השטח.
      // במשימה סטטית זו כבר הייתה ההתנהגות; במשימה חופשית זה מחליף את פיצול
      // הראש/גוף הקודם (lookYaw), שבו A/D סובבו את הגוף והעכבר רק את הראש.
      this.player.heading = (this.player.heading + look.yaw + 360) % 360;
      this.player.pitch = this.input.clampPitch(this.player.pitch + look.pitch);
    }
    const wasBlocked = this.player.slopeBlocked;
    this.player = this.loop.advance(frameDelta, this.player, input, worldProbe, this.playerOptions, this.recorder, this.events);
    this.rig.update(this.player, frameDelta, input.running, Math.abs(input.forward) > 0);
    // הצליל נגזר מ**מרחק** ומאותו `stepMeters` שממנו נגזרים גם הנדנוד וגם המונה.
    this.audio.update(this.player.distanceWalked, this.stepsPer100m, this.player.position ? 0.4 : 0);
    if (this.player.slopeBlocked && !wasBlocked) this.audio.cue('blocked');
  }

  private animate = () => {
    this.frameId = requestAnimationFrame(this.animate);
    const delta = Math.min(this.clock.getDelta(), MAX_FRAME_DELTA_SECONDS);
    const now = performance.now();
    if (this.mode === 'play') this.quality.update(delta);
    if (this.review) this.review.update(delta);
    else if (this.mode === 'preview') this.rig.updatePreview(this.clock.elapsedTime);
    else if (this.mode === 'replay') this.updateReplay(delta);
    else if (!this.paused) this.simulate(delta);
    this.telemetry.publish(now, this.player, this.flags());
    this.frameUpdates.forEach((update) => update(this.camera.position));
    // מאחורי חלון מודאלי אטום, או כשהחלון מוסתר, אין למי לצייר.
    if ((this.paused || document.hidden) && now - this.lastRenderAt < IDLE_FRAME_INTERVAL_MS) return;
    this.lastRenderAt = now;
    this.pipeline.render();
  };

  private updateReplay(delta: number) {
    if (!this.replay) return;
    this.replay.applyTo(this.player, delta);
    this.rig.update(this.player, delta, false, false);
  }

  getAim(): AimState | null {
    if (this.mode !== 'play' || this.paused) return null;
    return this.aim.resolve(this.camera.position, this.rig.forward);
  }

  /** העוגן שהרטיקל מכוון אליו כרגע — מקור מדידת האזימוט */
  getLandmarkAim(): AimState | null {
    if (this.mode !== 'play' || this.paused) return null;
    return this.aim.resolveLandmark(this.camera.position, this.rig.forward);
  }

  getPath(): PathSample[] {
    return this.recorder.snapshot();
  }

  getCheckpointsPassed() {
    return this.events.checkpointsPassed;
  }

  getKnownPointsReached() {
    return this.events.knownPointsReached;
  }

  getReplay() {
    return this.replay;
  }

  setPlannedRoute(points: WorldPoint[]) {
    this.events.setPlannedRoute(points);
  }

  setInputBlocked(blocked: boolean) {
    this.input.setBlocked(blocked);
  }

  setPaused(paused: boolean) {
    this.paused = paused;
    this.input.setPaused(paused);
    if (paused) {
      this.player.velocityX = 0;
      this.player.velocityZ = 0;
      this.loop.reset();
      // פריים אחד מצויר מיד, כדי שהתמונה מאחורי הכלי תהיה עדכנית.
      this.lastRenderAt = 0;
    }
  }

  /**
   * החלת הגדרות תוך כדי משימה — בלי לאתחל את המנוע ובלי לאבד את הציר, את סיפור
   * הדרך או את המסלול שנרשם עד כה.
   */
  applySettings(settings: EngineSettings) {
    if (settings.stepsPer100m !== undefined) {
      this.stepsPer100m = settings.stepsPer100m;
      this.playerOptions = { ...this.playerOptions, stepsPer100m: settings.stepsPer100m };
    }
    if (settings.turnRate !== undefined) {
      this.turnRate = settings.turnRate;
      this.playerOptions = { ...this.playerOptions, turnRateDegPerSecond: settings.turnRate };
    }
    if (settings.reducedMotion !== undefined) this.rig.setReducedMotion(settings.reducedMotion);
    if (settings.fieldOfView !== undefined) this.rig.setBaseFov(settings.fieldOfView);
    if (settings.mouseSensitivity !== undefined) this.input.setSensitivity(settings.mouseSensitivity);
    if (settings.invertY !== undefined) this.input.setInvertY(settings.invertY);
    if (settings.audioMuted !== undefined) this.audio.setMuted(settings.audioMuted);
    if (settings.audioVolume !== undefined) this.audio.setChannels(audioChannelsFor(settings.audioVolume));
  }

  /** צליל ממשק — נקרא משכבת הממשק (הוספת נקודה לציר, כניסה לטווח היעד) */
  playCue(kind: 'mark' | 'blocked' | 'arrive') {
    this.audio.cue(kind);
  }

  /** מדדי הזיכרון של ה־GPU — נקראים בבדיקת הדליפות בין ניסיונות */
  memory() {
    return this.pipeline.memory();
  }

  dispose() {
    cancelAnimationFrame(this.frameId);
    this.resizeObserver.disconnect();
    this.input.dispose();
    this.audio.dispose();
    this.review?.dispose();
    this.frameUpdates.length = 0;
    this.scene.clear();
    this.registry.disposeAll();
    this.pipeline.dispose();
  }
}
