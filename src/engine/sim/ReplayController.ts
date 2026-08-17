import type { PathSample } from '../../types';

/** מהירויות ההרצה שהנגן מציע */
export const REPLAY_SPEEDS = [1, 4, 16] as const;
export type ReplaySpeed = (typeof REPLAY_SPEEDS)[number];

const shortestDelta = (from: number, to: number) => ((to - from + 540) % 360) - 180;

/**
 * שחזור הניסיון.
 *
 * המצלמה רצה על הדגימות שנרשמו ב־5Hz עם אינטרפולציה ביניהן, כולל אינטרפולציה
 * זוויתית נכונה סביב 0/360 — בלעדיה מעבר מ־359° ל־1° היה מסובב את הראש 358°
 * לאחור בדיוק ברגע שהחניך מנסה להבין לאן הסתכל.
 */
import type { PlayerState } from './PlayerController';

export class ReplayController {
  private readonly samples: PathSample[];
  private cursor = 0;
  time = 0;
  speed: ReplaySpeed = 1;
  playing = false;

  constructor(samples: PathSample[]) {
    this.samples = samples.length ? samples : [{ x: 0, z: 0, t: 0, heading: 0, pitch: 0 }];
  }

  get duration() {
    return this.samples[this.samples.length - 1].t;
  }

  get sampleCount() {
    return this.samples.length;
  }

  seek(time: number) {
    this.time = Math.max(0, Math.min(this.duration, time));
  }

  advance(deltaSeconds: number) {
    if (!this.playing) return;
    this.time += deltaSeconds * this.speed;
    if (this.time >= this.duration) {
      this.time = this.duration;
      this.playing = false;
    }
  }

  /** מצב המצלמה בזמן הנוכחי */
  current(): PathSample {
    const { samples } = this;
    if (samples.length === 1) return samples[0];
    // סמן מתקדם: החיפוש הוא O(1) מוּפחת בהרצה רציפה, ונשאר נכון גם בגרירה אחורה.
    if (samples[this.cursor].t > this.time) this.cursor = 0;
    while (this.cursor < samples.length - 2 && samples[this.cursor + 1].t <= this.time) this.cursor += 1;
    const from = samples[this.cursor];
    const to = samples[Math.min(samples.length - 1, this.cursor + 1)];
    const span = to.t - from.t;
    const blend = span <= 0 ? 0 : Math.max(0, Math.min(1, (this.time - from.t) / span));
    return {
      x: from.x + (to.x - from.x) * blend,
      z: from.z + (to.z - from.z) * blend,
      t: this.time,
      heading: (from.heading + shortestDelta(from.heading, to.heading) * blend + 360) % 360,
      pitch: from.pitch + (to.pitch - from.pitch) * blend,
    };
  }

  /**
   * מקדם את השחזור ומזין את המצב שהוקלט אל מצב הנגן.
   *
   * יושב כאן ולא במתזמר: השחזור הוא **מקור מצב** בפני עצמו, בדיוק כמו מודל
   * התנועה, ולמתזמר אין מה לדעת על מבנה הדגימה.
   */
  applyTo(player: PlayerState, delta: number) {
    this.advance(delta);
    const frame = this.current();
    player.position = { x: frame.x, z: frame.z };
    player.heading = frame.heading;
    player.pitch = frame.pitch;
    player.elapsedSeconds = frame.t;
  }
}
