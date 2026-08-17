import type { PathSample, WorldPoint } from '../../types';
import type { PlayerState } from './PlayerController';

/**
 * קצב תיעוד המסלול, דגימות לשנייה.
 *
 * 5Hz הוא הקצב שממנו אפשר לשחזר את הניסיון בתלת־ממד בלי קפיצות: 30 דקות ניווט
 * הן כ־9,000 דגימות, פחות מ־400KB — זול לחלוטין מול מה שהוא מאפשר.
 */
export const PATH_SAMPLE_HZ = 5;
export const PATH_SAMPLE_INTERVAL_SECONDS = 1 / PATH_SAMPLE_HZ;

/**
 * מתעד את המסלול בקצב זמן קבוע.
 *
 * חותמת הזמן היא **שעון המנוע** ולא שעון הקיר: היא מתקדמת רק כשהסימולציה רצה,
 * ולכן חמש דקות תכנון במפה אינן מוסיפות ולו שנייה אחת למשך הניווט שהתחקיר מציג.
 */
export class PathRecorder {
  private readonly samples: PathSample[] = [];
  private accumulator = 0;

  constructor(start: WorldPoint, heading: number, pitch: number) {
    this.samples.push({ x: start.x, z: start.z, t: 0, heading, pitch });
  }

  /** נקרא פעם אחת לכל צעד סימולציה בצעד זמן קבוע */
  update(delta: number, state: PlayerState) {
    this.accumulator += delta;
    if (this.accumulator < PATH_SAMPLE_INTERVAL_SECONDS) return false;
    this.accumulator -= PATH_SAMPLE_INTERVAL_SECONDS;
    this.samples.push({
      x: state.position.x,
      z: state.position.z,
      t: state.elapsedSeconds,
      heading: state.heading,
      pitch: state.pitch,
    });
    return true;
  }

  get path(): PathSample[] {
    return this.samples;
  }

  snapshot(): PathSample[] {
    return this.samples.map((sample) => ({ ...sample }));
  }
}
