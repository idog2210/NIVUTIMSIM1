import type { PathRecorder } from './PathRecorder';
import type { MissionEventTracker } from './MissionEvents';
import { FIXED_TIMESTEP_SECONDS, MAX_FRAME_DELTA_SECONDS } from '../movement.config';
import { stepPlayer, type InputState, type PlayerOptions, type PlayerState, type TerrainProbe } from './PlayerController';

/**
 * לולאת הסימולציה בצעד זמן קבוע.
 *
 * הפיזיקה רצה במנות של 1/120 שנייה והרינדור פעם אחת לפריים, ולכן אותה סדרת קלט
 * מייצרת אותו מסלול ואותה החלטת עבירות ב־30 וב־144 פריימים לשנייה. הצבירה
 * חסומה כדי שחזרה מהשהיה ארוכה לא תריץ מאות צעדים בבת אחת.
 */
export class StepLoop {
  private accumulator = 0;

  advance(
    frameDelta: number,
    state: PlayerState,
    input: InputState,
    probe: TerrainProbe,
    options: PlayerOptions,
    recorder: PathRecorder,
    events: MissionEventTracker,
  ): PlayerState {
    let next = state;
    this.accumulator = Math.min(this.accumulator + frameDelta, MAX_FRAME_DELTA_SECONDS * 4);
    while (this.accumulator >= FIXED_TIMESTEP_SECONDS) {
      this.accumulator -= FIXED_TIMESTEP_SECONDS;
      next = stepPlayer(next, input, FIXED_TIMESTEP_SECONDS, probe, options);
      recorder.update(FIXED_TIMESTEP_SECONDS, next);
      events.update(next);
    }
    return next;
  }

  reset() {
    this.accumulator = 0;
  }
}
