/**
 * בקר האיכות האדפטיבי.
 *
 * המנוע רץ תמיד באיכות מקסימלית בלי שום מדידה. על מחשב נייד של כיתה עם גרפיקה
 * משולבת זה ההבדל בין 60FPS ל־20FPS, וחניך שמנווט ב־20FPS מפספס תנועה של נקודות
 * ציון ומאבד את תחושת המרחק — כלומר הכלי מודד את החומרה ולא את מיומנות הניווט.
 *
 * **הכלל היחיד שאסור להפר:** רמת איכות לעולם אינה משנה תבליט, עבירות או מידע
 * ניווטי, לפי docs/NAVIGATION_PERFORMANCE_BUDGET.md:83. לכן היא נוגעת אך ורק
 * ב־pixel ratio, במפת הצל ובצפיפות הצמחייה הדקורטיבית.
 */

export type QualityLevel = 1 | 2 | 3;

export type QualitySettings = {
  /** תקרת ה־pixel ratio */
  pixelRatio: number;
  /** רזולוציית מפת הצל; 0 = צל כבוי */
  shadowMapSize: number;
  /** מכפיל צפיפות הצמחייה */
  vegetationDensity: number;
  /** האם להריץ את מעבר ה־GTAO */
  ambientOcclusion: boolean;
};

/** שלוש הרמות, בדיוק כפי שהן מוגדרות בתקציב הביצועים */
export const QUALITY_LEVELS: Record<QualityLevel, QualitySettings> = {
  1: { pixelRatio: 1.75, shadowMapSize: 2048, vegetationDensity: 1, ambientOcclusion: true },
  2: { pixelRatio: 1.35, shadowMapSize: 1024, vegetationDensity: 0.7, ambientOcclusion: true },
  3: { pixelRatio: 1.0, shadowMapSize: 0, vegetationDensity: 0.45, ambientOcclusion: false },
};

/** כמה שניות רצופות מתחת ל־30FPS נדרשות לפני ירידת רמה */
export const DOWNGRADE_AFTER_SECONDS = 5;

/** קצב הפריימים שמתחתיו נספר «מתחת לסף» */
export const DOWNGRADE_FPS = 30;

/** מקדם הממוצע הנע של זמן הפריים */
const SMOOTHING = 0.1;

export class QualityController {
  private level: QualityLevel;
  private readonly locked: boolean;
  private averageFrameSeconds = 1 / 60;
  private belowSeconds = 0;
  private readonly onChange: (settings: QualitySettings, level: QualityLevel) => void;

  constructor(initial: QualityLevel | 'auto', onChange: (settings: QualitySettings, level: QualityLevel) => void) {
    this.level = initial === 'auto' ? 1 : initial;
    this.locked = initial !== 'auto';
    this.onChange = onChange;
  }

  get currentLevel() {
    return this.level;
  }

  get settings() {
    return QUALITY_LEVELS[this.level];
  }

  /** ממוצע נע של קצב הפריימים, לתצוגה ולבדיקות */
  get fps() {
    return 1 / Math.max(1e-6, this.averageFrameSeconds);
  }

  /**
   * מוזן בכל פריים. ירידת רמה מתרחשת **רק** אחרי חמש שניות רצופות מתחת ל־30FPS,
   * כדי שקפיצה בודדת — טעינת טקסטורה, פתיחת חלון — לא תוריד את האיכות לכל הסשן.
   */
  update(frameSeconds: number) {
    // פריים ארוך במיוחד (חלון מוסתר, השהיה) אינו עדות לביצועים.
    if (frameSeconds > 0.5) return;
    this.averageFrameSeconds += (frameSeconds - this.averageFrameSeconds) * SMOOTHING;
    if (this.locked) return;
    if (this.fps < DOWNGRADE_FPS) {
      this.belowSeconds += frameSeconds;
      if (this.belowSeconds >= DOWNGRADE_AFTER_SECONDS && this.level < 3) {
        this.level = (this.level + 1) as QualityLevel;
        this.belowSeconds = 0;
        this.onChange(QUALITY_LEVELS[this.level], this.level);
      }
      return;
    }
    this.belowSeconds = 0;
  }
}
