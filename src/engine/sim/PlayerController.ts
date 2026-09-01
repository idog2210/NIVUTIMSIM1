import type { WorldPoint } from '../../types';
import { clampToWorld, distanceBetween } from '../coordinates';
import {
  effortForSubStep,
  fatigueDriftFactor,
  fatigueFromEffort,
  fatigueSpeedFactor,
  fatigueStepPenalty,
} from '../fatigue';
import {
  ACCELERATION_RATE,
  BACKWARD_MULTIPLIER,
  DECELERATION_RATE,
  MAX_APPROACH_SLOPE_DEGREES,
  MAX_LOCAL_SLOPE_DEGREES,
  MAX_PITCH_DEGREES,
  APPROACH_PROBE_METERS,
  BLOCK_RESET_METERS,
  MIN_TRAVEL_SPEED_MPS,
  MAX_SUBSTEP_METERS,
  MIN_PITCH_DEGREES,
  RUN_MULTIPLIER,
  RUN_STEP_LENGTH_FACTOR,
} from '../movement.config';

/**
 * ליבת התנועה — **פונקציה טהורה בלי שום תלות ב־three ובלי שום תלות ב־DOM**.
 *
 * זה מה שמאפשר להריץ את חסימת המדרון, צבירת המרחק וספירת הצעדים כבדיקות יחידה
 * ב־Node (scripts/checks/player.ts) במקום להסתמך על משחק ידני בדפדפן. המנוע
 * הגרפי הוא צרכן שלה בלבד: הוא מזין קלט ומצב, ומקבל מצב חדש.
 */

/** מה שהעולם יודע לענות לשאלות של מודל התנועה */
export type TerrainProbe = {
  heightAt: (x: number, z: number) => number;
  slopeDegreesAt: (x: number, z: number) => number;
  /** השיפוע בכיוון התנועה (Δh/Δxy) */
  directionalGrade: (x: number, z: number, directionX: number, directionZ: number) => number;
  /** מהירות ההליכה במטרים לשנייה עבור שיפוע נתון */
  speedForGrade: (grade: number) => number;
  /** מכפיל המשטח בנקודה (שביל מול שטח פתוח) */
  surfaceFactorAt: (x: number, z: number) => number;
  /** הסחיפה שנצברת על צעד אחד, במעלות */
  driftStep: (x: number, z: number, directionX: number, directionZ: number, phaseMeters: number, moved: number) => number;
  /** כמה צעדים נצברים על תת־צעד משופע אחד */
  stepsForSubStep: (surfaceMeters: number, slopeDegrees: number, stepsPer100m: number) => number;
  /** פותרת התנגשות עם עצמים מוצקים: דוחפת (x,z) מחוץ לכל collider חוסם, ומחזירה
   * גם תוספת גובה קרקע לסלעים נמוכים שניתן לטפס עליהם ממיקום זה */
  resolveColliders: (x: number, z: number) => { x: number; z: number; climbLift: number };
};

export type PlayerState = {
  position: WorldPoint;
  /** ציר ההליכה, במעלות */
  heading: number;
  /** זווית מבט נוספת ביחס לציר הגוף — נשארת 0 בפועל מאז 2026-09-01 (העכבר מסובב את heading ישירות); נשמרת לשם תאימות עם מבנה הטלמטריה וההקלטות. */
  lookYaw: number;
  pitch: number;
  velocityX: number;
  velocityZ: number;
  /** מרחק מפה מצטבר (מישורי) — זה מה שמשווים לציר המתוכנן */
  distanceWalked: number;
  /** מרחק שטח מצטבר (משופע) — זה מה שהרגליים עברו */
  surfaceWalked: number;
  /** מונה הצעדים, נצבר קדימה בלבד ולפי אורך צעד תלוי שיפוע */
  steps: number;
  elapsedSeconds: number;
  driftDegrees: number;
  driftPhase: number;
  walkPhase: number;
  slopeBlocked: boolean;
  /**
   * כמה פעמים התנועה נחסמה במדרון.
   *
   * נספרת **היתקלות** ולא תנודה: מי שנעצר מול קיר ולוחץ קדימה נחסם ומשוחרר
   * לסירוגין עשרות פעמים בשנייה, ומספר התנודות תלוי בקצב הפריימים. לכן היתקלות
   * חדשה נספרת רק אחרי שהחניך התקדם `BLOCK_RESET_METERS` מאז הקודמת — וזה גם
   * המובן שהתחקיר מתכוון אליו: «כמה פעמים נתקלת במדרון חסום», לא «כמה פריימים».
   */
  blockedAttempts: number;
  /** המרחק המצטבר שבו נספרה ההיתקלות האחרונה */
  lastBlockDistance: number;
  /** המאמץ המצטבר ב«מטרי מאמץ» — מרחק שטח × עומס × טיפוס */
  effortMeters: number;
  /** העייפות הנגזרת ממנו, 0–1 */
  fatigue: number;
  /** הטיפוס האנכי המצטבר בפועל, במטרים */
  climbMeters: number;
  /** תוספת גובה קרקע מסלע נמוך שטיפסתם עליו, במטרים — לשימוש CameraRig בלבד */
  groundLift: number;
};

export type InputState = {
  /** ‎+1‎ קדימה, ‎-1‎ אחורה, 0 עצירה */
  forward: number;
  /** ‎+1‎ ימינה, ‎-1‎ שמאלה */
  turn: number;
  /** הטיית מבט בחצים, רלוונטית במשימה סטטית בלבד */
  pitch: number;
  running: boolean;
};

export type PlayerOptions = {
  /** משימה סטטית: הקלט נקרא אך אינו מזיז את החניך */
  movementLocked: boolean;
  /** סחיפה פסיבית פעילה — קיימת בתנועה חופשית בלבד. מ-2026-09-01: העכבר תמיד מסובב
   * את ציר ההליכה ישירות (בדיוק כמו בסימולטור השטח), ודגל זה שולט רק על צבירת
   * הסחיפה הפסיבית של locomotion.ts — לא על ניתוב קלט העכבר. */
  driftEnabled: boolean;
  stepsPer100m: number;
  turnRateDegPerSecond: number;
  /** משקל הציוד על הגב, בק״ג. 0 = משימת אקדמיה ללא עומס. */
  loadKg: number;
};

export const EMPTY_INPUT: InputState = { forward: 0, turn: 0, pitch: 0, running: false };

export function createPlayerState(start: WorldPoint, heading: number, pitch = -2): PlayerState {
  return {
    position: { ...start },
    heading,
    lookYaw: 0,
    pitch,
    velocityX: 0,
    velocityZ: 0,
    distanceWalked: 0,
    surfaceWalked: 0,
    steps: 0,
    elapsedSeconds: 0,
    driftDegrees: 0,
    driftPhase: 0,
    walkPhase: 0,
    slopeBlocked: false,
    blockedAttempts: 0,
    lastBlockDistance: -Infinity,
    effortMeters: 0,
    fatigue: 0,
    climbMeters: 0,
    groundLift: 0,
  };
}

const wrapDegrees = (value: number) => ((value % 360) + 360) % 360;
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

/**
 * צעד אחד של הסימולציה.
 *
 * מקבל מצב ומחזיר מצב חדש — אינו משנה את הקלט ואינו נוגע בשום דבר חיצוני.
 * `delta` צפוי להיות צעד הזמן הקבוע (`FIXED_TIMESTEP_SECONDS`); הפונקציה נכונה
 * לכל delta, אבל רק צעד קבוע מבטיח תוצאה זהה בכל קצב פריימים.
 */
export function stepPlayer(
  state: PlayerState,
  input: InputState,
  delta: number,
  probe: TerrainProbe,
  options: PlayerOptions,
): PlayerState {
  const next: PlayerState = { ...state, position: { ...state.position } };

  // במשימה סטטית החצים למעלה/למטה משוחררים מתנועה ומשמשים להטיית המבט,
  // אחרת פרטי זיהוי שגבוהים מקו האופק אינם ניתנים לכוונון בלי עכבר.
  if (options.movementLocked && input.pitch !== 0) {
    next.pitch = clamp(state.pitch + input.pitch * delta * options.turnRateDegPerSecond, MIN_PITCH_DEGREES, MAX_PITCH_DEGREES);
  }

  next.slopeBlocked = false;

  if (options.movementLocked) {
    // בלי מוצא ל-heading דרך העכבר במשימה סטטית שאין בה תנועה, A/D עדיין מסובבים
    // אותו — בדיוק ההתנהגות הקיימת, ללא שינוי.
    next.heading = wrapDegrees(state.heading + input.turn * delta * options.turnRateDegPerSecond);
  }

  // במשימה חופשית ה-heading מגיע אך ורק מהעכבר (SimulationEngine) ומהסחיפה
  // הפסיבית למטה — בדיוק כמו בסימולטור השטח, שבו הראייה קובעת את כיוון ההליכה.
  const forwardInput = options.movementLocked ? 0 : input.forward;
  const strafeInput = options.movementLocked ? 0 : input.turn;
  const radians = (next.heading * Math.PI) / 180;
  const rawX = Math.sin(radians) * forwardInput + Math.cos(radians) * strafeInput;
  const rawZ = -Math.cos(radians) * forwardInput + Math.sin(radians) * strafeInput;
  const rawLength = Math.hypot(rawX, rawZ);
  if (rawLength > 0) {
    const unitX = rawX / rawLength;
    const unitZ = rawZ / rawLength;
    const grade = probe.directionalGrade(next.position.x, next.position.z, unitX, unitZ);
    // העייפות נכנסת כאן ולא בפונקציית Tobler: Tobler מתאר שטח, לא אדם שהלך
    // 12 ק״מ עם משקל. הפרדה בין השניים היא מה שמאפשר לבדוק כל אחד לחוד.
    const speed = probe.speedForGrade(grade)
      * probe.surfaceFactorAt(next.position.x, next.position.z)
      * fatigueSpeedFactor(state.fatigue)
      * (input.running ? RUN_MULTIPLIER : 1)
      * (forwardInput < 0 ? BACKWARD_MULTIPLIER : 1);
    // העצמה מוגבלת ל-1 (ולא תמיד מנורמלת אליו): זה מה שממש תוקרת את מהירות
    // האלכסון במקלדת (שבה rawLength יכול להגיע ל-√2), בלי להרוג את המידתיות
    // האנלוגית של הבקר — לחיצה חלקית על המקל (rawLength=0.3) חייבת להישאר
    // 0.3 מהמהירות, לא לקפוץ למהירות מלאה.
    const intensity = Math.min(1, rawLength);
    const directionX = unitX * intensity;
    const directionZ = unitZ * intensity;
    const blend = 1 - Math.exp(-delta * ACCELERATION_RATE);
    next.velocityX += (directionX * speed - next.velocityX) * blend;
    next.velocityZ += (directionZ * speed - next.velocityZ) * blend;
  } else {
    const decay = Math.exp(-delta * DECELERATION_RATE);
    next.velocityX *= decay;
    next.velocityZ *= decay;
  }

  const travelX = next.velocityX * delta;
  const travelZ = next.velocityZ * delta;
  const travelLength = Math.hypot(travelX, travelZ);
  /*
   * הסף הוא **מהירות** ולא מרחק לפריים: מרחק לפריים קטן ככל שקצב הפריימים גבוה,
   * ולכן סף מרחק קבוע הפעיל את בדיקת העבירות ב־30 FPS ודילג עליה ב־144 FPS —
   * אותו קיר בדיוק נחסם במחשב אחד ולא נחסם באחר.
   */
  if (travelLength > MIN_TRAVEL_SPEED_MPS * delta) {
    // תת־צעדים באורך קבוע: העבירות נבדקת כל ‎MAX_SUBSTEP_METERS‎ ולא פעם אחת על
    // כל תזוזת הפריים — ושיפוע הגישה עצמו נמדד על מרחק קבוע — ולכן ההחלטה אינה
    // תלויה בקצב הפריימים של המחשב.
    const subSteps = Math.max(1, Math.ceil(travelLength / MAX_SUBSTEP_METERS));
    const forwardMotion = forwardInput >= 0;
    for (let index = 0; index < subSteps; index += 1) {
      const rawCandidate = clampToWorld({
        x: next.position.x + travelX / subSteps,
        z: next.position.z + travelZ / subSteps,
      });
      const resolved = probe.resolveColliders(rawCandidate.x, rawCandidate.z);
      const candidate = clampToWorld({ x: resolved.x, z: resolved.z });
      next.groundLift = resolved.climbLift;
      const fromHeight = probe.heightAt(next.position.x, next.position.z);
      const rise = probe.heightAt(candidate.x, candidate.z) - fromHeight;
      const moved = distanceBetween(next.position, candidate);
      if (moved <= 0) break;
      /*
       * שיפוע הגישה נמדד על **מרחק קבוע** קדימה ולא על אורך התת־צעד: אורך
       * התת־צעד תלוי בקצב הפריימים, ולכן מדידה עליו הפכה את החלטת החסימה
       * לתלוית־חומרה — ראו `APPROACH_PROBE_METERS`.
       */
      const ahead = clampToWorld({
        x: next.position.x + ((candidate.x - next.position.x) / moved) * APPROACH_PROBE_METERS,
        z: next.position.z + ((candidate.z - next.position.z) / moved) * APPROACH_PROBE_METERS,
      });
      const probeRise = probe.heightAt(ahead.x, ahead.z) - fromHeight;
      const probeRun = Math.max(0.001, distanceBetween(next.position, ahead));
      const approachSlope = (Math.atan(Math.abs(probeRise) / probeRun) * 180) / Math.PI;
      const localSlope = probe.slopeDegreesAt(candidate.x, candidate.z);
      if (approachSlope > MAX_APPROACH_SLOPE_DEGREES || localSlope > MAX_LOCAL_SLOPE_DEGREES) {
        if (next.distanceWalked - next.lastBlockDistance >= BLOCK_RESET_METERS) {
          next.blockedAttempts += 1;
          next.lastBlockDistance = next.distanceWalked;
        }
        next.slopeBlocked = true;
        next.velocityX *= 0.12;
        next.velocityZ *= 0.12;
        break;
      }
      const surfaceMoved = Math.hypot(moved, rise);
      const directionX = (candidate.x - next.position.x) / moved;
      const directionZ = (candidate.z - next.position.z) / moved;
      if (options.driftEnabled) {
        const driftStep = probe.driftStep(next.position.x, next.position.z, directionX, directionZ, next.driftPhase, moved)
          * fatigueDriftFactor(next.fatigue);
        next.heading = wrapDegrees(next.heading + driftStep);
        next.driftDegrees += driftStep;
        next.driftPhase += moved;
      }
      next.position = candidate;
      next.distanceWalked += moved;
      next.surfaceWalked += surfaceMoved;
      if (rise > 0) next.climbMeters += rise;
      const slopeDegrees = (Math.atan(rise / moved) * 180) / Math.PI;
      // המאמץ נצבר גם בנסיגה לאחור: הרגליים עברו את המרחק בכל מקרה.
      next.effortMeters += effortForSubStep(surfaceMoved, slopeDegrees, options.loadKg);
      next.fatigue = fatigueFromEffort(next.effortMeters);
      // צעדים נצברים בכל תנועה שאינה נסיגה לאחור: נסיגה לאחור אינה מדידת מרחק
      // בשטח, אבל צעד הצידה (סטרייף) — עקיפת מכשול, למשל — הוא פסיעה לכל דבר,
      // ולכן ‎forwardInput === 0‎ נספר גם הוא. הבלוק כולו רץ רק כשהייתה תזוזה
      // ממשית (‎travelLength > MIN_TRAVEL_SPEED_MPS · delta‎), ולכן עמידה במקום
      // אינה נספרת כאן ממילא.
      if (forwardMotion) {
        next.steps += probe.stepsForSubStep(surfaceMoved, slopeDegrees, options.stepsPer100m)
          * fatigueStepPenalty(next.fatigue);
      }
      /*
       * ‏M40: הנדנוד נגזר מ**אורך הצעד האישי** ולא מקבוע. חצי מחזור sin לכל צעד
       * פירושו π רדיאן לכל `stepMeters`, ולכן נדנוד המצלמה, צליל הצעד ומונה
       * הצעדים סופרים בדיוק את אותו דבר. הקבוע הקודם (8 רדיאן למטר) נתן צעד של
       * 0.39 מ׳ — כ־255 צעדים ל־100 מ׳ מול 128 שהמונה הציג.
       */
      const stepMeters = 100 / Math.max(1, options.stepsPer100m);
      const cadence = Math.PI / (stepMeters * (input.running ? RUN_STEP_LENGTH_FACTOR : 1));
      next.walkPhase += moved * cadence;
    }
  }

  next.elapsedSeconds = state.elapsedSeconds + delta;
  return next;
}

/** מהירות התנועה הנוכחית, במטרים לשנייה */
export function playerSpeed(state: PlayerState) {
  return Math.hypot(state.velocityX, state.velocityZ);
}

/** זווית המבט בפועל — ציר הגוף ועוד הסטת הראש */
export function viewHeading(state: PlayerState) {
  return wrapDegrees(state.heading + state.lookYaw);
}
