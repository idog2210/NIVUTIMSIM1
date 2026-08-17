import * as THREE from 'three';

/**
 * מדידת הבהירות הממוצעת של טקסטורת אלבדו, במרחב הליניארי.
 *
 * החיפוי של הקרקע בנוי כך שהטקסטורה נושאת את **הפירוט** והפלטה נושאת את
 * **הצבע**: הפיקסל הסופי הוא `palette × (texLuma / mean)`. בלי החלוקה בממוצע
 * הפלטה מוכפלת בבהירות הגולמית של הצילום — כאן 0.11 ליניארי — והאלבדו האפקטיבי
 * צונח ל־8%, בעוד קרקע ים־תיכונית יבשה היא 0.15–0.25. זה בדיוק ההבדל בין מדרון
 * שנקרא כקרקע לבין הכתם החום־כהה שהיה כאן.
 *
 * הממוצע נמדד ולא מוקלד כדי שהחלפת הטקסטורה לא תדרוש כיול ידני מחדש.
 */
export function measureMeanLinearLuminance(texture: THREE.Texture, fallback = 0.12) {
  const image = texture.image as CanvasImageSource & { width?: number; height?: number };
  if (!image || !image.width || typeof document === 'undefined') return fallback;
  try {
    // 32² דגימות מספיקות לממוצע: הרזולוציה המלאה הייתה קריאת 1M פיקסלים על
    // ה־main thread בדיוק בכניסה למשימה, שם התקציב הוא 300 מ״ש.
    const size = 32;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) return fallback;
    context.drawImage(image, 0, 0, size, size);
    const { data } = context.getImageData(0, 0, size, size);
    let total = 0;
    for (let index = 0; index < data.length; index += 4) {
      total += 0.2126 * srgbToLinear(data[index] / 255)
        + 0.7152 * srgbToLinear(data[index + 1] / 255)
        + 0.0722 * srgbToLinear(data[index + 2] / 255);
    }
    const mean = total / (size * size);
    return mean > 0.005 ? mean : fallback;
  } catch {
    // קנבס מזוהם (טקסטורה ממקור אחר) אינו סיבה להפיל את בניית העולם.
    return fallback;
  }
}

function srgbToLinear(value: number) {
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}
