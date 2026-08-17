/**
 * שכבת השמע.
 *
 * **ספירת פסיעות היא מיומנות שנמדדת בקצב.** עד כה הוצג לחניך מונה צעדים מספרי
 * בלי שום עוגן קצבי שמחבר בין ההליכה בפועל למספר על המסך, והקצב הוויזואלי אף
 * סתר אותו: נדנוד המצלמה התקדם לפי קבוע קשיח וספר כ־61 צעדים ל־100 מ׳ בעוד
 * המונה הניח 128 — פער של יותר מפי שניים. כאן **הצליל, הנדנוד והמונה נגזרים
 * כולם מאותו `stepMeters = 100 / stepsPer100m`**, ולכן החניך יכול לכייל את עצמו
 * לפי מה שהוא שומע ולאמת מול המונה.
 *
 * הכול מסונתז ב־WebAudio טהור — **אין ולו קובץ מדיה אחד**. המוצר הוא חבילת
 * Electron אופליין, וכל נכס אודיו היה מוסיף משקל ובעיות רישוי.
 */

/** תדר הניתוק של מסנן צליל הצעד, בהרץ */
const STEP_FILTER_HZ = 700;

/** אורך פרץ הרעש של צעד, בשניות */
const STEP_DURATION_SECONDS = 0.09;

export type AudioChannels = {
  /** עוצמת צליל הצעד, 0–1 */
  steps: number;
  /** עוצמת רעש הרוח, 0–1 */
  wind: number;
  /** עוצמת צלילי הממשק, 0–1 */
  ui: number;
};

export const DEFAULT_AUDIO_CHANNELS: AudioChannels = { steps: 0.6, wind: 0.35, ui: 0.5 };

/** ערוצי השמע בעוצמה כללית נתונה — מקור אחד, כדי שהבנאי וההגדרות לא ייפרדו */
export function audioChannelsFor(volume: number): AudioChannels {
  return {
    steps: DEFAULT_AUDIO_CHANNELS.steps * volume,
    wind: DEFAULT_AUDIO_CHANNELS.wind * volume,
    ui: DEFAULT_AUDIO_CHANNELS.ui * volume,
  };
}

export class FieldAudio {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private windGain: GainNode | null = null;
  private windSource: AudioBufferSourceNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private channels: AudioChannels;
  private muted: boolean;
  /** המרחק שבו נשמע הצעד האחרון — הצליל נגזר ממרחק ולא מזמן */
  private lastStepDistance = 0;

  constructor(channels: AudioChannels = DEFAULT_AUDIO_CHANNELS, muted = false) {
    this.channels = channels;
    this.muted = muted;
  }

  /**
   * ‏`AudioContext` חייב `resume()` בתוך מחוות משתמש, אחרת הדפדפן משאיר אותו
   * מושהה ומדפיס אזהרת autoplay. הפונקציה נקראת מאותה לחיצה שמבקשת pointer lock.
   */
  unlock() {
    if (this.muted) return;
    if (!this.context) {
      const Ctor: typeof AudioContext | undefined = window.AudioContext
        ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      this.context = new Ctor();
      this.master = this.context.createGain();
      this.master.gain.value = 1;
      this.master.connect(this.context.destination);
      this.noiseBuffer = this.createNoiseBuffer(this.context);
      this.startWind();
    }
    if (this.context.state === 'suspended') void this.context.resume();
  }

  get running() {
    return this.context?.state === 'running';
  }

  setChannels(channels: AudioChannels) {
    this.channels = channels;
    if (this.windGain) this.windGain.gain.value = this.muted ? 0 : channels.wind * 0.12;
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 1;
  }

  /**
   * מזין את המצב בכל פריים. מפעיל צעד בכל חציית `stepMeters` של המרחק שנצעד —
   * כך הקצב השמיעתי מסונכרן בדיוק לכיול האישי של החניך.
   */
  update(distanceWalked: number, stepsPer100m: number, altitudeFactor = 0) {
    if (!this.context || this.muted) return;
    const stepMeters = 100 / Math.max(1, stepsPer100m);
    if (distanceWalked < this.lastStepDistance) this.lastStepDistance = distanceWalked;
    while (distanceWalked - this.lastStepDistance >= stepMeters) {
      this.lastStepDistance += stepMeters;
      this.playStep();
    }
    if (this.windGain) {
      // רוח מתחזקת עם הגובה — רמז סביבתי, ולא רק אווירה.
      this.windGain.gain.value = this.channels.wind * (0.07 + 0.09 * Math.max(0, Math.min(1, altitudeFactor)));
    }
  }

  /** איפוס בין ניסיונות — אחרת הצעד הראשון בניסיון החדש נשמע באיחור */
  reset() {
    this.lastStepDistance = 0;
  }

  /** צליל ממשק קצר: `mark` הוספת נקודה, `blocked` חסימת מדרון, `arrive` כניסה ליעד */
  cue(kind: 'mark' | 'blocked' | 'arrive') {
    if (!this.context || !this.master || this.muted) return;
    const now = this.context.currentTime;
    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();
    const frequency = kind === 'mark' ? 880 : kind === 'blocked' ? 180 : 1320;
    oscillator.type = kind === 'blocked' ? 'sawtooth' : 'sine';
    oscillator.frequency.setValueAtTime(frequency, now);
    if (kind === 'arrive') oscillator.frequency.exponentialRampToValueAtTime(frequency * 1.5, now + 0.16);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(this.channels.ui * 0.25, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
    oscillator.connect(gain).connect(this.master);
    oscillator.start(now);
    oscillator.stop(now + 0.24);
  }

  dispose() {
    this.windSource?.stop();
    this.windSource = null;
    void this.context?.close();
    this.context = null;
    this.master = null;
    this.windGain = null;
  }

  /** שנייה אחת של רעש לבן — מקור יחיד לצעדים ולרוח */
  private createNoiseBuffer(context: AudioContext) {
    const buffer = context.createBuffer(1, context.sampleRate, context.sampleRate);
    const data = buffer.getChannelData(0);
    // מחולל דטרמיניסטי: אותו רעש בכל הרצה, כדי שהצליל לא ישתנה בין ניסיונות.
    let seed = 991;
    for (let index = 0; index < data.length; index += 1) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      data[index] = (seed / 2147483648) - 1;
    }
    return buffer;
  }

  private startWind() {
    if (!this.context || !this.master || !this.noiseBuffer) return;
    const source = this.context.createBufferSource();
    source.buffer = this.noiseBuffer;
    source.loop = true;
    // מסנן נמוך הופך רעש לבן לרעש «ורוד» — קול רוח ולא רשרוש סטטי.
    const filter = this.context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    const gain = this.context.createGain();
    gain.gain.value = this.channels.wind * 0.08;
    source.connect(filter).connect(gain).connect(this.master);
    source.start();
    this.windSource = source;
    this.windGain = gain;
  }

  private playStep() {
    if (!this.context || !this.master || !this.noiseBuffer) return;
    const now = this.context.currentTime;
    const source = this.context.createBufferSource();
    source.buffer = this.noiseBuffer;
    source.loop = true;
    const filter = this.context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = STEP_FILTER_HZ;
    const gain = this.context.createGain();
    gain.gain.setValueAtTime(this.channels.steps * 0.5, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + STEP_DURATION_SECONDS);
    source.connect(filter).connect(gain).connect(this.master);
    source.start(now);
    source.stop(now + STEP_DURATION_SECONDS + 0.01);
  }
}
