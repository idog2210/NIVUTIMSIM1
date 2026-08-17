/**
 * פרספקטיבה אווירית — רמז המרחק המונוקולרי העיקרי מעבר ל־50 מ׳.
 *
 * צבע האופק משותף לשיידר השמיים, לרקע הסצנה ולערפל, כדי שלא ייווצר תפר בקו האופק.
 */
export const HORIZON_COLOR = '#d7d1bf';

/**
 * ב־THREE.FogExp2 ההעברה היא exp(-(d·ρ)²), ולכן ρ נגזר מהראות המטאורולוגית V
 * (המרחק שבו הניגודיות יורדת ל־2%) לפי ρ = 1.978 / V.
 *
 * במשימה 01 נבחרה ראות של 2.3 ק״מ — יום אביב אובכי במזרח הים התיכון, מתחת לאופק
 * הגיאומטרי של 5.06 ק״מ בגובה עין 1.72 מ׳ (כולל רפרקציה תקנית). הראות הצפופה יותר
 * נבחרה במפורש על פני 5.2 ק״מ מפני שהיא מייצרת את הפרש הבהירות הנדרש בין רכס
 * ב־350 מ׳ (8.5% אובך) לרכס ב־900 מ׳ (44% אובך) — ההפרש שמאפשר להעריך מרחק בעין.
 * ערך הראות למשימה טרם אומת מול חומר הקורס; ראו docs/COURSE_CONTENT_MATRIX.md.
 */
export const VISIBILITY_CONTRAST_CONSTANT = 1.978;

/** ברירת המחדל עד שהראות תיקבע בנתוני המשימה עצמה. */
export const DEFAULT_VISIBILITY_KM = 2.3;

export function fogDensityForVisibility(visibilityKm: number) {
  return VISIBILITY_CONTRAST_CONSTANT / (visibilityKm * 1000);
}

/** צבע האופק בלילה. אובך מואר אינו קיים כשאין שמש שתאיר אותו. */
export const NIGHT_HORIZON_COLOR = '#0d1219';

/**
 * צבע האופק בפועל, לפי גובה השמש.
 *
 * הרקע, הערפל וכיפת השמיים חייבים לקבל את **אותו** ערך: ברגע שהם נפרדים נוצר
 * קו תפר אופקי בדיוק במקום שבו החניך מחפש את קו הרקיע.
 */
export function horizonColorFor(sunElevationDegrees: number) {
  return sunElevationDegrees <= 0 ? NIGHT_HORIZON_COLOR : HORIZON_COLOR;
}
