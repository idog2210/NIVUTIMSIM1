/**
 * ספריית הידע של המוצר.
 *
 * זהו מוצר הכשרה לנווטים, אבל כל תוכן ההסבר שבו היה שלושה מסכי הדרכה על מקשים.
 * המונחים המקצועיים שהמוצר עצמו משתמש בהם — עוגן, הצפנת מפה, שלוחה, ערוץ, אכף,
 * נקודת זיהוי, נקודת אימות, צפון מגנטי, נ.צ. — נזרקו על החניך בלי הגדרה, כולל
 * בתחקיר שבו הוא אמור ללמוד מהטעויות שלו.
 *
 * `GLOSSARY` שב־glossary.ts נשאר **מקור המחרוזות** של הממשק (מונח אחד לכל דבר);
 * כאן יושבת שכבת ההסבר עצמה, עם איור ועם סטטוס אימות לכל ערך.
 *
 * ⚠️ **אף ערך כאן אינו מסומן `verified`.** לפי docs/COURSE_CONTENT_MATRIX.md
 * חומרי הקורס אינם קיימים בפרויקט, ולכן כל הערכים מוצגים בממשק עם תג
 * «טעון אימות». הגדרה סבירה או מקור אינטרנטי אינם מספיקים לסימון כמאומת.
 */

export type KnowledgeGroup = 'landform' | 'map-work' | 'navigation';

export const KNOWLEDGE_GROUP_LABEL: Record<KnowledgeGroup, string> = {
  landform: 'צורות שטח',
  'map-work': 'עבודת מפה',
  navigation: 'ניווט',
};

/**
 * איור סכמטי של קווי גובה. לצורות שטח הגדרה מילולית לבדה אינה מספיקה — ההבדל
 * בין שלוחה לערוץ הוא **כיוון הקמירות של הקו** ביחס לשיפוע, ואי אפשר להסביר
 * אותו במילים בלי לצייר.
 */
export type ContourSketch =
  | 'spur'
  | 'gully'
  | 'saddle'
  | 'summit'
  | 'depression'
  | 'ridge'
  | 'slope'
  | 'cliff'
  | null;

export type KnowledgeEntry = {
  id: string;
  term: string;
  group: KnowledgeGroup;
  /** עד 140 תווים — מה שנפתח ב־tooltip בתוך המשימה */
  shortDefinition: string;
  /** ההסבר המלא בספרייה */
  longExplanation: string;
  sketch: ContourSketch;
  /** מזהי המשימות שבהן המונח רלוונטי */
  relatedMissionIds: string[];
  verificationStatus: 'verified' | 'pending';
  sourceRef: string | null;
};

export const KNOWLEDGE_ENTRIES: KnowledgeEntry[] = [
  /* -------------------------------- צורות שטח -------------------------------- */
  {
    id: 'ridge-line',
    term: 'קו רכס',
    group: 'landform',
    shortDefinition: 'הקו שמחבר את הנקודות הגבוהות ברצף הרים; מים היורדים משני צדיו זורמים לכיוונים מנוגדים.',
    longExplanation: 'קו הרכס הוא קו פרשת המים המקומי. במפה הוא נקרא כרצף של קווי גובה שהקמירות שלהם פונה כלפי מטה במדרון. בשטח הוא קו הליכה נוח, נותן תצפית לשני הצדדים, ומשמש קו מוביל מצוין — אבל גם חושף אותך לרוח ולראייה מרחוק.',
    sketch: 'ridge',
    relatedMissionIds: ['terrain-match-orient', 'route-story'],
    verificationStatus: 'pending',
    sourceRef: null,
  },
  {
    id: 'spur',
    term: 'שלוחה',
    group: 'landform',
    shortDefinition: 'זרוע שיוצאת מהרכס כלפי מטה. קווי הגובה בולטים בה כלפי המדרון היורד.',
    longExplanation: 'שלוחה היא הבליטה שבין שני ערוצים. במפה: קווי הגובה יוצרים U או V שקודקודו מצביע **במורד** המדרון. בשטח: אם תלך לרוחב ותרגיש שאתה עולה ואז יורד — חצית שלוחה. שלוחה היא ציר עלייה נוח וגם קו מוביל שקשה לפספס.',
    sketch: 'spur',
    relatedMissionIds: ['route-story'],
    verificationStatus: 'pending',
    sourceRef: null,
  },
  {
    id: 'gully',
    term: 'ערוץ (ואדי)',
    group: 'landform',
    shortDefinition: 'קו הניקוז שבין שתי שלוחות. קווי הגובה מצביעים בו כלפי מעלה המדרון.',
    longExplanation: 'הערוץ הוא ההפך משלוחה: קודקוד ה־V של קווי הגובה מצביע **במעלה** המדרון. ערוץ הוא פרט שטח קווי מצוין — קל לזהות, קשה לחצות בלי לשים לב, ולכן הוא גם קו עצירה טוב. שים לב: הליכה בתוך ערוץ מסתירה ממך את כל השטח שמסביב.',
    sketch: 'gully',
    relatedMissionIds: ['route-story'],
    verificationStatus: 'pending',
    sourceRef: null,
  },
  {
    id: 'saddle',
    term: 'אוכף',
    group: 'landform',
    shortDefinition: 'המעבר הנמוך שבין שתי פסגות; יורד בכיוון אחד ועולה בכיוון הניצב לו.',
    longExplanation: 'אוכף הוא נקודת מעבר: הוא הנקודה הגבוהה ביותר בדרך בין שני ערוצים, והנמוכה ביותר בדרך בין שתי פסגות. במפה הוא נקרא כדגם שעון־חול של קווי גובה. בשטח אוכף הוא נקודת ציון מדרגה ראשונה, מפני שהוא חד־משמעי בשתי צורות קריאה שונות.',
    sketch: 'saddle',
    relatedMissionIds: ['terrain-match-orient', 'route-story'],
    verificationStatus: 'pending',
    sourceRef: null,
  },
  {
    id: 'knoll',
    term: 'גבשושית',
    group: 'landform',
    shortDefinition: 'גבעה נמוכה ומעוגלת שקווי הגובה נסגרים סביבה במעגל אחד או שניים.',
    longExplanation: 'גבשושית היא הצורה שהכי קל לבלבל בין דוגמאותיה: שתי גבשושיות דומות במרחק של מאה מטר זו מזו הן מלכודת הזיהוי הקלאסית. לכן אף פעם לא מסתפקים בגבשושית לבדה — מאמתים אותה מול פרט שני.',
    sketch: 'summit',
    relatedMissionIds: ['terrain-match-orient'],
    verificationStatus: 'pending',
    sourceRef: null,
  },
  {
    id: 'depression',
    term: 'שקע',
    group: 'landform',
    shortDefinition: 'שטח נמוך שקווי הגובה נסגרים סביבו — כמו גבעה, אבל הפוך. מסומן בשנצים פנימיים.',
    longExplanation: 'קו גובה סגור אינו בהכרח גבעה. שקע נראה במפה בדיוק כמו גבעה, וההבדל היחיד הוא סימון השנצים (קווים קצרים) שפונים פנימה. חניך שלמד «קו סגור = גבעה» יטעה בשקע, ולכן זה מונח שחייבים להכיר לפני היציאה.',
    sketch: 'depression',
    relatedMissionIds: ['route-story'],
    verificationStatus: 'pending',
    sourceRef: null,
  },
  {
    id: 'slope',
    term: 'מדרון',
    group: 'landform',
    shortDefinition: 'פני שטח משופעים. צפיפות קווי הגובה היא מידת התלילות: צפוף = תלול.',
    longExplanation: 'המרחק בין קווי הגובה הוא המדד היחיד לתלילות שיש על הגיליון. קווים צפופים = מדרון תלול; קווים דלילים = מדרון מתון. בתכנון ציר זה ההבדל בין נתיב עביר לנתיב שתיתקע בו — ובזמן, בין 10 דקות ל־25.',
    sketch: 'slope',
    relatedMissionIds: ['route-story'],
    verificationStatus: 'pending',
    sourceRef: null,
  },
  {
    id: 'cliff',
    term: 'מצוק',
    group: 'landform',
    shortDefinition: 'שינוי גובה חד שקווי הגובה בו מתלכדים כמעט לקו אחד — שטח בלתי עביר.',
    longExplanation: 'כשקווי הגובה נוגעים זה בזה, השטח כבר אינו עביר בהליכה. מצוק הוא גם מכשול וגם פרט שטח קווי מצוין: הוא נראה מרחוק, הוא חד־משמעי, ואי אפשר לחצות אותו בטעות.',
    sketch: 'cliff',
    relatedMissionIds: [],
    verificationStatus: 'pending',
    sourceRef: null,
  },

  /* -------------------------------- עבודת מפה -------------------------------- */
  {
    id: 'orientation',
    term: 'הצפנת מפה',
    group: 'map-work',
    shortDefinition: 'סיבוב הגיליון עד שצפון המפה מצביע אל הצפון בשטח, כך שכל פרט על המפה שוכב בכיוון שלו במציאות.',
    longExplanation: 'אחרי ההצפנה אפשר להשוות מפה לשטח בלי לחשב: רכס שנמצא מימין בגיליון נמצא מימין גם בעין. אפשר להצפין במצפן (יישור קווי הצפון לצפון המחט) או לפי פרטי שטח מזוהים. הצפנה שגויה ב־20° הופכת כל השוואה שאחריה לשגויה.',
    sketch: null,
    relatedMissionIds: ['terrain-match-orient'],
    verificationStatus: 'pending',
    sourceRef: null,
  },
  {
    id: 'contour-interval',
    term: 'קווי גובה ומרווח גובה',
    group: 'map-work',
    shortDefinition: 'קו שכל נקודותיו באותו גובה. מרווח הגובה הוא הפרש הגובה הקבוע בין שני קווים סמוכים.',
    longExplanation: 'מרווח הגובה קבוע בכל הגיליון, ולכן צפיפות הקווים היא מידת השיפוע. קווים ראשיים (עבים) מסומנים בגובהם, ומאפשרים לספור מהם. קריאת גובה = מציאת הקו הראשי הקרוב וספירת קווים ממנו.',
    sketch: 'slope',
    relatedMissionIds: ['terrain-match-orient', 'route-story'],
    verificationStatus: 'pending',
    sourceRef: null,
  },
  {
    id: 'scale',
    term: 'קנה מידה',
    group: 'map-work',
    shortDefinition: 'היחס בין מרחק על הגיליון למרחק בשטח. בקנה מידה 1:50,000 סנטימטר אחד הוא 500 מ׳.',
    longExplanation: 'קנה המידה הוא מה שהופך מדידה בסרגל למרחק בשטח. שים לב: המדידה על הגיליון היא **מישורית**, והרגליים עוברות את המרחק המשופע — ולכן מרחק שטח תמיד גדול ממרחק מפה, ובשטח תלול ההפרש מגיע לעשרות אחוזים.',
    sketch: null,
    relatedMissionIds: ['azimuth'],
    verificationStatus: 'pending',
    sourceRef: null,
  },
  {
    id: 'grid-reference',
    term: 'נ.צ.',
    group: 'map-work',
    shortDefinition: 'נקודת ציון ברשת: קריאה מזרחה ואז צפונה. שש ספרות מזהות תא של 100 מ׳, שמונה ספרות תא של 10 מ׳.',
    longExplanation: 'הקריאה תמיד מזרחה ואז צפונה — «ימינה ולמעלה». נ.צ. בן שש ספרות אינו נקודה אלא ריבוע של 100×100 מ׳, ולכן שרטוט מדויק שלו נופל בתוך התא ולא בהכרח על נקודה מסוימת. זו גם הסיבה ששגיאת שרטוט של 70 מ׳ עדיין בתוך התא הנכון.',
    sketch: null,
    relatedMissionIds: ['azimuth'],
    verificationStatus: 'pending',
    sourceRef: null,
  },
  {
    id: 'aerial-photo',
    term: 'תצלום אוויר',
    group: 'map-work',
    shortDefinition: 'שכבה שמראה כיסוי קרקע — יער, סלע, שביל, מבנה — ולא גובה. משלימה את המפה הטופוגרפית ואינה מחליפה אותה.',
    longExplanation: 'המפה הטופוגרפית עונה על «איזו צורה יש לשטח»; תצלום האוויר עונה על «מה מכסה אותו». קצה חורש, כתם סלע חשוף ושביל נראים בתצ״א ולא בקווי הגובה, ולכן השוואת השתיים היא כלי הזיהוי החזק ביותר לפני היציאה.',
    sketch: null,
    relatedMissionIds: ['terrain-match-orient'],
    verificationStatus: 'pending',
    sourceRef: null,
  },
  {
    id: 'map-symbols',
    term: 'סמלי מפה',
    group: 'map-work',
    shortDefinition: 'הסימנים המוסכמים לפרטים מלאכותיים וטבעיים: מגדל, תורן, בור מים, חורבה, גל אבנים.',
    longExplanation: 'סמל על הגיליון הוא הבטחה שיש שם גוף שאפשר לראות. בסימולטור כל סמל נגזר מאותה רשומת נתונים שבונה את הגוף בעולם התלת־ממדי, ולכן אין פער בין המפה לשטח. ⚠️ סימבולוגיית הסמלים כאן פנימית ואינה הסימבולוגיה הרשמית.',
    sketch: null,
    relatedMissionIds: ['terrain-match-orient'],
    verificationStatus: 'pending',
    sourceRef: null,
  },

  /* ---------------------------------- ניווט ---------------------------------- */
  {
    id: 'azimuth',
    term: 'אזימוט',
    group: 'navigation',
    shortDefinition: 'הזווית בין הצפון לבין הכיוון אל היעד, נמדדת בכיוון השעון מ־0° ל־360°.',
    longExplanation: 'אזימוט 0° הוא צפון, 90° מזרח, 180° דרום, 270° מערב. אזימוט **רשת** נמדד על הגיליון; אזימוט **מגנטי** הוא מה שהמצפן מראה. ההליכה מתבצעת תמיד לפי המגנטי, וההמרה ביניהם היא הפרש הצפונים.',
    sketch: null,
    relatedMissionIds: ['azimuth', 'route-story'],
    verificationStatus: 'pending',
    sourceRef: null,
  },
  {
    id: 'declination',
    term: 'הפרש הצפונים',
    group: 'navigation',
    shortDefinition: 'ההפרש בין הצפון המגנטי לצפון הרשת. מאזימוט מפה למצפן מפחיתים אותו; ממצפן למפה מוסיפים.',
    longExplanation: 'הצפון המגנטי אינו הצפון שבגיליון, וההפרש נודד משנה לשנה. בישראל הוא כ־5° מזרחה. מנווט שמתעלם ממנו סוטה כ־9 מ׳ לכל 100 מ׳ הליכה — 45 מ׳ על רגל של חצי קילומטר, יותר מרדיוס ההצלחה של רוב המשימות.',
    sketch: null,
    relatedMissionIds: ['azimuth'],
    verificationStatus: 'pending',
    sourceRef: null,
  },
  {
    id: 'route',
    term: 'ציר',
    group: 'navigation',
    shortDefinition: 'הקו שתוכנן על המפה מהזינוק ליעד, מפורק למקטעים. אינו שם נרדף ל«נתיב», שהוא עבירות פיזית.',
    longExplanation: 'ציר אינו קו ישר — הוא רצף החלטות. כל מקטע נבחר לפי מה שמאמת אותו בשטח ולא לפי מה שקצר. הקו הקצר ביותר הוא כמעט תמיד לא הציר הנכון.',
    sketch: null,
    relatedMissionIds: ['route-story'],
    verificationStatus: 'pending',
    sourceRef: null,
  },
  {
    id: 'route-story',
    term: 'סיפור דרך',
    group: 'navigation',
    shortDefinition: 'תיאור מה **תראה** בכל מקטע — לא מה תעשה. זה מה שמאפשר לזהות סטייה לפני שהיא גדלה.',
    longExplanation: 'סיפור דרך טוב עונה לכל מקטע על ארבע שאלות: מה בולט מימין ומשמאל, מה אני חוצה, מה מאשר שאני על הציר, ומה יגיד לי שעברתי את היעד. חניך שכתב סיפור דרך יודע תוך 50 מ׳ שהוא טועה; חניך שלא כתב יגלה זאת בסוף המקטע.',
    sketch: null,
    relatedMissionIds: ['route-story'],
    verificationStatus: 'pending',
    sourceRef: null,
  },
  {
    id: 'identification-point',
    term: 'נקודת זיהוי',
    group: 'navigation',
    shortDefinition: 'פרט שטח מסומן במפה שהחניך מתבקש לאתר בשטח — «איפה זה על השטח».',
    sketch: null,
    longExplanation: 'הכיוון הוא מהמפה אל השטח: הפרט מסומן, והחניך מוצא אותו בעין. זו הפעולה שמאמנת קריאת שטח, והיא הבסיס לכל השאר.',
    relatedMissionIds: ['terrain-match-orient'],
    verificationStatus: 'pending',
    sourceRef: null,
  },
  {
    id: 'verification-point',
    term: 'נקודת אימות',
    group: 'navigation',
    shortDefinition: 'פרט שהציר עובר לידו וחייבים לראות בדרך. אי־ראייתו היא הסימן המוקדם ביותר לסטייה.',
    longExplanation: 'הכיוון כאן הפוך מנקודת זיהוי: החניך מצהיר מראש מה הוא **צפוי** לראות, ואז מאמת בשטח. נקודת אימות חזקה היא פרט קווי שאי אפשר לחצות בלי לשים לב — ערוץ, שביל, קצה חורש.',
    sketch: null,
    relatedMissionIds: ['route-story', 'night'],
    verificationStatus: 'pending',
    sourceRef: null,
  },
  {
    id: 'handrail',
    term: 'מעקה',
    group: 'navigation',
    shortDefinition: 'פרט שטח קווי שהולכים לאורכו במקום למדוד אזימוט: שביל, ערוץ, קו יער, גדר.',
    longExplanation: 'הליכת מעקה היא שיטת הניווט הזולה והאמינה ביותר: אין מה למדוד ואין ממה לסטות. המחיר הוא שהמעקה כמעט אף פעם לא הולך בדיוק לאן שצריך, ולכן משלבים אותו עם מקטע קצר ומדויק בסוף.',
    sketch: null,
    relatedMissionIds: ['terrain-match-leg'],
    verificationStatus: 'pending',
    sourceRef: null,
  },
  {
    id: 'catching-feature',
    term: 'פרט עוצר',
    group: 'navigation',
    shortDefinition: 'פרט קווי מעבר ליעד שאומר לך «עברת». בלעדיו אין דרך לדעת שהחטאת.',
    longExplanation: 'פרט עוצר הוא רשת הביטחון של המקטע: ערוץ, שביל או קו רכס שנמצא 100–200 מ׳ אחרי היעד. ברגע שהגעת אליו אתה יודע בוודאות שעברת, ואתה מסתובב במקום להמשיך.',
    sketch: null,
    relatedMissionIds: ['route-story'],
    verificationStatus: 'pending',
    sourceRef: null,
  },
  {
    id: 'aiming-off',
    term: 'פגיעה מכוונת',
    group: 'navigation',
    shortDefinition: 'כיוון בכוונה לצד אחד של פרט קווי, כדי לדעת בוודאות לאיזה כיוון לפנות כשמגיעים אליו.',
    longExplanation: 'אם תכוון ישירות אל הנקודה על השביל ותחטיא ב־30 מ׳, לא תדע אם לפנות ימינה או שמאלה. אם תכוון 15° שמאלה בכוונה, תדע בוודאות שהנקודה מימין. מוותרים על דיוק כדי לקנות ודאות.',
    sketch: null,
    relatedMissionIds: ['route-story'],
    verificationStatus: 'pending',
    sourceRef: null,
  },
  {
    id: 'resection',
    term: 'חיתוך אחורי',
    group: 'navigation',
    shortDefinition: 'מדידת אזימוט אל שני פרטים מזוהים או יותר, ושרטוט קווים אחוריים מהם עד למפגש — כך קובעים מיקום.',
    longExplanation: 'זו התשובה המקצועית לשאלה «איפה אני». שני קווים נותנים נקודה; שלושה נותנים משולש שגיאה שגודלו הוא מדד הדיוק. ההפרדה הזוויתית בין הפרטים היא מה שקובע את איכות החיתוך — 60°–120° הוא הטווח הטוב.',
    sketch: null,
    relatedMissionIds: ['recovery'],
    verificationStatus: 'pending',
    sourceRef: null,
  },
  {
    id: 'lost-procedure',
    term: 'איבוד התמצאות',
    group: 'navigation',
    shortDefinition: 'המצב שבו אינך יכול להצביע על מיקומך בגיליון. הנוהל: לעצור מיד, לא להמשיך, ולחזור לנקודה מוכרת.',
    longExplanation: 'המיומנות אינה למנוע איבוד התמצאות אלא לזהות אותו מוקדם. הכלל: ברגע שאתה לא בטוח — עצור. כל מטר שתמשיך ללכת מגדיל את שטח החיפוש. שחזר את הנקודה האחרונה שהיית בטוח בה, חשב אזימוט חוזר אליה, וחזור.',
    sketch: null,
    relatedMissionIds: ['recovery'],
    verificationStatus: 'pending',
    sourceRef: null,
  },
  {
    id: 'back-azimuth',
    term: 'אזימוט חוזר',
    group: 'navigation',
    shortDefinition: 'האזימוט ההפוך — האזימוט אליו ועוד 180°. זה מה שמחזיר אותך לנקודה שממנה יצאת.',
    longExplanation: 'אם הלכת באזימוט 070°, האזימוט החוזר הוא 250°. חישוב מהיר: אם האזימוט קטן מ־180 מוסיפים 180, אחרת מפחיתים 180. זהו הכלי המרכזי בנוהל ההתאוששות.',
    sketch: null,
    relatedMissionIds: ['recovery'],
    verificationStatus: 'pending',
    sourceRef: null,
  },
  {
    id: 'pacing',
    term: 'ספירת צעדים',
    group: 'navigation',
    shortDefinition: 'מדידת מרחק לפי מספר צעדים אישי ל־100 מ׳ מדודים. משתנה עם השיפוע, העומס והעייפות.',
    longExplanation: 'הכיול האישי נמדד בהליכה על מקטע מדוד ולא נגזר מנוסחה. בטיפוס הצעד מתקצר ולכן על אותו מרחק יוצאים יותר צעדים; בעייפות הוא מתקצר עוד. ספירת צעדים בלי אימות מול פרטי שטח היא הימור.',
    sketch: null,
    relatedMissionIds: ['azimuth', 'night'],
    verificationStatus: 'pending',
    sourceRef: null,
  },
  {
    id: 'one-in-sixty',
    term: 'כלל 1־ל־60',
    group: 'navigation',
    shortDefinition: 'טעות של מעלה אחת מייצרת סטייה של כ־1 מ׳ לכל 60 מ׳ הליכה. 5° על 600 מ׳ = כ־50 מ׳ סטייה.',
    longExplanation: 'הכלל הופך שגיאת מעלות לשגיאת מטרים, וזה מה שהופך אותו לשימושי: «טעיתי ב־3°» חסר משמעות, «סטיתי 25 מ׳ מהיעד» ברור מיד. הנוסחה: סטייה ≈ מעלות × מרחק ÷ 60.',
    sketch: null,
    relatedMissionIds: ['azimuth', 'route-story'],
    verificationStatus: 'pending',
    sourceRef: null,
  },
  {
    id: 'attack-point',
    term: 'נקודת התקפה',
    group: 'navigation',
    shortDefinition: 'פרט גדול וקל לזיהוי סמוך ליעד; ממנו עושים מקטע קצר ומדויק אל הנקודה עצמה.',
    longExplanation: 'במקום לנווט 800 מ׳ אל נקודה קטנה, מנווטים 700 מ׳ אל פרט שאי אפשר לפספס ואז 100 מ׳ מדויקים. שגיאת האזימוט מצטברת רק על המקטע הקצר, ולכן הדיוק הכולל גדל פי כמה.',
    sketch: null,
    relatedMissionIds: ['route-story'],
    verificationStatus: 'pending',
    sourceRef: null,
  },
];

export function knowledgeById(id: string) {
  return KNOWLEDGE_ENTRIES.find((entry) => entry.id === id);
}

/** חיפוש חופשי בשם המונח ובהגדרה הקצרה */
export function searchKnowledge(query: string) {
  const needle = query.trim();
  if (!needle) return KNOWLEDGE_ENTRIES;
  return KNOWLEDGE_ENTRIES.filter((entry) =>
    entry.term.includes(needle) || entry.shortDefinition.includes(needle) || entry.longExplanation.includes(needle));
}

/** הערכים שטרם אומתו — רשימת המשימות של מלווה התוכן */
export function pendingKnowledge() {
  return KNOWLEDGE_ENTRIES.filter((entry) => entry.verificationStatus === 'pending');
}
