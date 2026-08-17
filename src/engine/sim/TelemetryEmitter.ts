import type { MissionConfig, Telemetry } from '../../types';
import { reachRadius } from '../../content/missions';
import { distanceBetween, smallestAngleDifference } from '../coordinates';
import type { PlayerState } from './PlayerController';

/** מרווח מזערי בין שידורי טלמטריה, במילישניות */
const TELEMETRY_INTERVAL_MS = 100;

/**
 * שידור הטלמטריה עם שער שינוי.
 *
 * בלי השער כל שידור יוצר אובייקט position חדש, ובעקבותיו רינדור מחדש של ה־HUD
 * ושל המפה — גם כשהחניך עומד לגמרי במקום וגם כשהסימולציה מושהית.
 */
export class TelemetryEmitter {
  private readonly mission: MissionConfig;
  private readonly emit: (telemetry: Telemetry) => void;
  private last: Telemetry | null = null;
  private lastAt = 0;

  constructor(mission: MissionConfig, emit: (telemetry: Telemetry) => void) {
    this.mission = mission;
    this.emit = emit;
  }

  publish(now: number, state: PlayerState, flags: { running: boolean; mouseLookActive: boolean }, force = false) {
    if (!force && now - this.lastAt < TELEMETRY_INTERVAL_MS) return;
    this.lastAt = now;
    const next: Telemetry = {
      position: { ...state.position },
      heading: state.heading,
      lookYaw: state.lookYaw,
      driftDegrees: state.driftDegrees,
      distanceWalked: state.distanceWalked,
      surfaceWalked: state.surfaceWalked,
      steps: Math.round(state.steps),
      elapsedSeconds: state.elapsedSeconds,
      distanceToGoal: reachRadius(this.mission) > 0 ? distanceBetween(state.position, this.mission.goal) : null,
      isRunning: flags.running,
      slopeBlocked: state.slopeBlocked,
      mouseLookActive: flags.mouseLookActive,
      fatigue: state.fatigue,
      climbMeters: state.climbMeters,
      // השעה מתקדמת עם שעון המנוע: בלי שעה אי אפשר לנווט לפי שמש, וגם לא
      // להסביר לחניך למה הצללים זזו.
      localHour: this.mission.lighting.localHour + state.elapsedSeconds / 3600,
    };
    if (!force && this.last && !hasMeaningfulChange(this.last, next)) return;
    this.last = next;
    this.emit(next);
  }
}

export function hasMeaningfulChange(previous: Telemetry, next: Telemetry) {
  return Math.abs(next.position.x - previous.position.x) >= 0.05
    || Math.abs(next.position.z - previous.position.z) >= 0.05
    || smallestAngleDifference(next.heading, previous.heading) >= 0.2
    || Math.abs(next.lookYaw - previous.lookYaw) >= 0.2
    || Math.abs(next.distanceWalked - previous.distanceWalked) >= 0.05
    || next.steps !== previous.steps
    || next.isRunning !== previous.isRunning
    || next.slopeBlocked !== previous.slopeBlocked
    || next.mouseLookActive !== previous.mouseLookActive
    // סף העייפות מותאם לרוחב הפס של המחוון האיכותי: 1% הוא כבר מעבר נראה בין
    // שתי רצועות, ומתחת לזה אין למה לרנדר מחדש.
    || Math.abs(next.fatigue - previous.fatigue) >= 0.01;
}
